'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./storagePaths');
const { SERVICES_CATALOG, STUDIO_BRAND, findServiceById } = require('../shared/catalog.cjs');
const githubStore = require('./githubDataStore');

const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');
const CLIENTS_FILE = path.join(DATA_DIR, 'clients.json');
const ADMIN_AUTH_FILE = path.join(DATA_DIR, 'admin_auth.json');
const VALID_STATUSES = ['Pending', 'In Progress', 'Completed', 'Cancelled'];
const MAX_SAMPLE_IMAGE_CHARS = 4_500_000; // ~3 MB binary encoded in base64 data URI

// Process-scoped fallback signing secret when ADMIN_SESSION_SECRET env var is unset
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

const SEED_ORDERS = [
  {
    id: 'HUS-1001',
    createdAt: '2026-12-21T09:30:00.000Z',
    source: 'website',
    otpVerified: true,
    status: 'Completed',
    productId: 'premium-logo',
    productName: 'Premium Logo',
    price: 1000,
    priceLabel: '₨ 1,000',
    designStyle: 'Luxury Royal Gold',
    brandName: 'Zainab Couture',
    brandTitle: 'Bespoke Bridal & Pret',
    projectDetails: 'Minimal interlocking ZC monogram in metallic gold on matte black.',
    sampleImage: null,
    sampleFileName: null,
    customerName: 'Zainab Tariq',
    whatsapp: '923004112233',
    email: 'zainab.tariq@gmail.com',
  },
  {
    id: 'HUS-1002',
    createdAt: '2026-12-21T14:45:00.000Z',
    source: 'whatsapp',
    otpVerified: true,
    status: 'In Progress',
    productId: 'couple-logos',
    productName: 'Couple Logos',
    price: null,
    priceLabel: 'Custom Quote',
    designStyle: 'Floral Gold Monogram',
    brandName: 'Ayesha & Hamza',
    brandTitle: 'Nikah Mubarak · 2026',
    projectDetails: 'Soft floral wreath with Urdu/English initials for wedding card wax seal.',
    sampleImage: null,
    sampleFileName: null,
    customerName: 'Hamza Siddiqui',
    whatsapp: '923215556677',
    email: 'hamza.siddiqui@gmail.com',
  },
  {
    id: 'HUS-1003',
    createdAt: '2026-12-22T08:15:00.000Z',
    source: 'website',
    otpVerified: true,
    status: 'Pending',
    productId: 'basic-logo',
    productName: 'Basic Logo',
    price: 500,
    priceLabel: '₨ 500',
    designStyle: 'Minimalist & Clean',
    brandName: 'Al-Noor Roasters',
    brandTitle: 'Specialty Coffee',
    projectDetails: 'Clean vector badge suitable for kraft coffee bags and Instagram avatar.',
    sampleImage: null,
    sampleFileName: null,
    customerName: 'Bilal Ahmed',
    whatsapp: '923338889900',
    email: 'bilal.alnoor@gmail.com',
  },
  {
    id: 'HUS-1004',
    createdAt: '2026-12-22T15:20:00.000Z',
    source: 'whatsapp',
    otpVerified: true,
    status: 'Pending',
    productId: 'business-websites',
    productName: 'Business Websites',
    price: null,
    priceLabel: 'Custom Quote',
    designStyle: 'E-Commerce Online Store',
    brandName: 'Mehak Jewellers',
    brandTitle: 'Fine Gold & Polki Collection',
    projectDetails: 'Mobile-first catalog website with direct WhatsApp order checkout.',
    sampleImage: null,
    sampleFileName: null,
    customerName: 'Sana Farooq',
    whatsapp: '923451234567',
    email: 'sana.mehak@gmail.com',
  },
];

function ensureOrdersFile() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(ORDERS_FILE)) {
      fs.writeFileSync(ORDERS_FILE, JSON.stringify(SEED_ORDERS, null, 2), 'utf8');
    }
  } catch (err) {
    console.error('[hiraOrderStore] Failed to initialize orders.json:', err.message);
  }
}

ensureOrdersFile();

function readOrders() {
  ensureOrdersFile();
  try {
    const raw = fs.readFileSync(ORDERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function ensureClientsFile() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(CLIENTS_FILE)) {
      const seededOrders = readOrders();
      const seededClients = githubStore.deriveClientsFromOrders(seededOrders, []);
      fs.writeFileSync(CLIENTS_FILE, JSON.stringify(seededClients, null, 2), 'utf8');
    }
  } catch (err) {
    console.error('[hiraOrderStore] Failed to initialize clients.json:', err.message);
  }
}

function readClientsLocal() {
  ensureClientsFile();
  try {
    const raw = fs.readFileSync(CLIENTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeClientsLocal(clients) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const safeClients = Array.isArray(clients) ? clients : [];
    fs.writeFileSync(CLIENTS_FILE, JSON.stringify(safeClients, null, 2), 'utf8');
  } catch (err) {
    console.error('[hiraOrderStore] Failed to write clients.json:', err.message);
  }
}

function writeOrders(orders) {
  ensureOrdersFile();
  const safeOrders = Array.isArray(orders) ? orders : [];
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(safeOrders, null, 2), 'utf8');
  const existingClients = readClientsLocal();
  const nextClients = githubStore.deriveClientsFromOrders(safeOrders, existingClients);
  writeClientsLocal(nextClients);
}

async function loadOrdersAndClientsAsync({ force = false } = {}) {
  if (!githubStore.isGitHubConfigured()) {
    const orders = readOrders();
    const clients = githubStore.deriveClientsFromOrders(orders, readClientsLocal());
    return { orders, clients, storage: githubStore.getStorageStatus() };
  }

  const [ordersRes, clientsRes] = await Promise.all([
    githubStore.readGitHubJson(githubStore.ORDERS_REPO_PATH, { fallback: [], force }),
    githubStore.readGitHubJson(githubStore.CLIENTS_REPO_PATH, { fallback: [], force }),
  ]);

  const orders = Array.isArray(ordersRes.data) ? ordersRes.data : [];
  const existingClients = Array.isArray(clientsRes.data) ? clientsRes.data : [];
  const clients = githubStore.deriveClientsFromOrders(orders, existingClients);

  // Mirror locally for resilient reads
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2), 'utf8');
    fs.writeFileSync(CLIENTS_FILE, JSON.stringify(clients, null, 2), 'utf8');
  } catch {}

  return { orders, clients, storage: githubStore.getStorageStatus() };
}

async function persistOrdersAndClientsAsync(orders, existingClients, commitMessage) {
  const safeOrders = Array.isArray(orders) ? orders : [];
  const nextClients = githubStore.deriveClientsFromOrders(safeOrders, existingClients);

  // Write local mirror immediately
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(ORDERS_FILE, JSON.stringify(safeOrders, null, 2), 'utf8');
    fs.writeFileSync(CLIENTS_FILE, JSON.stringify(nextClients, null, 2), 'utf8');
  } catch {}

  if (githubStore.isGitHubConfigured()) {
    await githubStore.writeGitHubJson(githubStore.ORDERS_REPO_PATH, safeOrders, commitMessage);
    await githubStore.writeGitHubJson(
      githubStore.CLIENTS_REPO_PATH,
      nextClients,
      `Sync clients (${nextClients.length} total)`
    );
  }

  return { orders: safeOrders, clients: nextClients, storage: githubStore.getStorageStatus() };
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
  const savedClient = merged.find((c) => c.whatsapp === wa) || null;
  return { client: savedClient, clients: merged, storage: githubStore.getStorageStatus() };
}

async function deleteClientByWhatsappAsync(rawPhone) {
  const wa = normalizeWa(rawPhone);
  if (!wa) return { error: 'Invalid WhatsApp number.', statusCode: 400 };

  const { orders, clients } = await loadOrdersAndClientsAsync({ force: githubStore.isGitHubConfigured() });
  const hasOrders = orders.some((o) => normalizeWa(o.whatsapp) === wa);
  if (hasOrders) {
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

function createOrderId(existing = []) {
  const maxNum = existing.reduce((max, o) => {
    const n = parseInt(String(o?.id || '').replace(/^HUS-/i, ''), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 1000);
  return `HUS-${maxNum + 1}`;
}

function normalizeWa(phone) {
  let digits = String(phone || '').replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length >= 10) {
    digits = '92' + digits.slice(1);
  }
  return digits;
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

function sanitizeText(value, maxLen = 400) {
  return String(value ?? '').replace(/\0/g, '').trim().slice(0, maxLen);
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

  const rawTitle = sanitizeText(body.logoTitle || body.brandTitle, 120);
  const rawTagline = sanitizeText(body.tagline, 120);
  const combinedTitle =
    rawTitle && rawTagline && !rawTitle.includes(rawTagline)
      ? `${rawTitle} — ${rawTagline}`
      : rawTitle || rawTagline;

  return {
    phone,
    payload: {
      productId: product.id,
      productName: product.name,
      price: product.price,
      priceLabel: product.priceLabel,
      designStyle: sanitizeText(body.designStyle, 120),
      brandName,
      brandTitle: sanitizeText(combinedTitle, 160),
      projectDetails: sanitizeText(body.projectDetails, 1200),
      sampleImage: sanitizeSampleImage(body.sampleImage),
      sampleFileName: sanitizeText(body.sampleFileName, 120) || null,
      customerName,
      whatsapp: phone,
      email,
    },
  };
}

function saveDirectWhatsAppOrder(data) {
  const orders = readOrders();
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
  writeOrders([newOrder, ...orders]);
  return newOrder;
}

function updateOrderStatus(orderId, newStatus) {
  if (!VALID_STATUSES.includes(newStatus)) {
    return { error: 'Invalid status value.', statusCode: 400 };
  }
  const orders = readOrders();
  const idx = orders.findIndex((o) => o.id === orderId);
  if (idx === -1) {
    return { error: 'Order not found.', statusCode: 404 };
  }
  orders[idx] = { ...orders[idx], status: newStatus };
  writeOrders(orders);
  return { order: orders[idx] };
}

function deleteOrderById(orderId) {
  const orders = readOrders();
  const filtered = orders.filter((o) => o.id !== orderId);
  if (filtered.length === orders.length) {
    return false;
  }
  writeOrders(filtered);
  return true;
}

// ── Pending OTP Store ───────────────────────────────────────────────────────
const pendingOtps = new Map();

function hashOtp(otp) {
  return crypto.createHash('sha256').update(String(otp)).digest('hex');
}

function createPendingOtp(phone, payload) {
  const existing = pendingOtps.get(phone);
  if (existing && Date.now() - existing.lastSentAt < 60_000) {
    return {
      error: 'Please wait 60 seconds before requesting a new OTP.',
      statusCode: 429,
      retryAfterSec: Math.ceil((60_000 - (Date.now() - existing.lastSentAt)) / 1000),
    };
  }
  const otp = String(crypto.randomInt(100000, 999999));
  pendingOtps.set(phone, {
    otpHash: hashOtp(otp),
    expiresAt: Date.now() + 5 * 60_000,
    lastSentAt: Date.now(),
    attempts: 0,
    payload,
  });
  return { otp };
}

function clearPendingOtp(phone) {
  pendingOtps.delete(phone);
}

function verifyPendingOtp(rawPhone, rawOtp) {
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
  pendingOtps.delete(phone);
  const orders = readOrders();
  const newOrder = {
    ...record.payload,
    id: createOrderId(orders),
    createdAt: new Date().toISOString(),
    source: 'website',
    otpVerified: true,
    status: 'Pending',
  };
  writeOrders([newOrder, ...orders]);
  return { order: newOrder };
}

// ── Admin Authentication (Env-first + One-Time First-Run Setup Fallback) ────
function getSessionSecret() {
  return String(process.env.ADMIN_SESSION_SECRET || '').trim() || EPHEMERAL_SESSION_SECRET;
}

function getEnvAdminCredentials() {
  const username = String(process.env.ADMIN_USERNAME || '').trim();
  const password = String(process.env.ADMIN_PASSWORD || '');
  if (username && password) {
    return { username, password };
  }
  return null;
}

function readClaimedAdminAuth() {
  try {
    if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf8'));
    if (raw && raw.username && raw.salt && raw.hash) {
      return raw;
    }
  } catch {}
  return null;
}

function hashPasswordScrypt(password, saltHex) {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash: derived };
}

function safeEqualStrings(a, b) {
  const strA = String(a || '');
  const strB = String(b || '');
  const bufA = Buffer.from(strA, 'utf8');
  const bufB = Buffer.from(strB, 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getAdminAuthStatus() {
  const envCreds = getEnvAdminCredentials();
  if (envCreds) {
    return { configured: true, mode: 'env', needsSetup: false };
  }
  const claimed = readClaimedAdminAuth();
  if (claimed) {
    return { configured: true, mode: 'claimed', needsSetup: false };
  }
  return { configured: false, mode: 'unconfigured', needsSetup: true };
}

function claimInitialAdminCredentials(username, password) {
  if (getEnvAdminCredentials()) {
    return { error: 'Admin credentials are already configured via environment variables.', statusCode: 409 };
  }
  if (readClaimedAdminAuth()) {
    return { error: 'Admin account has already been set up.', statusCode: 409 };
  }
  const cleanUser = sanitizeText(username, 64);
  const cleanPass = String(password || '');
  if (cleanUser.length < 3) {
    return { error: 'Username must be at least 3 characters long.', statusCode: 400 };
  }
  if (cleanPass.length < 6) {
    return { error: 'Password must be at least 6 characters long.', statusCode: 400 };
  }
  const { salt, hash } = hashPasswordScrypt(cleanPass);
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(
    ADMIN_AUTH_FILE,
    JSON.stringify({ username: cleanUser, salt, hash, createdAt: new Date().toISOString() }, null, 2),
    'utf8'
  );
  return { ok: true, username: cleanUser };
}

function computeExpectedSessionToken() {
  const envCreds = getEnvAdminCredentials();
  const secret = getSessionSecret();
  if (envCreds) {
    return crypto
      .createHmac('sha256', secret)
      .update(`env:${envCreds.username}:${envCreds.password}`)
      .digest('hex');
  }
  const claimed = readClaimedAdminAuth();
  if (claimed) {
    return crypto
      .createHmac('sha256', secret)
      .update(`claimed:${claimed.username}:${claimed.hash}`)
      .digest('hex');
  }
  return null;
}

function verifyAdminCredentials(username, password) {
  const envCreds = getEnvAdminCredentials();
  if (envCreds) {
    const userOk = safeEqualStrings(username, envCreds.username);
    const passOk = safeEqualStrings(password, envCreds.password);
    return userOk && passOk;
  }
  const claimed = readClaimedAdminAuth();
  if (!claimed) return false;
  const userOk = safeEqualStrings(username, claimed.username);
  const { hash } = hashPasswordScrypt(password, claimed.salt);
  const passOk = safeEqualStrings(hash, claimed.hash);
  return userOk && passOk;
}

function verifyAdminToken(token) {
  const expected = computeExpectedSessionToken();
  if (!expected || !token) return false;
  return safeEqualStrings(String(token).trim(), expected);
}

function getAdminWhatsappDigits() {
  return normalizeWa(process.env.ADMIN_WHATSAPP_NUMBER || STUDIO_BRAND.whatsappDigits) || STUDIO_BRAND.whatsappDigits;
}

function getRailwayBotUrl() {
  return String(process.env.RAILWAY_BOT_URL || '').trim().replace(/\/+$/, '');
}

module.exports = {
  ORDERS_FILE,
  CLIENTS_FILE,
  VALID_STATUSES,
  readOrders,
  writeOrders,
  readClientsLocal,
  writeClientsLocal,
  loadOrdersAndClientsAsync,
  saveDirectWhatsAppOrderAsync,
  verifyPendingOtpAsync,
  updateOrderStatusAsync,
  deleteOrderByIdAsync,
  upsertClientAsync,
  deleteClientByWhatsappAsync,
  getStorageStatus: githubStore.getStorageStatus,
  isGitHubConfigured: githubStore.isGitHubConfigured,
  clearGitHubCache: githubStore.clearGitHubCache,
  createOrderId,
  normalizeWa,
  sanitizeSampleImage,
  buildValidatedOrderPayload,
  saveDirectWhatsAppOrder,
  updateOrderStatus,
  deleteOrderById,
  createPendingOtp,
  clearPendingOtp,
  verifyPendingOtp,
  getAdminAuthStatus,
  claimInitialAdminCredentials,
  computeExpectedSessionToken,
  verifyAdminCredentials,
  verifyAdminToken,
  getAdminWhatsappDigits,
  getRailwayBotUrl,
};
