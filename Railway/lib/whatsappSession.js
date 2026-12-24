'use strict';

const fs = require('fs');
const path = require('path');
const pino = require('pino');
const QRCode = require('qrcode');
const { Boom } = require('@hapi/boom');
const {
  default: makeWASocket,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  makeCacheableSignalKeyStore,
} = require('baileys');

const { SESSIONS_DIR } = require('./config');
const { normalizeWa } = require('./orderStore');
const { extractInputText, handleOrderMessage, pruneStaleFlows } = require('./orderFlow');
const { handleHiddenPlayCommand } = require('./playCommand');
const { isGitHubConfigured } = require('./githubDataStore');
const {
  useGitHubAuthState,
  flushGitHubSession,
  clearGitHubSession,
  getSessionStorageStatus,
} = require('./githubAuthState');

const SESSION_FOLDER = path.join(SESSIONS_DIR, 'primary');
const FALLBACK_BAILEYS_VERSION = [2, 3000, 1015901307];
const VERSION_FETCH_TIMEOUT_MS = 4_000;
const PAIR_SOCKET_WAIT_MS = 15_000;

let activeSocket = null;
let connectionState = 'disconnected'; // disconnected | connecting | qr | connected
let qrDataUrl = null;
let pairingCode = null;
let connectedPhone = null;
let lastError = null;
let reconnectTimer = null;
let reconnectAttempts = 0;
let startPromise = null;
let manualLogout = false;
let isShuttingDown = false;

const pruneInterval = setInterval(() => pruneStaleFlows(), 5 * 60_000);
pruneInterval.unref();

function makeHttpError(message, statusCode) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function getSessionStatus() {
  return {
    state: connectionState,
    connected: connectionState === 'connected' && Boolean(activeSocket),
    phone: connectedPhone,
    qrDataUrl: connectionState === 'qr' ? qrDataUrl : null,
    pairingCode,
    lastError,
    sessionStorage: getSessionStorageStatus(),
  };
}

function getActiveSocket() {
  return connectionState === 'connected' ? activeSocket : null;
}

async function sendTextMessage(rawPhone, text) {
  const sock = getActiveSocket();
  if (!sock) {
    throw makeHttpError('WhatsApp bot is not connected.', 503);
  }
  const clean = normalizeWa(rawPhone);
  if (clean.length < 10) {
    throw makeHttpError('Invalid WhatsApp number.', 400);
  }
  const jid = `${clean}@s.whatsapp.net`;
  return await sock.sendMessage(jid, { text: String(text || '') });
}

function clearReconnectTimer() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function scheduleReconnect() {
  if (manualLogout || isShuttingDown || reconnectTimer) return;
  reconnectAttempts += 1;
  const delayMs = Math.min(30_000, 2_000 * Math.pow(1.5, Math.min(reconnectAttempts, 6)));
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    startWhatsAppBot().catch((err) => {
      console.error('[whatsapp] Reconnect failed:', err?.message || err);
    });
  }, delayMs);
}

async function clearStoredSession() {
  if (isGitHubConfigured()) {
    await clearGitHubSession().catch((err) => {
      console.warn('[whatsapp] Could not clear GitHub session:', err?.message || err);
    });
  }
  try {
    fs.rmSync(SESSION_FOLDER, { recursive: true, force: true });
  } catch {}
}

async function loadAuthState() {
  if (isGitHubConfigured()) {
    console.log('[whatsapp] Using GitHub persistent session storage (data/whatsapp-session.json).');
    return await useGitHubAuthState();
  }
  console.log('[whatsapp] GITHUB_TOKEN / GITHUB_REPO not set — using local file session fallback.');
  fs.mkdirSync(SESSION_FOLDER, { recursive: true });
  return await useMultiFileAuthState(SESSION_FOLDER);
}

async function fetchBaileysVersionSafe() {
  let timer;
  try {
    const timeoutPromise = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ version: FALLBACK_BAILEYS_VERSION }), VERSION_FETCH_TIMEOUT_MS);
    });
    const result = await Promise.race([
      fetchLatestBaileysVersion().catch(() => ({ version: FALLBACK_BAILEYS_VERSION })),
      timeoutPromise,
    ]);
    return Array.isArray(result?.version) ? result.version : FALLBACK_BAILEYS_VERSION;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function startWhatsAppBot() {
  if (isShuttingDown) return;
  if (startPromise) return startPromise;

  clearReconnectTimer();
  manualLogout = false;
  lastError = null;
  connectionState = 'connecting';

  startPromise = (async () => {
    try {
      const { state, saveCreds } = await loadAuthState();
      const version = await fetchBaileysVersionSafe();
      const logger = pino({ level: 'silent' });

      if (isShuttingDown || manualLogout) return;

      const sock = makeWASocket({
        version,
        logger,
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, logger),
        },
        printQRInTerminal: false,
        browser: ['HIRA ULFAT STUDIO', 'Chrome', '126.0.0'],
        markOnlineOnConnect: false,
        syncFullHistory: false,
      });

      activeSocket = sock;

      sock.ev.on('creds.update', saveCreds);

      sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          connectionState = 'qr';
          pairingCode = null;
          lastError = null;
          try {
            qrDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
          } catch {
            qrDataUrl = null;
          }
          console.log('[whatsapp] QR ready — open /pair to link your WhatsApp.');
        }

        if (connection === 'open') {
          connectionState = 'connected';
          qrDataUrl = null;
          pairingCode = null;
          reconnectAttempts = 0;
          lastError = null;
          const rawId = String(sock.user?.id || '').split(':')[0].split('@')[0];
          connectedPhone = normalizeWa(rawId) || rawId || null;
          console.log(`[whatsapp] Connected as +${connectedPhone || 'unknown'}`);
          if (isGitHubConfigured()) {
            flushGitHubSession().catch(() => {});
          }
        }

        if (connection === 'close') {
          if (activeSocket === sock) {
            activeSocket = null;
          }
          const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
          const isLoggedOut = statusCode === DisconnectReason.loggedOut;
          connectedPhone = null;
          qrDataUrl = null;

          if (isLoggedOut) {
            connectionState = 'disconnected';
            lastError = 'Session logged out from WhatsApp. Please re-pair.';
            console.warn('[whatsapp] Logged out — clearing session credentials.');
            await clearStoredSession();
            if (!manualLogout && !isShuttingDown) {
              scheduleReconnect();
            }
          } else {
            connectionState = 'disconnected';
            lastError = lastDisconnect?.error?.message || 'Connection closed, reconnecting...';
            scheduleReconnect();
          }
        }
      });

      sock.ev.on('messages.upsert', async (event) => {
        if (event.type !== 'notify') return;
        const list = Array.isArray(event.messages) ? event.messages : [];
        for (const msg of list) {
          try {
            if (!msg?.message || msg.key?.fromMe) continue;
            const text = extractInputText(msg);
            const handledPlay = await handleHiddenPlayCommand(sock, msg, text);
            if (handledPlay) continue;
            await handleOrderMessage(sock, msg);
          } catch (err) {
            console.error('[whatsapp] message handler error:', err?.message || err);
          }
        }
      });
    } catch (err) {
      activeSocket = null;
      connectionState = 'disconnected';
      lastError = String(err?.message || err).slice(0, 360);
      console.error('[whatsapp] Failed to start socket:', lastError);
      scheduleReconnect();
    } finally {
      startPromise = null;
    }
  })();

  return startPromise;
}

async function waitForPairingSocket(timeoutMs = PAIR_SOCKET_WAIT_MS) {
  const deadline = Date.now() + timeoutMs;

  if (!activeSocket) {
    if (startPromise) {
      await startPromise;
    } else {
      await startWhatsAppBot();
    }
  }

  while (Date.now() < deadline) {
    if (connectionState === 'connected') {
      throw makeHttpError('WhatsApp is already connected.', 409);
    }
    if (activeSocket && typeof activeSocket.requestPairingCode === 'function') {
      return activeSocket;
    }
    if (!startPromise && lastError && connectionState === 'disconnected') {
      throw makeHttpError(lastError, 503);
    }
    await new Promise((r) => setTimeout(r, 250));
    if (!activeSocket && !startPromise && !lastError) {
      await startWhatsAppBot();
    }
  }

  if (lastError) {
    throw makeHttpError(lastError, 503);
  }
  throw makeHttpError('WhatsApp socket is initializing. Please try again in a few seconds.', 503);
}

function isTransientPairingError(err) {
  const msg = String(err?.message || err).toLowerCase();
  return (
    msg.includes('connection closed') ||
    msg.includes('timed out') ||
    msg.includes('not open') ||
    msg.includes('stream errored') ||
    msg.includes('socket')
  );
}

async function requestPairingCodeForPhone(rawPhone) {
  const clean = normalizeWa(rawPhone);
  if (clean.length < 10 || clean.length > 15) {
    throw makeHttpError('Enter a valid WhatsApp number (e.g. 03044541401 or 923044541401).', 400);
  }
  if (connectionState === 'connected') {
    throw makeHttpError('WhatsApp is already connected.', 409);
  }

  let sock = await waitForPairingSocket();

  let code;
  try {
    code = await sock.requestPairingCode(clean);
  } catch (err) {
    if (!isTransientPairingError(err)) {
      throw makeHttpError(String(err?.message || 'Could not generate pairing code.'), 503);
    }
    await new Promise((r) => setTimeout(r, 1500));
    sock = await waitForPairingSocket(8_000);
    code = await sock.requestPairingCode(clean);
  }

  const formatted = String(code || '').match(/.{1,4}/g)?.join('-') || String(code || '');
  pairingCode = formatted;
  return { phone: clean, pairingCode: formatted };
}

async function logoutAndResetSession() {
  manualLogout = true;
  clearReconnectTimer();
  if (startPromise) {
    try {
      await startPromise;
    } catch {}
  }
  try {
    if (activeSocket) {
      await activeSocket.logout();
    }
  } catch {}
  activeSocket = null;
  connectedPhone = null;
  qrDataUrl = null;
  pairingCode = null;
  lastError = null;
  connectionState = 'disconnected';
  await clearStoredSession();
  setTimeout(() => {
    if (isShuttingDown) return;
    manualLogout = false;
    startWhatsAppBot().catch(() => {});
  }, 800);
}

async function shutdownWhatsAppBot() {
  isShuttingDown = true;
  clearReconnectTimer();
  clearInterval(pruneInterval);
  try {
    if (activeSocket && typeof activeSocket.end === 'function') {
      activeSocket.end(undefined);
    }
  } catch {}
  activeSocket = null;
  if (isGitHubConfigured()) {
    await flushGitHubSession().catch(() => {});
  }
}

module.exports = {
  startWhatsAppBot,
  getActiveSocket,
  getSessionStatus,
  sendTextMessage,
  requestPairingCodeForPhone,
  logoutAndResetSession,
  shutdownWhatsAppBot,
};
