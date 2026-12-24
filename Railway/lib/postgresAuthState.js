'use strict';

const { Pool } = require('pg');
const { initAuthCreds, BufferJSON, proto } = require('baileys');

const TABLE_NAME_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const SESSION_ID_RE = /^[a-zA-Z0-9_-]+$/;
const POSTGRES_URL_RE = /^postgres(ql)?:\/\//i;
const UPSERT_BATCH_SIZE = 50;

let activePool = null;
let activePoolKey = '';
let poolFactory = null;
let ensureTablePromise = null;
let ensureTableKey = '';
let tableReady = false;
let lastSyncAt = null;
let lastError = null;
let writeQueue = Promise.resolve();

function sanitizeErrorMessage(err) {
  const raw = String(err?.message || err || 'PostgreSQL error');
  return raw
    .replace(/postgres(ql)?:\/\/[^\s'"]+/gi, 'postgresql://[redacted]')
    .replace(/password\s*=\s*[^\s&'"]+/gi, 'password=[redacted]')
    .slice(0, 220);
}

function sanitizeIdentifier(value, fallback, regex) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return fallback;
  return regex.test(trimmed) ? trimmed : fallback;
}

function getPostgresConfig() {
  const connectionString = String(process.env.DATABASE_URL || '').trim();
  const table = sanitizeIdentifier(
    process.env.PG_SESSION_TABLE,
    'whatsapp_auth_sessions',
    TABLE_NAME_RE
  );
  const sessionId = sanitizeIdentifier(
    process.env.PG_SESSION_ID,
    'primary',
    SESSION_ID_RE
  );

  if (!connectionString || !POSTGRES_URL_RE.test(connectionString)) {
    return null;
  }

  return { connectionString, table, sessionId };
}

function isPostgresConfigured() {
  return Boolean(getPostgresConfig());
}

function resolveSslConfig(connectionString) {
  const pgSslMode = String(process.env.PGSSLMODE || '').trim().toLowerCase();
  if (pgSslMode === 'disable') return false;

  try {
    const parsed = new URL(connectionString);
    const sslMode = String(parsed.searchParams.get('sslmode') || '').trim().toLowerCase();
    if (sslMode === 'disable') return false;

    const host = String(parsed.hostname || '').trim().toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') {
      return false;
    }
  } catch {
    // Default to permissive SSL for remote hosted Postgres connection strings
  }

  return { rejectUnauthorized: false };
}

function getSessionStorageStatus() {
  const cfg = getPostgresConfig();
  return {
    mode: cfg ? 'postgres' : 'local',
    databaseConfigured: Boolean(cfg),
    table: cfg ? cfg.table : null,
    sessionId: cfg ? cfg.sessionId : 'primary',
    tableReady: cfg ? tableReady : false,
    lastSyncAt,
    lastError,
  };
}

function setPoolFactoryForTests(factory) {
  poolFactory = typeof factory === 'function' ? factory : null;
  ensureTablePromise = null;
  ensureTableKey = '';
  tableReady = false;
  activePool = null;
  activePoolKey = '';
}

function getOrCreatePool(cfg, injectedPool) {
  if (injectedPool) return injectedPool;

  const key = cfg.connectionString;
  if (activePool && activePoolKey === key) {
    return activePool;
  }

  if (activePool) {
    const oldPool = activePool;
    activePool = null;
    activePoolKey = '';
    if (typeof oldPool.end === 'function') {
      oldPool.end().catch(() => {});
    }
  }

  const ssl = resolveSslConfig(cfg.connectionString);
  const poolOptions = {
    connectionString: cfg.connectionString,
    ssl,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  };

  const pool = poolFactory ? poolFactory(poolOptions) : new Pool(poolOptions);
  if (typeof pool.on === 'function') {
    pool.on('error', (err) => {
      const msg = sanitizeErrorMessage(err);
      lastError = msg;
      console.error('[postgresAuth] Idle pool client error:', msg);
    });
  }

  activePool = pool;
  activePoolKey = key;
  ensureTablePromise = null;
  ensureTableKey = '';
  tableReady = false;
  return pool;
}

async function closePostgresPool() {
  const pool = activePool;
  activePool = null;
  activePoolKey = '';
  ensureTablePromise = null;
  ensureTableKey = '';
  tableReady = false;
  if (pool && typeof pool.end === 'function') {
    try {
      await pool.end();
    } catch {
      // Ignore shutdown errors cleanly
    }
  }
}

function withWriteQueue(fn) {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.catch(() => {});
  return next;
}

function quoteTable(tableName) {
  if (!TABLE_NAME_RE.test(tableName)) {
    throw new Error('Invalid PostgreSQL session table name.');
  }
  return `"${tableName}"`;
}

async function ensureSessionTable(pool, cfg) {
  const key = `${cfg.connectionString}|${cfg.table}`;
  if (ensureTablePromise && ensureTableKey === key && tableReady) {
    return ensureTablePromise;
  }
  if (ensureTablePromise && ensureTableKey === key) {
    return ensureTablePromise;
  }

  const safeTable = quoteTable(cfg.table);
  const idxName = `"idx_${cfg.table}_session_id"`;
  ensureTableKey = key;

  ensureTablePromise = (async () => {
    try {
      await pool.query(
        `CREATE TABLE IF NOT EXISTS ${safeTable} (
          session_id TEXT NOT NULL,
          key_id TEXT NOT NULL,
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (session_id, key_id)
        )`
      );
      await pool.query(
        `CREATE INDEX IF NOT EXISTS ${idxName} ON ${safeTable} (session_id)`
      );
      tableReady = true;
      lastError = null;
    } catch (err) {
      tableReady = false;
      ensureTablePromise = null;
      ensureTableKey = '';
      const msg = sanitizeErrorMessage(err);
      lastError = `PostgreSQL table setup failed: ${msg}`;
      throw new Error(lastError);
    }
  })();

  return ensureTablePromise;
}

async function fetchAllSessionRows(pool, cfg) {
  await ensureSessionTable(pool, cfg);
  const safeTable = quoteTable(cfg.table);
  const res = await pool.query(
    `SELECT key_id, data FROM ${safeTable} WHERE session_id = $1`,
    [cfg.sessionId]
  );
  lastSyncAt = new Date().toISOString();
  lastError = null;
  return Array.isArray(res?.rows) ? res.rows : [];
}

async function upsertSessionRows(pool, cfg, rows) {
  if (!rows.length) return;
  await ensureSessionTable(pool, cfg);
  const safeTable = quoteTable(cfg.table);

  for (let i = 0; i < rows.length; i += UPSERT_BATCH_SIZE) {
    const chunk = rows.slice(i, i + UPSERT_BATCH_SIZE);
    const params = [];
    const valuesSql = chunk.map((row, idx) => {
      const base = idx * 3;
      params.push(cfg.sessionId, row.key_id, JSON.stringify(row.data));
      return `($${base + 1}, $${base + 2}, $${base + 3}::jsonb, NOW())`;
    });

    await pool.query(
      `INSERT INTO ${safeTable} (session_id, key_id, data, updated_at)
       VALUES ${valuesSql.join(', ')}
       ON CONFLICT (session_id, key_id)
       DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
      params
    );
  }

  lastSyncAt = new Date().toISOString();
  lastError = null;
}

async function deleteSessionKeys(pool, cfg, keyIds) {
  if (!keyIds.length) return;
  await ensureSessionTable(pool, cfg);
  const safeTable = quoteTable(cfg.table);

  for (let i = 0; i < keyIds.length; i += 200) {
    const chunk = keyIds.slice(i, i + 200);
    await pool.query(
      `DELETE FROM ${safeTable} WHERE session_id = $1 AND key_id = ANY($2::text[])`,
      [cfg.sessionId, chunk]
    );
  }

  lastSyncAt = new Date().toISOString();
  lastError = null;
}

async function clearPostgresSession(options = {}) {
  const cfg = getPostgresConfig();
  if (!cfg) return { cleared: false, configured: false };
  const pool = getOrCreatePool(cfg, options.pool);

  return withWriteQueue(async () => {
    try {
      await ensureSessionTable(pool, cfg);
      const safeTable = quoteTable(cfg.table);
      await pool.query(
        `DELETE FROM ${safeTable} WHERE session_id = $1`,
        [cfg.sessionId]
      );
      lastSyncAt = new Date().toISOString();
      lastError = null;
      return { cleared: true, configured: true };
    } catch (err) {
      const msg = sanitizeErrorMessage(err);
      lastError = `PostgreSQL session clear failed: ${msg}`;
      throw new Error(lastError);
    }
  });
}

function serializeValue(value) {
  return JSON.parse(JSON.stringify(value, BufferJSON.replacer));
}

function deserializeValue(value) {
  const raw = typeof value === 'string' ? value : JSON.stringify(value);
  return JSON.parse(raw, BufferJSON.reviver);
}

/**
 * Baileys multi-key auth state persisted in PostgreSQL via DATABASE_URL.
 * Automatically creates the session table on startup — works with Supabase
 * Postgres URIs, Railway Postgres, Neon, or any standard PostgreSQL server
 * without requiring a Railway Volume or manual SQL setup.
 */
async function usePostgresAuthState(options = {}) {
  const cfg = getPostgresConfig();
  if (!cfg) {
    throw new Error('DATABASE_URL (PostgreSQL connection string) is required for persistent sessions.');
  }

  const pool = getOrCreatePool(cfg, options.pool);
  const cache = new Map();

  let rows;
  try {
    rows = await fetchAllSessionRows(pool, cfg);
  } catch (err) {
    const msg = sanitizeErrorMessage(err);
    lastError = msg;
    throw new Error(msg.startsWith('PostgreSQL') ? msg : `PostgreSQL session read failed: ${msg}`);
  }

  for (const row of rows) {
    if (row && typeof row.key_id === 'string' && row.data !== undefined && row.data !== null) {
      try {
        cache.set(row.key_id, deserializeValue(row.data));
      } catch {
        // Skip corrupt key row safely
      }
    }
  }

  const creds = cache.get('creds') || initAuthCreds();

  const saveCreds = async () => {
    cache.set('creds', creds);
    return withWriteQueue(async () => {
      try {
        await upsertSessionRows(pool, cfg, [{ key_id: 'creds', data: serializeValue(creds) }]);
      } catch (err) {
        const msg = sanitizeErrorMessage(err);
        lastError = `PostgreSQL creds save failed: ${msg}`;
        console.error('[postgresAuth] saveCreds error:', lastError);
      }
    });
  };

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const data = {};
          for (const id of ids) {
            const keyId = `${type}-${id}`;
            let value = cache.get(keyId);
            if (value !== undefined && type === 'app-state-sync-key' && proto?.Message?.AppStateSyncKeyData) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            if (value !== undefined) {
              data[id] = value;
            }
          }
          return data;
        },
        set: async (data) => {
          const toUpsert = [];
          const toDelete = [];

          for (const category of Object.keys(data || {})) {
            const bucket = data[category] || {};
            for (const id of Object.keys(bucket)) {
              const value = bucket[id];
              const keyId = `${category}-${id}`;
              if (value) {
                cache.set(keyId, value);
                toUpsert.push({ key_id: keyId, data: serializeValue(value) });
              } else {
                cache.delete(keyId);
                toDelete.push(keyId);
              }
            }
          }

          await withWriteQueue(async () => {
            try {
              if (toUpsert.length) {
                await upsertSessionRows(pool, cfg, toUpsert);
              }
              if (toDelete.length) {
                await deleteSessionKeys(pool, cfg, toDelete);
              }
            } catch (err) {
              const msg = sanitizeErrorMessage(err);
              lastError = `PostgreSQL keys save failed: ${msg}`;
              console.error('[postgresAuth] keys.set error:', lastError);
            }
          });
        },
      },
    },
    saveCreds,
    clearSession: () => clearPostgresSession(options),
  };
}

module.exports = {
  getPostgresConfig,
  isPostgresConfigured,
  resolveSslConfig,
  sanitizeErrorMessage,
  getSessionStorageStatus,
  usePostgresAuthState,
  clearPostgresSession,
  closePostgresPool,
  setPoolFactoryForTests,
};
