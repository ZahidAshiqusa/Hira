'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DATA_DIR, ORDERS_FILE, CLIENTS_FILE } = require('./config');
const { SERVICES_CATALOG, STUDIO_BRAND, ORDER_STATUS_OPTIONS, findServiceById } = require('../shared/catalog.cjs');
const githubStore = require('./githubDataStore');

const VALID_STATUSES = [...ORDER_STATUS_OPTIONS];
const MAX_SAMPLE_IMAGE_CHARS = 4_500_000;
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function normalizeWa(phone) {
  let digits = String(phone || '').replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length >= 10) {
    digits = '92' + digits.slice(1);
  }
  return digits;
}

function sanitizeText(value, maxLen = 400) {
  return String(value ?? '').replace(/\0/g, '').trim().slice(0, maxLen);
}

function sanitizeSampleImage(rawImage) {
  if (typeof rawImage !== 'string') return null;
  const trimmed = rawImage.trim();
  if (!trimmed || trimmed.length > MAX_SAMPLE_IMAGE_CHARS) return null;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function ensureLocalFiles() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(ORDERS_FILE)) {
    fs.writeFileSync(ORDERS_FILE, '[]', 'utf8');
  }
  if (!fs.existsSync(CLIENTS_FILE)) {
    fs.writeFileSync(CLIENTS_FILE, '[]', 'utf8');
  }
}

function readOrdersLocal() {
  ensureLocalFiles();
  try {
    const parsed = JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeOrdersLocal(orders) {
  ensureLocalFiles();
  const safe = Array.isArray(orders) ? orders : [];
  const tmp = `${ORDERS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(safe, null, 2), 'utf8');
  fs.renameSync(tmp, ORDERS_FILE);
}

function readClientsLocal() {
  ensureLocalFiles();
  try {
    const parsed = JSON.parse(fs.readFileSync(CLIENTS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeClientsLocal(clients) {
  ensureLocalFiles();
  const safe = Array.isArray(clients) ? clients : [];
  const tmp = `${CLIENTS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(safe, null, 2), 'utf8');
  fs.renameSync(tmp, CLIENTS_FILE);
}

function createOrderId(existing = []) {
  const maxNum = existing.reduce((max, o) => {
    const n = parseInt(String(o?.id || '').replace(/^HUS-/i, ''), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 1000);
  return `HUS-${maxNum + 1}`;
}

async function loadOrdersAndClientsAsync({ force = false } = {}) {
  if (githubStore.isGitHubConfigured()) {
    const [ordersRes, clientsRes] = await Promise.all([
      githubStore.readGitHubJson(githubStore.ORDERS_REPO_PATH, { fallback: [], force }),
      githubStore.readGitHubJson(githubStore.CLIENTS_REPO_PATH, { fallback: [], force }),
    ]);
    const orders = Array.isArray(ordersRes.data) ? ordersRes.data : [];
    const existingClients = Array.isArray(clientsRes.data) ? clientsRes.data : [];
    const clients = githubStore.deriveClientsFromOrders(orders, existingClients);
    writeOrdersLocal(orders);
    writeClientsLocal(clients);
    return { orders, clients, storage: githubStore.getStorageStatus() };
  }

  const orders = readOrdersLocal();
  const existingClients = readClientsLocal();
  const clients = githubStore.deriveClientsFromOrders(orders, existingClients);
  writeClientsLocal(clients);
  return { orders, clients, storage: githubStore.getStorageStatus() };
}

async function persistOrdersAndClientsAsync(orders, existingClients, commitMessage) {
  const safeOrders = Array.isArray(orders) ? orders : [];
  const clients = githubStore.deriveClientsFromOrders(safeOrders, existingClients);
  writeOrdersLocal(safeOrders);
  writeClientsLocal(clients);

  if (githubStore.isGitHubConfigured()) {
    await githubStore.writeGitHubJson(githubStore.ORDERS_REPO_PATH, safeOrders, commitMessage);
    await githubStore.writeGitHubJson(githubStore.CLIENTS_REPO_PATH, clients, `Sync clients (${clients.length})`);
  }
  return { orders: safeOrders, clients, storage: githubStore.getStorageStatus() };
}

function buildValidatedOrderPayload(body = {}) {
  const product = findServiceById(body.productId);
  const phone = normalizeWa(body.whatsapp);
  const brandName = sanitizeText(body.brandName, 140);
  const customerName = sanitizeText(body.customerName, 140);
  const email = sanitizeText(body.email, 160);

  if (phone.length < 10 || phone.length > 15) {
    return { error: 'Please enter a valid WhatsApp number (e.g. 03044541401).' };
  }
  if (!product) {
    return { error: 'Please select a valid service package.' };
  }
  if (!brandName) {
    return { error: 'Brand, logo, or website name is required.' };
  }
  if (!customerName) {
    return { error: 'Customer full name is required.' };
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'Please enter a valid Gmail or email address.' };
  }

  const rawTitle = sanitizeText(body.brandTitle, 160);
  const rawLogoTitle = sanitizeText(body.logoTitle, 120);
  const rawTagline = sanitizeText(body.tagline, 120);
  const combinedTitle =
    rawTitle ||
    [rawLogoTitle, rawTagline].filter(Boolean).join(' — ').slice(0, 160);

  return {
    phone,
    payload: {
      productId: product.id,
      productName: product.name,
      price: product.price,
      priceLabel: product.priceLabel,
      designStyle: sanitizeText(body.designStyle, 120),
      brandName,
      brandTitle: combinedTitle,
      projectDetails: sanitizeText(body.projectDetails, 1200),
      sampleImage: sanitizeSampleImage(body.sampleImage),
      sampleFileName: sanitizeText(body.sampleFileName, 120) || null,
      customerName,
      whatsapp: phone,
      email,
    },
  };
}

async function saveDirectWhatsAppOrderAsync(data) {
  const { orders, clients } = await loadOrdersAndClientsAsync({ force: githubStore.isGitHubConfigured() });
  const product = findServiceById(data.productId) || SERVICES_CATALOG[0];
  const newOrder = {
    id: createOrderId(orders),
    createdAt: new Date().toISOString(),
    source: 'whatsapp',
    otpVerified: true,
    status: 'Pending',
    productId: product.id,
    productName: data.productName || product.name,
    price: data.price !== undefined ? data.price : product.price,
    priceLabel: data.priceLabel || product.priceLabel,
    designStyle: sanitizeText(data.designStyle, 120),
    brandName: sanitizeText(data.brandName, 140),
    brandTitle: sanitizeText(data.brandTitle, 160),
    projectDetails: sanitizeText(data.projectDetails, 1200),
    sampleImage: sanitizeSampleImage(data.sampleImage),
    sampleFileName: sanitizeText(data.sampleFileName, 120) || null,
    customerName: sanitizeText(data.customerName, 140),
    whatsapp: normalizeWa(data.whatsapp),
    email: sanitizeText(data.email, 160),
  };
  await persistOrdersAndClientsAsync(
    [newOrder, ...orders],
    clients,
    `Add WhatsApp order ${newOrder.id} (${newOrder.productName})`
  );
  return newOrder;
}

// ── Pending OTP Store ───────────────────────────────────────────────────────
const pendingOtps = new Map();

function hashOtp(otp) {
  return crypto.createHash('sha256').update(String(otp)).digest('hex');
}

function createPendingOtp(phone, payload) {
  const cleanPhone = normalizeWa(phone);
  const existing = pendingOtps.get(cleanPhone);
  if (existing && Date.now() - existing.lastSentAt < 60_000) {
    return {
      error: 'Please wait 60 seconds before requesting a new OTP.',
      statusCode: 429,
      retryAfterSec: Math.ceil((60_000 - (Date.now() - existing.lastSentAt)) / 1000),
    };
  }
  const otp = String(crypto.randomInt(100000, 999999));
  pendingOtps.set(cleanPhone, {
    otpHash: hashOtp(otp),
    expiresAt: Date.now() + 5 * 60_000,
    lastSentAt: Date.now(),
    attempts: 0,
    payload,
  });
  return { otp };
}

function clearPendingOtp(phone) {
  pendingOtps.delete(normalizeWa(phone));
}

async function verifyPendingOtpAsync(rawPhone, rawOtp) {
  const phone = normalizeWa(rawPhone);
  const otp = String(rawOtp || '').replace(/\D/g, '');
  const record = pendingOtps.get(phone);
  if (!record) {
    return { error: 'No pending OTP found for this WhatsApp number.', statusCode: 400 };
  }
  if (Date.now() > record.expiresAt) {
    pendingOtps.delete(phone);
    return { error: 'OTP expired. Please request a new code.', statusCode: 400 };
  }
  if (record.attempts >= 5) {
    pendingOtps.delete(phone);
    return { error: 'Too many invalid attempts. Please request a new OTP.', statusCode: 429 };
  }
  record.attempts += 1;
  const submittedHash = hashOtp(otp);
  const a = Buffer.from(submittedHash);
  const b = Buffer.from(record.otpHash);
  if (otp.length !== 6 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { error: 'Incorrect 6-digit OTP code. Please try again.', statusCode: 400 };
  }

  const { orders, clients } = await loadOrdersAndClientsAsync({ force: githubStore.isGitHubConfigured() });
  const newOrder = {
    ...record.payload,
    id: createOrderId(orders),
    createdAt: new Date().toISOString(),
    source: 'website',
    otpVerified: true,
    status: 'Pending',
  };
  await persistOrdersAndClientsAsync(
    [newOrder, ...orders],
    clients,
    `Add website order ${newOrder.id} (${newOrder.productName})`
  );
  pendingOtps.delete(phone);
  return { order: newOrder };
}

async function updateOrderStatusAsync(orderId, newStatus) {
  if (!VALID_STATUSES.includes(newStatus)) {
    return { error: 'Invalid status value.', statusCode: 400 };
  }
  const { orders, clients } = await loadOrdersAndClientsAsync({ force: githubStore.isGitHubConfigured() });
  const idx = orders.findIndex((o) => o.id === orderId);
  if (idx === -1) {
    return { error: 'Order not found.', statusCode: 404 };
  }
  orders[idx] = { ...orders[idx], status: newStatus };
  const saved = await persistOrdersAndClientsAsync(
    orders,
    clients,
    `Update order ${orderId} status to ${newStatus}`
  );
  return { order: orders[idx], clients: saved.clients, storage: saved.storage };
}

async function deleteOrderByIdAsync(orderId) {
  const { orders, clients } = await loadOrdersAndClientsAsync({ force: githubStore.isGitHubConfigured() });
  const filtered = orders.filter((o) => o.id !== orderId);
  if (filtered.length === orders.length) {
    return { deleted: false };
  }
  const saved = await persistOrdersAndClientsAsync(
    filtered,
    clients,
    `Delete order ${orderId}`
  );
  return { deleted: true, clients: saved.clients, storage: saved.storage };
}

async function upsertClientAsync(body = {}) {
  const wa = normalizeWa(body.whatsapp);
  const name = sanitizeText(body.name, 140);
  const email = sanitizeText(body.email, 160);
  const brand = sanitizeText(body.brand, 140);
  const notes = sanitizeText(body.notes, 600);

  if (wa.length < 10 || wa.length > 15) {
    return { error: 'Enter a valid WhatsApp number (e.g. 03044541401).', statusCode: 400 };
  }
  if (!name) {
    return { error: 'Client name is required.', statusCode: 400 };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'Please enter a valid email address.', statusCode: 400 };
  }

  const { orders, clients } = await loadOrdersAndClientsAsync({ force: githubStore.isGitHubConfigured() });
  const idx = clients.findIndex((c) => normalizeWa(c.whatsapp) === wa);
  const nextClients = [...clients];
  if (idx >= 0) {
    const prev = nextClients[idx];
    const nextBrands = brand && !prev.brands.includes(brand) ? [...prev.brands, brand] : prev.brands;
    nextClients[idx] = {
      ...prev,
      name,
      email: email || prev.email,
      brands: nextBrands,
      notes,
      manual: prev.totalOrders > 0 ? prev.manual : true,
    };
  } else {
    nextClients.unshift({
      whatsapp: wa,
      name,
      email,
      brands: brand ? [brand] : [],
      notes,
      totalOrders: 0,
      totalSpent: 0,
      sources: [],
      firstOrderAt: new Date().toISOString(),
      lastOrderAt: null,
      lastOrderId: null,
      lastService: '',
      lastStatus: '',
      manual: true,
    });
  }

  const merged = githubStore.deriveClientsFromOrders(orders, nextClients);
  writeClientsLocal(merged);
  if (githubStore.isGitHubConfigured()) {
    await githubStore.writeGitHubJson(
      githubStore.CLIENTS_REPO_PATH,
      merged,
      `Save client ${name} (+${wa})`
    );
  }
  return {
    client: merged.find((c) => c.whatsapp === wa) || null,
    clients: merged,
    storage: githubStore.getStorageStatus(),
  };
}

async function deleteClientByWhatsappAsync(rawPhone) {
  const wa = normalizeWa(rawPhone);
  if (!wa) return { error: 'Invalid WhatsApp number.', statusCode: 400 };

  const { orders, clients } = await loadOrdersAndClientsAsync({ force: githubStore.isGitHubConfigured() });
  if (orders.some((o) => normalizeWa(o.whatsapp) === wa)) {
    return {
      error: 'Cannot remove a client who has existing orders. Delete their orders first.',
      statusCode: 409,
    };
  }
  const filtered = clients.filter((c) => normalizeWa(c.whatsapp) !== wa);
  if (filtered.length === clients.length) {
    return { deleted: false, statusCode: 404 };
  }
  writeClientsLocal(filtered);
  if (githubStore.isGitHubConfigured()) {
    await githubStore.writeGitHubJson(
      githubStore.CLIENTS_REPO_PATH,
      filtered,
      `Delete client +${wa}`
    );
  }
  return { deleted: true, clients: filtered, storage: githubStore.getStorageStatus() };
}

// ── Admin Auth (Env-only strict mode matching Website HMAC tokens) ──────────
function getSessionSecret() {
  return String(process.env.ADMIN_SESSION_SECRET || '').trim() || EPHEMERAL_SESSION_SECRET;
}

function getEnvAdminCredentials() {
  const username = String(process.env.ADMIN_USERNAME || '').trim();
  const password = String(process.env.ADMIN_PASSWORD || '');
  if (username && password) return { username, password };
  return null;
}

function safeEqualStrings(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getAdminAuthStatus() {
  const configured = Boolean(getEnvAdminCredentials());
  return {
    configured,
    mode: configured ? 'env' : 'unconfigured',
    needsSetup: false,
  };
}

function computeExpectedSessionToken() {
  const creds = getEnvAdminCredentials();
  if (!creds) return null;
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`env:${creds.username}:${creds.password}`)
    .digest('hex');
}

function verifyAdminCredentials(username, password) {
  const creds = getEnvAdminCredentials();
  if (!creds) return false;
  return safeEqualStrings(username, creds.username) && safeEqualStrings(password, creds.password);
}

function verifyAdminToken(token) {
  const expected = computeExpectedSessionToken();
  if (!expected || !token) return false;
  return safeEqualStrings(String(token).trim(), expected);
}

function verifyApiSecretHeader(secretValue) {
  const configured = String(process.env.WHATSAPP_API_SECRET || '').trim();
  if (!configured || !secretValue) return false;
  return safeEqualStrings(String(secretValue).trim(), configured);
}

function getAdminWhatsappDigits() {
  return normalizeWa(process.env.ADMIN_WHATSAPP_NUMBER || STUDIO_BRAND.whatsappDigits) || STUDIO_BRAND.whatsappDigits;
}

function formatReceiptText(order) {
  const lines = [
    `*${STUDIO_BRAND.name} — Order Receipt*`,
    `Order ID: *${order.id}*`,
    `Status: *${order.status}*`,
    `Service: ${order.productName} (${order.priceLabel})`,
    order.designStyle ? `Style: ${order.designStyle}` : '',
    `Brand / Project: ${order.brandName}`,
    order.brandTitle ? `Title / Tagline: ${order.brandTitle}` : '',
    order.projectDetails ? `Details: ${order.projectDetails}` : '',
    `Customer: ${order.customerName}`,
    `WhatsApp: +${order.whatsapp}`,
    `Email: ${order.email}`,
    `Source: ${order.source === 'whatsapp' ? 'WhatsApp Direct' : 'Website (OTP Verified)'}`,
    `Date: ${new Date(order.createdAt).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}`,
    '',
    STUDIO_BRAND.copyright,
  ].filter(Boolean);
  return lines.join('\n');
}

module.exports = {
  VALID_STATUSES,
  normalizeWa,
  sanitizeText,
  sanitizeSampleImage,
  buildValidatedOrderPayload,
  loadOrdersAndClientsAsync,
  saveDirectWhatsAppOrderAsync,
  createPendingOtp,
  clearPendingOtp,
  verifyPendingOtpAsync,
  updateOrderStatusAsync,
  deleteOrderByIdAsync,
  upsertClientAsync,
  deleteClientByWhatsappAsync,
  getStorageStatus: githubStore.getStorageStatus,
  isGitHubConfigured: githubStore.isGitHubConfigured,
  clearGitHubCache: githubStore.clearGitHubCache,
  getAdminAuthStatus,
  computeExpectedSessionToken,
  verifyAdminCredentials,
  verifyAdminToken,
  verifyApiSecretHeader,
  getAdminWhatsappDigits,
  formatReceiptText,
  readOrdersLocal,
  readClientsLocal,
};
