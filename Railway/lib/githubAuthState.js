'use strict';

const { initAuthCreds, BufferJSON, proto } = require('baileys');
const {
  getGitHubConfig,
  isGitHubConfigured,
  readGitHubJson,
  writeGitHubJson,
  deleteGitHubFile,
} = require('./githubDataStore');

const SESSION_REPO_PATH = 'data/whatsapp-session.json';
const SESSION_ID = 'primary';
const DEFAULT_DEBOUNCE_MS = 1200;

let activeCache = null;
let flushTimer = null;
let isDirty = false;
let flushPromise = null;
let lastSyncAt = null;
let lastError = null;
let sessionReady = false;

function sanitizeErrorMessage(err) {
  const raw = String(err?.message || err || 'GitHub session error');
  return raw
    .replace(/gh[pousr]_[A-Za-z0-9_]+/g, 'ghp_[redacted]')
    .replace(/github_pat_[A-Za-z0-9_]+/g, 'github_pat_[redacted]')
    .replace(/Bearer\s+[^\s'"]+/gi, 'Bearer [redacted]')
    .slice(0, 300);
}

function getSessionStorageStatus() {
  const cfg = getGitHubConfig();
  return {
    mode: cfg ? 'github' : 'local',
    githubConfigured: Boolean(cfg),
    repoLabel: cfg ? cfg.fullName : null,
    sessionPath: cfg ? SESSION_REPO_PATH : null,
    sessionId: SESSION_ID,
    sessionReady: cfg ? sessionReady : false,
    dirty: Boolean(cfg && isDirty),
    lastSyncAt,
    lastError,
  };
}

function serializeValue(value) {
  return JSON.parse(JSON.stringify(value, BufferJSON.replacer));
}

function deserializeValue(value) {
  const raw = typeof value === 'string' ? value : JSON.stringify(value);
  return JSON.parse(raw, BufferJSON.reviver);
}

function clearPendingTimer() {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}

function buildSnapshotPayload(cache) {
  const entries = {};
  for (const [keyId, value] of cache.entries()) {
    if (value !== undefined && value !== null) {
      entries[keyId] = serializeValue(value);
    }
  }
  return {
    version: 1,
    sessionId: SESSION_ID,
    updatedAt: new Date().toISOString(),
    entries,
  };
}

async function flushGitHubSession() {
  clearPendingTimer();
  if (!isGitHubConfigured() || !activeCache || !isDirty) {
    return { flushed: false };
  }

  if (flushPromise) {
    await flushPromise;
    if (!isDirty) return { flushed: true };
  }

  const snapshot = buildSnapshotPayload(activeCache);
  isDirty = false;

  flushPromise = (async () => {
    try {
      await writeGitHubJson(
        SESSION_REPO_PATH,
        snapshot,
        'Sync WhatsApp session state',
        { compact: true }
      );
      lastSyncAt = new Date().toISOString();
      lastError = null;
      sessionReady = true;
      return { flushed: true };
    } catch (err) {
      isDirty = true;
      const msg = sanitizeErrorMessage(err);
      lastError = `GitHub session save failed: ${msg}`;
      console.error('[githubAuth] flush error:', lastError);
      return { flushed: false, error: lastError };
    } finally {
      flushPromise = null;
    }
  })();

  return flushPromise;
}

function scheduleFlush(debounceMs = DEFAULT_DEBOUNCE_MS) {
  isDirty = true;
  if (!isGitHubConfigured()) return;

  if (debounceMs <= 0) {
    return flushGitHubSession();
  }

  clearPendingTimer();
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushGitHubSession().catch(() => {});
  }, debounceMs);
  if (typeof flushTimer.unref === 'function') {
    flushTimer.unref();
  }
}

async function clearGitHubSession() {
  clearPendingTimer();
  isDirty = false;
  if (activeCache) {
    activeCache.clear();
  }

  if (!isGitHubConfigured()) {
    return { cleared: false, configured: false };
  }

  try {
    await deleteGitHubFile(SESSION_REPO_PATH, 'Reset WhatsApp session state');
    lastSyncAt = new Date().toISOString();
    lastError = null;
    sessionReady = true;
    return { cleared: true, configured: true };
  } catch (err) {
    const msg = sanitizeErrorMessage(err);
    lastError = `GitHub session clear failed: ${msg}`;
    throw new Error(lastError);
  }
}

/**
 * Baileys multi-key auth state persisted in a single compact JSON file on GitHub
 * (data/whatsapp-session.json) using the same GITHUB_TOKEN & GITHUB_REPO variables
 * as orders.json and clients.json. Use a PRIVATE GitHub repository!
 */
async function useGitHubAuthState(options = {}) {
  if (!isGitHubConfigured()) {
    throw new Error('GITHUB_TOKEN and GITHUB_REPO are required for GitHub persistent sessions.');
  }

  const debounceMs = Number.isFinite(options.debounceMs) ? options.debounceMs : DEFAULT_DEBOUNCE_MS;
  clearPendingTimer();
  isDirty = false;

  const cache = new Map();
  let result;
  try {
    result = await readGitHubJson(SESSION_REPO_PATH, { fallback: null, force: true });
  } catch (err) {
    const msg = sanitizeErrorMessage(err);
    lastError = `GitHub session read failed: ${msg}`;
    sessionReady = false;
    throw new Error(lastError);
  }

  const entries = result?.data && typeof result.data === 'object' ? result.data.entries : null;
  if (entries && typeof entries === 'object') {
    for (const [keyId, rawVal] of Object.entries(entries)) {
      if (rawVal === undefined || rawVal === null) continue;
      try {
        cache.set(keyId, deserializeValue(rawVal));
      } catch {
        // Skip corrupt key safely
      }
    }
  }

  activeCache = cache;
  sessionReady = true;
  lastSyncAt = new Date().toISOString();
  lastError = null;

  const creds = cache.get('creds') || initAuthCreds();

  const saveCreds = async () => {
    cache.set('creds', creds);
    if (debounceMs <= 0) {
      await scheduleFlush(0);
    } else {
      scheduleFlush(debounceMs);
    }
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
          let changed = false;
          for (const category of Object.keys(data || {})) {
            const bucket = data[category] || {};
            for (const id of Object.keys(bucket)) {
              const value = bucket[id];
              const keyId = `${category}-${id}`;
              if (value) {
                cache.set(keyId, value);
                changed = true;
              } else if (cache.has(keyId)) {
                cache.delete(keyId);
                changed = true;
              }
            }
          }
          if (changed) {
            if (debounceMs <= 0) {
              await scheduleFlush(0);
            } else {
              scheduleFlush(debounceMs);
            }
          }
        },
      },
    },
    saveCreds,
    flushSession: flushGitHubSession,
    clearSession: clearGitHubSession,
  };
}

module.exports = {
  SESSION_REPO_PATH,
  SESSION_ID,
  sanitizeErrorMessage,
  getSessionStorageStatus,
  useGitHubAuthState,
  flushGitHubSession,
  clearGitHubSession,
};
