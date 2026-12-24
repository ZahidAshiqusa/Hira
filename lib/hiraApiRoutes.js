'use strict';

const express = require('express');
const cookie = require('cookie');
const { SERVICES_CATALOG, STUDIO_BRAND } = require('../shared/catalog.cjs');
const store = require('./hiraOrderStore');

const ADMIN_COOKIE_NAME = 'hus_admin_session';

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

function setAdminSessionCookie(req, res, token) {
  const isHttps = isSecureRequest(req);
  const attrs = [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    `Max-Age=${7 * 24 * 60 * 60}`,
  ];
  if (isHttps) {
    attrs.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearAdminSessionCookie(req, res) {
  const isHttps = isSecureRequest(req);
  const attrs = [
    `${ADMIN_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isHttps) {
    attrs.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function extractAdminToken(req) {
  const authHeader = String(req.headers.authorization || '').trim();
  if (/^Bearer\s+/i.test(authHeader)) {
    return { token: authHeader.replace(/^Bearer\s+/i, '').trim(), fromCookie: false };
  }
  const cookies = parseCookies(req);
  if (cookies[ADMIN_COOKIE_NAME]) {
    return { token: cookies[ADMIN_COOKIE_NAME], fromCookie: true };
  }
  return { token: '', fromCookie: false };
}

function isSameOriginSafe(req) {
  const reqHeader = String(req.headers['x-requested-with'] || '');
  if (reqHeader) return true;
  const origin = String(req.headers.origin || '').trim();
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const expectedHost = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
    return Boolean(expectedHost && originHost === expectedHost);
  } catch {
    return false;
  }
}

function createHiraApiRouter({ sessionManager }) {
  const router = express.Router();

  const isBotConnected = () => {
    try {
      const sock = sessionManager?.getActiveSocket?.();
      return Boolean(sock && typeof sock.sendMessage === 'function');
    } catch {
      return false;
    }
  };

  const sendWhatsAppText = async (phoneDigits, text) => {
    const sock = sessionManager?.getActiveSocket?.();
    if (!sock || typeof sock.sendMessage !== 'function') {
      throw new Error('WhatsApp bot is not connected');
    }
    const clean = store.normalizeWa(phoneDigits);
    const jid = `${clean}@s.whatsapp.net`;
    await sock.sendMessage(jid, {
      text,
      _skipAutoCaption: true,
      _skipLegacySanitize: true,
    });
  };

  const proxyToRailway = async (req, res, remotePath, { method = req.method, body = undefined, authToken = '' } = {}) => {
    const railwayUrl = store.getRailwayBotUrl();
    if (!railwayUrl) return false;
    try {
      const url = new URL(remotePath, railwayUrl);
      const headers = {
        'Content-Type': 'application/json',
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15_000);
      const upstream = await fetch(url.toString(), {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      clearTimeout(timeout);
      const text = await upstream.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        json = { error: text || 'Unexpected response from Railway bot.' };
      }
      res.status(upstream.status).json(json);
      return true;
    } catch (err) {
      res.status(503).json({
        error: 'Unable to reach Railway WhatsApp bot server right now. Please try again shortly.',
        code: 'RAILWAY_UNREACHABLE',
        detail: err?.message || undefined,
      });
      return true;
    }
  };

  // Prevent browser/proxy caching on all studio API endpoints
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    next();
  });

  // Strict admin auth middleware
  const requireAdminAuth = (req, res, next) => {
    const { token, fromCookie } = extractAdminToken(req);
    if (!token || !store.verifyAdminToken(token)) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    if (fromCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !isSameOriginSafe(req)) {
      return res.status(403).json({ error: 'Forbidden origin' });
    }
    req.husAdminToken = token;
    next();
  };

  // Shared public catalog
  router.get('/catalog', (_req, res) => {
    res.json({
      ok: true,
      brand: STUDIO_BRAND,
      services: SERVICES_CATALOG,
      botConnected: isBotConnected(),
      railwayConfigured: Boolean(store.getRailwayBotUrl()),
    });
  });

  // Step 2: Request 6-digit WhatsApp OTP for website orders
  router.post('/orders/request-otp', async (req, res) => {
    try {
      const validated = store.buildValidatedOrderPayload(req.body || {});
      if (validated.error) {
        return res.status(400).json({ error: validated.error });
      }

      if (store.getRailwayBotUrl()) {
        const proxied = await proxyToRailway(req, res, '/api/orders/request-otp', {
          method: 'POST',
          body: validated.payload,
        });
        if (proxied) return;
      }

      if (!isBotConnected()) {
        return res.status(503).json({
          error: 'WhatsApp bot is currently offline or reconnecting. Please try again in a moment or order directly on WhatsApp.',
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
        await sendWhatsAppText(validated.phone, otpMsg);
        return res.json({
          ok: true,
          whatsapp: validated.phone,
          message: '6-digit verification code sent to your WhatsApp.',
        });
      } catch {
        store.clearPendingOtp(validated.phone);
        return res.status(503).json({
          error: 'WhatsApp bot is currently reconnecting. Please try again or order directly on WhatsApp.',
          code: 'BOT_OFFLINE',
        });
      }
    } catch (err) {
      console.error('[hiraApi] request-otp error:', err?.message || err);
      return res.status(500).json({ error: 'Unable to send OTP right now. Please try again.' });
    }
  });

  // Step 3: Verify 6-digit OTP and save order
  router.post('/orders/verify-otp', async (req, res) => {
    try {
      const phone = store.normalizeWa(req.body?.whatsapp || '');
      const otp = String(req.body?.otp || '').trim();
      if (phone.length < 10 || otp.length !== 6) {
        return res.status(400).json({ error: 'Enter your WhatsApp number and 6-digit OTP code.' });
      }

      if (store.getRailwayBotUrl()) {
        const proxied = await proxyToRailway(req, res, '/api/orders/verify-otp', {
          method: 'POST',
          body: { whatsapp: phone, otp },
        });
        if (proxied) return;
      }

      const result = await store.verifyPendingOtpAsync(phone, otp);
      if (result.error) {
        return res.status(result.statusCode || 400).json({ error: result.error });
      }

      const newOrder = result.order;
      // Non-blocking admin alert on WhatsApp
      if (isBotConnected()) {
        const adminDigits = store.getAdminWhatsappDigits();
        const alertText = [
          `*New Website Order (OTP Verified)*`,
          `Order ID: *${newOrder.id}*`,
          `Service: ${newOrder.productName} (${newOrder.priceLabel})`,
          newOrder.designStyle ? `Style: ${newOrder.designStyle}` : '',
          `Logo / Brand Name: ${newOrder.brandName}`,
          newOrder.brandTitle ? `Title / Tagline: ${newOrder.brandTitle}` : '',
          `Customer: ${newOrder.customerName}`,
          `WhatsApp: +${newOrder.whatsapp}`,
          `Email: ${newOrder.email}`,
          '',
          `— ${STUDIO_BRAND.name}`,
        ].filter((line, idx, arr) => line !== '' || idx === arr.length - 2).join('\n');
        sendWhatsAppText(adminDigits, alertText).catch(() => {});
      }

      return res.json({ ok: true, order: newOrder });
    } catch (err) {
      console.error('[hiraApi] verify-otp error:', err?.message || err);
      return res.status(500).json({ error: 'Could not verify OTP right now.' });
    }
  });

  // ── Hidden /admin Authentication & Live Order Management ──────────────────
  router.get('/admin/status', (req, res) => {
    const authStatus = store.getAdminAuthStatus();
    const { token } = extractAdminToken(req);
    const authenticated = Boolean(token && store.verifyAdminToken(token));
    return res.json({
      ok: true,
      ...authStatus,
      authenticated,
      railwayConfigured: Boolean(store.getRailwayBotUrl()),
      botConnected: isBotConnected(),
      storage: store.getStorageStatus(),
    });
  });

  // First-run setup (strictly locked when env vars are configured or already claimed)
  router.post('/admin/setup', (req, res) => {
    const { username, password } = req.body || {};
    const claimResult = store.claimInitialAdminCredentials(username, password);
    if (claimResult.error) {
      return res.status(claimResult.statusCode || 409).json({ error: claimResult.error });
    }
    const token = store.computeExpectedSessionToken();
    setAdminSessionCookie(req, res, token);
    return res.json({ ok: true, token, mode: 'claimed' });
  });

  // Admin Login (timing-safe verification)
  router.post('/admin/login', (req, res) => {
    const { username, password } = req.body || {};
    const status = store.getAdminAuthStatus();
    if (status.needsSetup) {
      return res.status(428).json({
        error: 'Admin account is not set up yet. Complete first-run setup or configure ADMIN_USERNAME and ADMIN_PASSWORD.',
        needsSetup: true,
      });
    }
    if (!store.verifyAdminCredentials(username, password)) {
      return res.status(401).json({ error: 'Invalid admin username or password.' });
    }
    const token = store.computeExpectedSessionToken();
    setAdminSessionCookie(req, res, token);
    return res.json({ ok: true, token });
  });

  router.post('/admin/logout', (req, res) => {
    clearAdminSessionCookie(req, res);
    return res.json({ ok: true });
  });

  router.get('/admin/orders', requireAdminAuth, async (req, res) => {
    if (store.getRailwayBotUrl()) {
      const proxied = await proxyToRailway(req, res, '/api/admin/orders', {
        method: 'GET',
        authToken: req.husAdminToken,
      });
      if (proxied) return;
    }
    try {
      const { orders, clients, storage } = await store.loadOrdersAndClientsAsync();
      return res.json({ ok: true, orders, clients, storage });
    } catch (err) {
      return res.status(502).json({
        error: err?.message || 'Failed to load orders and clients from storage.',
        storage: store.getStorageStatus(),
      });
    }
  });

  router.post('/admin/sync', requireAdminAuth, async (_req, res) => {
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

  router.get('/admin/clients', requireAdminAuth, async (_req, res) => {
    try {
      const { clients, storage } = await store.loadOrdersAndClientsAsync();
      return res.json({ ok: true, clients, storage });
    } catch (err) {
      return res.status(502).json({
        error: err?.message || 'Failed to load clients from storage.',
        storage: store.getStorageStatus(),
      });
    }
  });

  router.post('/admin/clients', requireAdminAuth, async (req, res) => {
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
        error: err?.message || 'Failed to save client to storage.',
        storage: store.getStorageStatus(),
      });
    }
  });

  router.delete('/admin/clients/:whatsapp', requireAdminAuth, async (req, res) => {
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
        error: err?.message || 'Failed to delete client from storage.',
        storage: store.getStorageStatus(),
      });
    }
  });

  router.patch('/admin/orders/:id', requireAdminAuth, async (req, res) => {
    const orderId = String(req.params.id || '').trim();
    const newStatus = String(req.body?.status || '').trim();
    const notifyWhatsApp = Boolean(req.body?.notifyWhatsApp);

    if (store.getRailwayBotUrl()) {
      const proxied = await proxyToRailway(req, res, `/api/admin/orders/${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        body: { status: newStatus, notifyWhatsApp },
        authToken: req.husAdminToken,
      });
      if (proxied) return;
    }

    try {
      const updated = await store.updateOrderStatusAsync(orderId, newStatus);
      if (updated.error) {
        return res.status(updated.statusCode || 400).json({ error: updated.error });
      }

      let whatsappNotified = false;
      if (notifyWhatsApp && isBotConnected()) {
        try {
          await sendWhatsAppText(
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
        error: err?.message || 'Failed to update order status in storage.',
        storage: store.getStorageStatus(),
      });
    }
  });

  router.delete('/admin/orders/:id', requireAdminAuth, async (req, res) => {
    const orderId = String(req.params.id || '').trim();

    if (store.getRailwayBotUrl()) {
      const proxied = await proxyToRailway(req, res, `/api/admin/orders/${encodeURIComponent(orderId)}`, {
        method: 'DELETE',
        authToken: req.husAdminToken,
      });
      if (proxied) return;
    }

    try {
      const result = await store.deleteOrderByIdAsync(orderId);
      if (!result.deleted) {
        return res.status(404).json({ error: 'Order not found.' });
      }
      return res.json({ ok: true, clients: result.clients, storage: result.storage });
    } catch (err) {
      return res.status(502).json({
        error: err?.message || 'Failed to delete order from storage.',
        storage: store.getStorageStatus(),
      });
    }
  });

  return router;
}

module.exports = { createHiraApiRouter };
