'use strict';

const express = require('express');
const cookie = require('cookie');
const { SERVICES_CATALOG, STUDIO_BRAND } = require('../shared/catalog.cjs');
const store = require('./orderStore');
const { sendServicesSelectorMenu } = require('./orderFlow');
const {
  getActiveSocket,
  getSessionStatus,
  sendTextMessage,
  requestPairingCodeForPhone,
  logoutAndResetSession,
} = require('./whatsappSession');

const ADMIN_COOKIE_NAME = 'hus_railway_admin';

function parseCookies(req) {
  try {
    return cookie.parse(String(req.headers.cookie || ''));
  } catch {
    return {};
  }
}

function isSecureRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  return proto === 'https' || Boolean(req.secure);
}

function setSessionCookie(req, res, token) {
  const isHttps = isSecureRequest(req);
  const attrs = [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    `Max-Age=${7 * 24 * 60 * 60}`,
  ];
  if (isHttps) attrs.push('Secure', 'Partitioned');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req, res) {
  const isHttps = isSecureRequest(req);
  const attrs = [
    `${ADMIN_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isHttps) attrs.push('Secure', 'Partitioned');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function extractAuthToken(req) {
  const authHeader = String(req.headers.authorization || '').trim();
  if (/^Bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^Bearer\s+/i, '').trim();
  }
  const cookies = parseCookies(req);
  return cookies[ADMIN_COOKIE_NAME] || '';
}

function createApiRouter() {
  const router = express.Router();

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    next();
  });

  const requireAdminOrSecret = (req, res, next) => {
    const secretHeader = String(req.headers['x-whatsapp-api-secret'] || '').trim();
    if (secretHeader && store.verifyApiSecretHeader(secretHeader)) {
      return next();
    }
    const token = extractAuthToken(req);
    if (token && store.verifyAdminToken(token)) {
      return next();
    }
    return res.status(401).json({ error: 'Unauthorized' });
  };

  // Healthcheck
  router.get('/health', (_req, res) => {
    const wa = getSessionStatus();
    return res.json({
      ok: true,
      service: 'hira-ulfat-studio-railway-bot',
      botConnected: wa.connected,
      state: wa.state,
      sessionStorage: wa.sessionStorage,
      storage: store.getStorageStatus(),
      uptimeSec: Math.round(process.uptime()),
    });
  });

  // Public shared catalog (matches website)
  router.get('/catalog', (_req, res) => {
    const wa = getSessionStatus();
    return res.json({
      ok: true,
      brand: STUDIO_BRAND,
      services: SERVICES_CATALOG,
      botConnected: wa.connected,
      railwayConfigured: true,
    });
  });

  // ── Website OTP Order Endpoints ──────────────────────────────────────────
  router.post('/orders/request-otp', async (req, res) => {
    try {
      const validated = store.buildValidatedOrderPayload(req.body || {});
      if (validated.error) {
        return res.status(400).json({ error: validated.error });
      }
      if (!getActiveSocket()) {
        return res.status(503).json({
          error: 'WhatsApp bot is currently offline or reconnecting. Please try again shortly or order directly on WhatsApp.',
          code: 'BOT_OFFLINE',
        });
      }

      const otpResult = store.createPendingOtp(validated.phone, validated.payload);
      if (otpResult.error) {
        return res.status(otpResult.statusCode || 429).json({
          error: otpResult.error,
          retryAfterSec: otpResult.retryAfterSec,
        });
      }

      const otpMsg = `Your *${STUDIO_BRAND.name}* order verification code is: *${otpResult.otp}*\n\nValid for 5 minutes. Do not share this code with anyone.`;
      try {
        await sendTextMessage(validated.phone, otpMsg);
        return res.json({
          ok: true,
          whatsapp: validated.phone,
          message: '6-digit verification code sent to your WhatsApp.',
        });
      } catch {
        store.clearPendingOtp(validated.phone);
        return res.status(503).json({
          error: 'Could not deliver OTP on WhatsApp right now. Please try again shortly.',
          code: 'BOT_OFFLINE',
        });
      }
    } catch (err) {
      console.error('[api] request-otp error:', err?.message || err);
      return res.status(500).json({ error: 'Unable to send OTP right now.' });
    }
  });

  router.post('/orders/verify-otp', async (req, res) => {
    try {
      const phone = store.normalizeWa(req.body?.whatsapp || '');
      const otp = String(req.body?.otp || '').trim();
      if (phone.length < 10 || otp.length !== 6) {
        return res.status(400).json({ error: 'Enter your WhatsApp number and 6-digit OTP code.' });
      }

      const result = await store.verifyPendingOtpAsync(phone, otp);
      if (result.error) {
        return res.status(result.statusCode || 400).json({ error: result.error });
      }

      const newOrder = result.order;
      if (getActiveSocket()) {
        // Send receipt to customer & alert to studio admin (non-blocking)
        sendTextMessage(newOrder.whatsapp, store.formatReceiptText(newOrder)).catch(() => {});
        const adminDigits = store.getAdminWhatsappDigits();
        const alertText = [
          '*New Website Order (OTP Verified)*',
          `Order ID: *${newOrder.id}*`,
          `Service: ${newOrder.productName} (${newOrder.priceLabel})`,
          newOrder.designStyle ? `Style: ${newOrder.designStyle}` : '',
          `Brand / Project: ${newOrder.brandName}`,
          newOrder.brandTitle ? `Title / Tagline: ${newOrder.brandTitle}` : '',
          newOrder.projectDetails ? `Details: ${newOrder.projectDetails}` : '',
          `Customer: ${newOrder.customerName}`,
          `WhatsApp: +${newOrder.whatsapp}`,
          `Email: ${newOrder.email}`,
          '',
          `— ${STUDIO_BRAND.name}`,
        ].filter(Boolean).join('\n');
        sendTextMessage(adminDigits, alertText).catch(() => {});
      }

      return res.json({ ok: true, order: newOrder });
    } catch (err) {
      console.error('[api] verify-otp error:', err?.message || err);
      return res.status(500).json({ error: 'Could not verify OTP right now.' });
    }
  });

  // ── Admin Auth Endpoints ─────────────────────────────────────────────────
  router.get('/admin/status', (req, res) => {
    const authStatus = store.getAdminAuthStatus();
    const token = extractAuthToken(req);
    const authenticated = Boolean(token && store.verifyAdminToken(token));
    const wa = getSessionStatus();
    return res.json({
      ok: true,
      ...authStatus,
      authenticated,
      railwayConfigured: true,
      botConnected: wa.connected,
      whatsappState: wa.state,
      storage: store.getStorageStatus(),
    });
  });

  router.post('/admin/login', (req, res) => {
    const { username, password } = req.body || {};
    if (!store.getAdminAuthStatus().configured) {
      return res.status(503).json({
        error: 'Set ADMIN_USERNAME and ADMIN_PASSWORD environment variables in Railway first.',
      });
    }
    if (!store.verifyAdminCredentials(username, password)) {
      return res.status(401).json({ error: 'Invalid admin username or password.' });
    }
    const token = store.computeExpectedSessionToken();
    setSessionCookie(req, res, token);
    return res.json({ ok: true, token });
  });

  router.post('/admin/logout', (req, res) => {
    clearSessionCookie(req, res);
    return res.json({ ok: true });
  });

  // ── Orders & Clients Management (matches Website /api/admin/*) ───────────
  router.get('/admin/orders', requireAdminOrSecret, async (_req, res) => {
    try {
      const { orders, clients, storage } = await store.loadOrdersAndClientsAsync();
      return res.json({ ok: true, orders, clients, storage, botConnected: getSessionStatus().connected });
    } catch (err) {
      return res.status(502).json({
        error: err?.message || 'Failed to load orders and clients.',
        storage: store.getStorageStatus(),
      });
    }
  });

  router.post('/admin/sync', requireAdminOrSecret, async (_req, res) => {
    try {
      store.clearGitHubCache();
      const { orders, clients, storage } = await store.loadOrdersAndClientsAsync({ force: true });
      return res.json({ ok: true, orders, clients, storage });
    } catch (err) {
      return res.status(502).json({
        error: err?.message || 'Failed to sync from GitHub storage.',
        storage: store.getStorageStatus(),
      });
    }
  });

  router.patch('/admin/orders/:id', requireAdminOrSecret, async (req, res) => {
    try {
      const orderId = String(req.params.id || '').trim();
      const newStatus = String(req.body?.status || '').trim();
      const notifyWhatsApp = Boolean(req.body?.notifyWhatsApp);

      const updated = await store.updateOrderStatusAsync(orderId, newStatus);
      if (updated.error) {
        return res.status(updated.statusCode || 400).json({ error: updated.error });
      }

      let whatsappNotified = false;
      if (notifyWhatsApp && getActiveSocket()) {
        try {
          await sendTextMessage(
            updated.order.whatsapp,
            `Assalam-o-Alaikum ${updated.order.customerName},\nYour *${STUDIO_BRAND.name}* order *${updated.order.id}* (${updated.order.productName}) status is now: *${newStatus}*.\n\n— ${STUDIO_BRAND.name}`
          );
          whatsappNotified = true;
        } catch {
          whatsappNotified = false;
        }
      }

      return res.json({
        ok: true,
        order: updated.order,
        clients: updated.clients,
        storage: updated.storage,
        whatsappNotified,
      });
    } catch (err) {
      return res.status(502).json({
        error: err?.message || 'Failed to update order status.',
        storage: store.getStorageStatus(),
      });
    }
  });

  router.delete('/admin/orders/:id', requireAdminOrSecret, async (req, res) => {
    try {
      const result = await store.deleteOrderByIdAsync(String(req.params.id || '').trim());
      if (!result.deleted) {
        return res.status(404).json({ error: 'Order not found.' });
      }
      return res.json({ ok: true, clients: result.clients, storage: result.storage });
    } catch (err) {
      return res.status(502).json({
        error: err?.message || 'Failed to delete order.',
        storage: store.getStorageStatus(),
      });
    }
  });

  router.get('/admin/clients', requireAdminOrSecret, async (_req, res) => {
    try {
      const { clients, storage } = await store.loadOrdersAndClientsAsync();
      return res.json({ ok: true, clients, storage });
    } catch (err) {
      return res.status(502).json({
        error: err?.message || 'Failed to load clients.',
        storage: store.getStorageStatus(),
      });
    }
  });

  router.post('/admin/clients', requireAdminOrSecret, async (req, res) => {
    try {
      const result = await store.upsertClientAsync(req.body || {});
      if (result.error) {
        return res.status(result.statusCode || 400).json({ error: result.error });
      }
      return res.json({
        ok: true,
        client: result.client,
        clients: result.clients,
        storage: result.storage,
      });
    } catch (err) {
      return res.status(502).json({
        error: err?.message || 'Failed to save client.',
        storage: store.getStorageStatus(),
      });
    }
  });

  router.delete('/admin/clients/:whatsapp', requireAdminOrSecret, async (req, res) => {
    try {
      const result = await store.deleteClientByWhatsappAsync(req.params.whatsapp);
      if (result.error) {
        return res.status(result.statusCode || 400).json({ error: result.error });
      }
      if (!result.deleted) {
        return res.status(404).json({ error: 'Client not found.' });
      }
      return res.json({ ok: true, clients: result.clients, storage: result.storage });
    } catch (err) {
      return res.status(502).json({
        error: err?.message || 'Failed to delete client.',
        storage: store.getStorageStatus(),
      });
    }
  });

  // ── WhatsApp Bot Control Endpoints (Admin / Secret protected) ────────────
  router.get('/whatsapp/status', requireAdminOrSecret, (_req, res) => {
    return res.json({ ok: true, ...getSessionStatus() });
  });

  router.post('/whatsapp/pair', requireAdminOrSecret, async (req, res) => {
    try {
      const phone = req.body?.phone || req.body?.whatsapp || '';
      const result = await requestPairingCodeForPhone(phone);
      return res.json({ ok: true, ...result });
    } catch (err) {
      const status = Number.isInteger(err?.statusCode) ? err.statusCode : 503;
      return res.status(status).json({ error: err?.message || 'Could not generate pairing code.' });
    }
  });

  router.post('/whatsapp/logout', requireAdminOrSecret, async (_req, res) => {
    try {
      await logoutAndResetSession();
      return res.json({ ok: true, message: 'WhatsApp session cleared. Awaiting new QR/pairing.' });
    } catch (err) {
      return res.status(500).json({ error: err?.message || 'Could not reset WhatsApp session.' });
    }
  });

  router.post('/whatsapp/send-menu', requireAdminOrSecret, async (req, res) => {
    try {
      const sock = getActiveSocket();
      if (!sock) return res.status(503).json({ error: 'WhatsApp bot is not connected.' });
      const phone = store.normalizeWa(req.body?.whatsapp || req.body?.phone || '');
      if (phone.length < 10) {
        return res.status(400).json({ error: 'Enter a valid WhatsApp number (e.g. 03044541401).' });
      }
      await sendServicesSelectorMenu(sock, `${phone}@s.whatsapp.net`);
      return res.json({
        ok: true,
        whatsapp: phone,
        message: `${SERVICES_CATALOG.length}-service selector menu sent.`,
      });
    } catch (err) {
      return res.status(500).json({ error: err?.message || 'Failed to send selector menu.' });
    }
  });

  router.post('/whatsapp/send-message', requireAdminOrSecret, async (req, res) => {
    try {
      const phone = store.normalizeWa(req.body?.whatsapp || req.body?.phone || '');
      const text = store.sanitizeText(req.body?.message || req.body?.text || '', 2000);
      if (phone.length < 10 || !text) {
        return res.status(400).json({ error: 'Provide both a valid WhatsApp number and message text.' });
      }
      await sendTextMessage(phone, text);
      return res.json({ ok: true, whatsapp: phone });
    } catch (err) {
      return res.status(503).json({ error: err?.message || 'Could not send WhatsApp message.' });
    }
  });

  router.post('/whatsapp/send-receipt', requireAdminOrSecret, async (req, res) => {
    try {
      const orderId = String(req.body?.orderId || '').trim();
      if (!orderId) return res.status(400).json({ error: 'orderId is required.' });
      const { orders } = await store.loadOrdersAndClientsAsync();
      const order = orders.find((o) => o.id === orderId);
      if (!order) return res.status(404).json({ error: 'Order not found.' });
      await sendTextMessage(order.whatsapp, store.formatReceiptText(order));
      return res.json({ ok: true, orderId: order.id, whatsapp: order.whatsapp });
    } catch (err) {
      return res.status(503).json({ error: err?.message || 'Could not send WhatsApp receipt.' });
    }
  });

  return router;
}

module.exports = { createApiRouter };
