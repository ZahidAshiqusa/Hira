'use strict';

const dns = require('node:dns');
if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}

const path = require('path');
const express = require('express');
const dotenv = require('dotenv');

dotenv.config({ override: false });

const { getAllowedOrigins } = require('./lib/config');
const { createApiRouter } = require('./lib/apiRoutes');
const { startWhatsAppBot, getSessionStatus, shutdownWhatsAppBot } = require('./lib/whatsappSession');
const { getStorageStatus } = require('./lib/orderStore');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.set('trust proxy', 1);
app.use(express.json({ limit: '6mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// CORS allowlist (only reflect explicitly allowed website origins)
app.use((req, res, next) => {
  const origin = String(req.headers.origin || '').trim();
  const allowed = getAllowedOrigins();
  if (origin && allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Whatsapp-Api-Secret');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// Root & health endpoints
app.get('/health', (_req, res) => {
  const wa = getSessionStatus();
  return res.json({
    ok: true,
    service: 'hira-ulfat-studio-railway-bot',
    botConnected: wa.connected,
    state: wa.state,
    sessionStorage: wa.sessionStorage,
    storage: getStorageStatus(),
  });
});

app.get('/', (_req, res) => {
  const wa = getSessionStatus();
  return res.json({
    ok: true,
    name: 'HIRA ULFAT STUDIO — Railway WhatsApp Bot API',
    botConnected: wa.connected,
    state: wa.state,
    sessionStorageMode: wa.sessionStorage?.mode || 'local',
    storageMode: getStorageStatus().mode,
    endpoints: {
      health: '/api/health',
      catalog: '/api/catalog',
      pairingPortal: '/pair',
    },
  });
});

app.get('/pair', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'pair.html'));
});

app.use('/api', createApiRouter());

app.use((err, _req, res, _next) => {
  console.error('[server] Unhandled error:', err?.message || err);
  res.status(500).json({ error: 'Internal server error' });
});

const server = app.listen(PORT, HOST, () => {
  console.log(`[server] HIRA ULFAT STUDIO Railway bot listening on http://${HOST}:${PORT}`);
  if (process.env.DISABLE_BOT_AUTOSTART !== 'true') {
    startWhatsAppBot().catch((err) => {
      console.error('[server] WhatsApp bot startup warning:', err?.message || err);
    });
  }
});

let shuttingDown = false;
async function handleShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] Received ${signal}, shutting down gracefully...`);
  try {
    await shutdownWhatsAppBot();
  } catch {}
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));
