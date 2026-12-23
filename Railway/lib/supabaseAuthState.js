'use strict';

const { initAuthCreds, BufferJSON, proto } = require('baileys');

let lastSyncAt = null;
let lastError = null;
let writeQueue = Promise.resolve();

function getSupabaseConfig() {
  const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const table = String(process.env.SUPABASE_SESSION_TABLE || 'whatsapp_auth_sessions')
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, '') || 'whatsapp_auth_sessions';
  const sessionId = String(process.env.SUPABASE_SESSION_ID || 'primary')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '') || 'primary';

  if (!url || !serviceKey) return null;
  if (!/^https?:\/\//i.test(url)) return null;
  return { url, serviceKey, table, sessionId };
}

function isSupabaseConfigured() {
  return Boolean(getSupabaseConfig());
}

function getSessionStorageStatus() {
  const cfg = getSupabaseConfig();
  return {
    mode: cfg ? 'supabase' : 'local',
    supabaseConfigured: Boolean(cfg),
    table: cfg ? cfg.table : null,
    sessionId: cfg ? cfg.sessionId : 'primary',
    lastSyncAt,
    lastError,
  };
}

function supabaseHeaders(serviceKey, extra = {}) {
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

function withWriteQueue(fn) {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.catch(() => {});
  return next;
}

async function fetchAllSessionRows(cfg) {
  const endpoint =
    `${cfg.url}/rest/v1/${encodeURIComponent(cfg.table)}` +
    `?select=key_id,data&session_id=eq.${encodeURIComponent(cfg.sessionId)}`;
  const res = await fetch(endpoint, {
    method: 'GET',
    headers: supabaseHeaders(cfg.serviceKey),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Supabase session read failed (${res.status}): ${body.slice(0, 160)}`);
  }
  const rows = await res.json();
  lastSyncAt = new Date().toISOString();
  lastError = null;
  return Array.isArray(rows) ? rows : [];
}

async function upsertSessionRows(cfg, rows) {
  if (!rows.length) return;
  const endpoint =
    `${cfg.url}/rest/v1/${encodeURIComponent(cfg.table)}` +
    `?on_conflict=session_id,key_id`;
  const payload = rows.map((r) => ({
    session_id: cfg.sessionId,
    key_id: r.key_id,
    data: r.data,
    updated_at: new Date().toISOString(),
  }));
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: supabaseHeaders(cfg.serviceKey, {
      Prefer: 'resolution=merge-duplicates,return=minimal',
    }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Supabase session write failed (${res.status}): ${body.slice(0, 160)}`);
  }
  lastSyncAt = new Date().toISOString();
  lastError = null;
}

async function deleteSessionKeys(cfg, keyIds) {
  if (!keyIds.length) return;
  // Batch deletes cleanly via PostgREST `in.(...)`
  for (let i = 0; i < keyIds.length; i += 50) {
    const chunk = keyIds.slice(i, i + 50);
    const inList = chunk.map((k) => `"${String(k).replace(/["\\]/g, '')}"`).join(',');
    const endpoint =
      `${cfg.url}/rest/v1/${encodeURIComponent(cfg.table)}` +
      `?session_id=eq.${encodeURIComponent(cfg.sessionId)}&key_id=in.(${encodeURIComponent(inList)})`;
    const res = await fetch(endpoint, {
      method: 'DELETE',
      headers: supabaseHeaders(cfg.serviceKey),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Supabase session delete failed (${res.status}): ${body.slice(0, 160)}`);
    }
  }
  lastSyncAt = new Date().toISOString();
  lastError = null;
}

async function clearSupabaseSession() {
  const cfg = getSupabaseConfig();
  if (!cfg) return { cleared: false, configured: false };
  return withWriteQueue(async () => {
    const endpoint =
      `${cfg.url}/rest/v1/${encodeURIComponent(cfg.table)}` +
      `?session_id=eq.${encodeURIComponent(cfg.sessionId)}`;
    const res = await fetch(endpoint, {
      method: 'DELETE',
      headers: supabaseHeaders(cfg.serviceKey),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      lastError = `Supabase clear failed (${res.status})`;
      throw new Error(`${lastError}: ${body.slice(0, 160)}`);
    }
    lastSyncAt = new Date().toISOString();
    lastError = null;
    return { cleared: true, configured: true };
  });
}

function serializeValue(value) {
  return JSON.parse(JSON.stringify(value, BufferJSON.replacer));
}

function deserializeValue(value) {
  return JSON.parse(JSON.stringify(value), BufferJSON.reviver);
}

/**
 * Baileys multi-key auth state persisted in Supabase Postgres via PostgREST.
 * Keeps WhatsApp login alive across Railway redeploys without requiring a Volume.
 */
async function useSupabaseAuthState() {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for Supabase auth state.');
  }

  const cache = new Map();
  const rows = await fetchAllSessionRows(cfg);
  for (const row of rows) {
    if (row && typeof row.key_id === 'string' && row.data !== undefined) {
      try {
        cache.set(row.key_id, deserializeValue(row.data));
      } catch {
        // Skip corrupt key row safely
      }
    }
  }

  let creds = cache.get('creds') || initAuthCreds();

  const saveCreds = async () => {
    cache.set('creds', creds);
    return withWriteQueue(async () => {
      try {
        await upsertSessionRows(cfg, [{ key_id: 'creds', data: serializeValue(creds) }]);
      } catch (err) {
        lastError = String(err?.message || err).slice(0, 200);
        console.error('[supabaseAuth] saveCreds error:', lastError);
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
                await upsertSessionRows(cfg, toUpsert);
              }
              if (toDelete.length) {
                await deleteSessionKeys(cfg, toDelete);
              }
            } catch (err) {
              lastError = String(err?.message || err).slice(0, 200);
              console.error('[supabaseAuth] keys.set error:', lastError);
            }
          });
        },
      },
    },
    saveCreds,
    clearSession: clearSupabaseSession,
  };
}

module.exports = {
  getSupabaseConfig,
  isSupabaseConfigured,
  getSessionStorageStatus,
  useSupabaseAuthState,
  clearSupabaseSession,
};
