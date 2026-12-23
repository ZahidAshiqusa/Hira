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
const {
  isSupabaseConfigured,
  useSupabaseAuthState,
  clearSupabaseSession,
  getSessionStorageStatus,
} = require('./supabaseAuthState');

const SESSION_FOLDER = path.join(SESSIONS_DIR, 'primary');

let activeSocket = null;
let connectionState = 'disconnected'; // disconnected | connecting | qr | connected
let qrDataUrl = null;
let pairingCode = null;
let connectedPhone = null;
let lastError = null;
let reconnectTimer = null;
let reconnectAttempts = 0;
let isStarting = false;
let manualLogout = false;

setInterval(() => pruneStaleFlows(), 5 * 60_000).unref();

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
    throw new Error('WhatsApp bot is not connected.');
  }
  const clean = normalizeWa(rawPhone);
  if (clean.length < 10) {
    throw new Error('Invalid WhatsApp number.');
  }
  const jid = `${clean}@s.whatsapp.net`;
  return await sock.sendMessage(jid, { text: String(text || '') });
}

function scheduleReconnect() {
  if (manualLogout || reconnectTimer) return;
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
  if (isSupabaseConfigured()) {
    await clearSupabaseSession().catch((err) => {
      console.warn('[whatsapp] Could not clear Supabase session:', err?.message || err);
    });
  }
  try {
    fs.rmSync(SESSION_FOLDER, { recursive: true, force: true });
  } catch {}
}

async function loadAuthState() {
  if (isSupabaseConfigured()) {
    console.log('[whatsapp] Using Supabase persistent session storage.');
    return await useSupabaseAuthState();
  }
  console.log('[whatsapp] Supabase env vars not set — using local file session fallback.');
  fs.mkdirSync(SESSION_FOLDER, { recursive: true });
  return await useMultiFileAuthState(SESSION_FOLDER);
}

async function startWhatsAppBot() {
  if (isStarting) return;
  isStarting = true;
  manualLogout = false;
  lastError = null;
  connectionState = 'connecting';

  try {
    const { state, saveCreds } = await loadAuthState();
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: [2, 3000, 1015901307] }));
    const logger = pino({ level: 'silent' });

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
      }

      if (connection === 'close') {
        const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        activeSocket = null;
        connectedPhone = null;
        qrDataUrl = null;

        if (isLoggedOut) {
          connectionState = 'disconnected';
          lastError = 'Session logged out from WhatsApp. Please re-pair.';
          console.warn('[whatsapp] Logged out — clearing session credentials.');
          await clearStoredSession();
          if (!manualLogout) {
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
    connectionState = 'disconnected';
    lastError = String(err?.message || err).slice(0, 220);
    console.error('[whatsapp] Failed to start socket:', lastError);
    scheduleReconnect();
  } finally {
    isStarting = false;
  }
}

async function requestPairingCodeForPhone(rawPhone) {
  const clean = normalizeWa(rawPhone);
  if (clean.length < 10 || clean.length > 15) {
    throw new Error('Enter a valid WhatsApp number (e.g. 03044541401 or 923044541401).');
  }
  if (!activeSocket) {
    await startWhatsAppBot();
    await new Promise((r) => setTimeout(r, 1500));
  }
  if (!activeSocket || typeof activeSocket.requestPairingCode !== 'function') {
    throw new Error('WhatsApp socket is initializing. Please try again in a few seconds.');
  }
  if (connectionState === 'connected') {
    throw new Error('WhatsApp is already connected.');
  }
  const code = await activeSocket.requestPairingCode(clean);
  const formatted = String(code || '').match(/.{1,4}/g)?.join('-') || String(code || '');
  pairingCode = formatted;
  return { phone: clean, pairingCode: formatted };
}

async function logoutAndResetSession() {
  manualLogout = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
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
  connectionState = 'disconnected';
  await clearStoredSession();
  setTimeout(() => {
    manualLogout = false;
    startWhatsAppBot().catch(() => {});
  }, 800);
}

module.exports = {
  startWhatsAppBot,
  getActiveSocket,
  getSessionStatus,
  sendTextMessage,
  requestPairingCodeForPhone,
  logoutAndResetSession,
};
