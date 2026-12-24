'use strict';

const GITHUB_API_BASE = 'https://api.github.com';
const ORDERS_REPO_PATH = 'data/orders.json';
const CLIENTS_REPO_PATH = 'data/clients.json';
const CACHE_TTL_MS = 10_000;

let defaultBranchCache = { repo: '', branch: '' };
const fileCache = new Map();
let lastSyncAt = null;
let lastError = null;
let writeQueue = Promise.resolve();

function parseGitHubRepo(rawInput) {
  const raw = String(rawInput || '').trim();
  if (!raw) return null;

  const normalized = raw
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^git@github\.com:/i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');

  const parts = normalized.split('/').filter(Boolean);
  if (parts.length !== 2) return null;

  const [owner, repo] = parts;
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) {
    return null;
  }
  return { owner, repo, fullName: `${owner}/${repo}` };
}

function getGitHubConfig() {
  const token = String(process.env.GITHUB_TOKEN || '').trim();
  const repoInfo = parseGitHubRepo(process.env.GITHUB_REPO);
  if (!token || !repoInfo) return null;
  return { token, ...repoInfo };
}

function isGitHubConfigured() {
  return Boolean(getGitHubConfig());
}

function getStorageStatus() {
  const cfg = getGitHubConfig();
  return {
    mode: cfg ? 'github' : 'local',
    githubConfigured: Boolean(cfg),
    repoLabel: cfg ? cfg.fullName : null,
    ordersPath: ORDERS_REPO_PATH,
    clientsPath: CLIENTS_REPO_PATH,
    lastSyncAt,
    lastError,
  };
}

function githubHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'HiraUlfatStudio-RailwayBot',
    'Content-Type': 'application/json',
  };
}

function normalizePhoneDigits(phone) {
  let digits = String(phone || '').replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length >= 10) {
    digits = '92' + digits.slice(1);
  }
  return digits;
}

function deriveClientsFromOrders(orders = [], existingClients = []) {
  const byPhone = new Map();

  for (const c of Array.isArray(existingClients) ? existingClients : []) {
    const wa = normalizePhoneDigits(c?.whatsapp);
    if (!wa) continue;
    byPhone.set(wa, {
      whatsapp: wa,
      name: String(c.name || '').trim(),
      email: String(c.email || '').trim(),
      brands: Array.isArray(c.brands)
        ? [...new Set(c.brands.map((b) => String(b || '').trim()).filter(Boolean))]
        : [],
      notes: String(c.notes || '').trim(),
      totalOrders: 0,
      totalSpent: 0,
      sources: [],
      firstOrderAt: c.manual ? (c.firstOrderAt || null) : null,
      lastOrderAt: c.manual ? (c.lastOrderAt || null) : null,
      lastOrderId: null,
      lastService: '',
      lastStatus: '',
      manual: Boolean(c.manual),
    });
  }

  const sorted = [...(Array.isArray(orders) ? orders : [])].sort((a, b) => {
    const ta = new Date(a?.createdAt || 0).getTime() || 0;
    const tb = new Date(b?.createdAt || 0).getTime() || 0;
    return ta - tb;
  });

  for (const order of sorted) {
    const wa = normalizePhoneDigits(order?.whatsapp);
    if (!wa) continue;
    const prev = byPhone.get(wa) || {
      whatsapp: wa,
      name: '',
      email: '',
      brands: [],
      notes: '',
      totalOrders: 0,
      totalSpent: 0,
      sources: [],
      firstOrderAt: null,
      lastOrderAt: null,
      lastOrderId: null,
      lastService: '',
      lastStatus: '',
      manual: false,
    };

    const brand = String(order.brandName || '').trim();
    const src = order.source === 'whatsapp' ? 'whatsapp' : 'website';
    const nextBrands = brand && !prev.brands.includes(brand) ? [...prev.brands, brand] : prev.brands;
    const nextSources = !prev.sources.includes(src) ? [...prev.sources, src] : prev.sources;
    const priceNum =
      order.status !== 'Cancelled' && typeof order.price === 'number' && Number.isFinite(order.price)
        ? order.price
        : 0;

    byPhone.set(wa, {
      whatsapp: wa,
      name: String(order.customerName || prev.name || '').trim(),
      email: String(order.email || prev.email || '').trim(),
      brands: nextBrands,
      notes: prev.notes || '',
      totalOrders: prev.totalOrders + 1,
      totalSpent: prev.totalSpent + priceNum,
      sources: nextSources,
      firstOrderAt: prev.firstOrderAt || order.createdAt || null,
      lastOrderAt: order.createdAt || prev.lastOrderAt || null,
      lastOrderId: order.id || prev.lastOrderId || null,
      lastService: String(order.productName || prev.lastService || '').trim(),
      lastStatus: String(order.status || prev.lastStatus || '').trim(),
      manual: false,
    });
  }

  const result = [];
  for (const client of byPhone.values()) {
    if (client.totalOrders > 0 || client.manual) {
      result.push(client);
    }
  }

  return result.sort((a, b) => {
    const ta = new Date(a.lastOrderAt || a.firstOrderAt || 0).getTime() || 0;
    const tb = new Date(b.lastOrderAt || b.firstOrderAt || 0).getTime() || 0;
    return tb - ta;
  });
}

async function extractGitHubError(res) {
  try {
    const data = await res.json();
    if (data && data.message) return String(data.message).slice(0, 180);
  } catch {}
  return res.statusText || 'Request failed';
}

function encodeRepoPath(repoPath) {
  return String(repoPath)
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

async function resolveDefaultBranch(cfg) {
  if (defaultBranchCache.repo === cfg.fullName && defaultBranchCache.branch) {
    return defaultBranchCache.branch;
  }
  const url = `${GITHUB_API_BASE}/repos/${cfg.owner}/${cfg.repo}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: githubHeaders(cfg.token),
  });
  if (!res.ok) {
    const msg = await extractGitHubError(res);
    throw new Error(`GitHub repository check failed (${res.status}): ${msg}`);
  }
  const json = await res.json();
  const branch = String(json?.default_branch || 'main').trim() || 'main';
  defaultBranchCache = { repo: cfg.fullName, branch };
  return branch;
}

async function readGitHubJson(repoPath, { fallback = [], force = false } = {}) {
  const cfg = getGitHubConfig();
  if (!cfg) {
    return { configured: false, data: fallback, sha: null };
  }

  const cacheKey = `${cfg.fullName}:${repoPath}`;
  const cached = fileCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { configured: true, data: cached.data, sha: cached.sha, fromCache: true };
  }

  try {
    const branch = await resolveDefaultBranch(cfg);
    const url = `${GITHUB_API_BASE}/repos/${cfg.owner}/${cfg.repo}/contents/${encodeRepoPath(repoPath)}?ref=${encodeURIComponent(branch)}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: githubHeaders(cfg.token),
    });

    if (res.status === 404) {
      fileCache.set(cacheKey, { data: fallback, sha: null, fetchedAt: Date.now() });
      lastSyncAt = new Date().toISOString();
      lastError = null;
      return { configured: true, data: fallback, sha: null, missing: true };
    }

    if (!res.ok) {
      const msg = await extractGitHubError(res);
      throw new Error(`GitHub read failed for ${repoPath} (${res.status}): ${msg}`);
    }

    const json = await res.json();
    let contentBase64 = String(json?.content || '').replace(/\n/g, '');

    if (!contentBase64 && json?.sha) {
      const blobRes = await fetch(
        `${GITHUB_API_BASE}/repos/${cfg.owner}/${cfg.repo}/git/blobs/${encodeURIComponent(json.sha)}`,
        {
          method: 'GET',
          headers: githubHeaders(cfg.token),
        }
      );
      if (!blobRes.ok) {
        const msg = await extractGitHubError(blobRes);
        throw new Error(`GitHub blob read failed for ${repoPath} (${blobRes.status}): ${msg}`);
      }
      const blobJson = await blobRes.json();
      contentBase64 = String(blobJson?.content || '').replace(/\n/g, '');
    }

    let parsed = fallback;
    if (contentBase64) {
      const decoded = Buffer.from(contentBase64, 'base64').toString('utf8');
      parsed = JSON.parse(decoded);
    }

    fileCache.set(cacheKey, { data: parsed, sha: json?.sha || null, fetchedAt: Date.now() });
    lastSyncAt = new Date().toISOString();
    lastError = null;
    return { configured: true, data: parsed, sha: json?.sha || null };
  } catch (err) {
    lastError = String(err?.message || err).slice(0, 220);
    throw err;
  }
}

async function putGitHubJsonOnce(cfg, branch, repoPath, data, message, sha, compact = false) {
  const jsonText = compact ? JSON.stringify(data) : JSON.stringify(data, null, 2);
  const encodedContent = Buffer.from(jsonText, 'utf8').toString('base64');
  const body = {
    message: String(message || `Update ${repoPath}`).slice(0, 120),
    content: encodedContent,
    branch,
  };
  if (sha) body.sha = sha;

  const url = `${GITHUB_API_BASE}/repos/${cfg.owner}/${cfg.repo}/contents/${encodeRepoPath(repoPath)}`;
  return await fetch(url, {
    method: 'PUT',
    headers: githubHeaders(cfg.token),
    body: JSON.stringify(body),
  });
}

function withWriteLock(taskFn) {
  const next = writeQueue.then(taskFn, taskFn);
  writeQueue = next.catch(() => {});
  return next;
}

async function writeGitHubJson(repoPath, data, message, options = {}) {
  const compact = Boolean(options?.compact);
  return withWriteLock(async () => {
    const cfg = getGitHubConfig();
    if (!cfg) {
      return { configured: false, saved: false };
    }

    try {
      const branch = await resolveDefaultBranch(cfg);
      const cacheKey = `${cfg.fullName}:${repoPath}`;
      let currentSha = fileCache.get(cacheKey)?.sha || null;

      if (!currentSha) {
        const latest = await readGitHubJson(repoPath, { fallback: null, force: true });
        currentSha = latest.sha || null;
      }

      let res = await putGitHubJsonOnce(cfg, branch, repoPath, data, message, currentSha, compact);

      if (res.status === 409 || res.status === 422) {
        const refreshed = await readGitHubJson(repoPath, { fallback: null, force: true });
        res = await putGitHubJsonOnce(cfg, branch, repoPath, data, message, refreshed.sha || null, compact);
      }

      if (!res.ok) {
        const msg = await extractGitHubError(res);
        throw new Error(`GitHub write failed for ${repoPath} (${res.status}): ${msg}`);
      }

      const json = await res.json();
      const nextSha = json?.content?.sha || null;
      fileCache.set(cacheKey, { data, sha: nextSha, fetchedAt: Date.now() });
      lastSyncAt = new Date().toISOString();
      lastError = null;
      return { configured: true, saved: true, sha: nextSha };
    } catch (err) {
      lastError = String(err?.message || err).slice(0, 220);
      throw err;
    }
  });
}

async function deleteGitHubFile(repoPath, message) {
  return withWriteLock(async () => {
    const cfg = getGitHubConfig();
    if (!cfg) {
      return { configured: false, deleted: false };
    }

    try {
      const branch = await resolveDefaultBranch(cfg);
      const cacheKey = `${cfg.fullName}:${repoPath}`;
      const latest = await readGitHubJson(repoPath, { fallback: null, force: true });
      const currentSha = latest.sha || null;

      if (!currentSha) {
        fileCache.delete(cacheKey);
        lastSyncAt = new Date().toISOString();
        lastError = null;
        return { configured: true, deleted: true, missing: true };
      }

      const url = `${GITHUB_API_BASE}/repos/${cfg.owner}/${cfg.repo}/contents/${encodeRepoPath(repoPath)}`;
      let res = await fetch(url, {
        method: 'DELETE',
        headers: githubHeaders(cfg.token),
        body: JSON.stringify({
          message: String(message || `Delete ${repoPath}`).slice(0, 120),
          sha: currentSha,
          branch,
        }),
      });

      if (res.status === 409) {
        const refreshed = await readGitHubJson(repoPath, { fallback: null, force: true });
        if (!refreshed.sha) {
          fileCache.delete(cacheKey);
          return { configured: true, deleted: true, missing: true };
        }
        res = await fetch(url, {
          method: 'DELETE',
          headers: githubHeaders(cfg.token),
          body: JSON.stringify({
            message: String(message || `Delete ${repoPath}`).slice(0, 120),
            sha: refreshed.sha,
            branch,
          }),
        });
      }

      if (!res.ok && res.status !== 404) {
        const msg = await extractGitHubError(res);
        throw new Error(`GitHub delete failed for ${repoPath} (${res.status}): ${msg}`);
      }

      fileCache.delete(cacheKey);
      lastSyncAt = new Date().toISOString();
      lastError = null;
      return { configured: true, deleted: true };
    } catch (err) {
      lastError = String(err?.message || err).slice(0, 220);
      throw err;
    }
  });
}

function clearGitHubCache() {
  fileCache.clear();
  defaultBranchCache = { repo: '', branch: '' };
}

module.exports = {
  ORDERS_REPO_PATH,
  CLIENTS_REPO_PATH,
  parseGitHubRepo,
  getGitHubConfig,
  isGitHubConfigured,
  getStorageStatus,
  deriveClientsFromOrders,
  readGitHubJson,
  writeGitHubJson,
  deleteGitHubFile,
  clearGitHubCache,
};
