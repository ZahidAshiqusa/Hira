'use strict';

const fs = require('fs');
const path = require('path');
const { STUDIO_BRAND } = require('../shared/catalog.cjs');

// Local fallback directory used only when GitHub env vars (GITHUB_TOKEN, GITHUB_REPO) are unset
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const SESSIONS_DIR = path.join(DATA_DIR, 'sessions');
const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');
const CLIENTS_FILE = path.join(DATA_DIR, 'clients.json');

fs.mkdirSync(SESSIONS_DIR, { recursive: true });

function getBotBrand() {
  const name = String(process.env.BOT_NAME || STUDIO_BRAND.name).trim() || STUDIO_BRAND.name;
  const owner = String(process.env.BOT_OWNER || STUDIO_BRAND.name).trim() || STUDIO_BRAND.name;
  return { name, owner, caption: owner };
}

function getAllowedOrigins() {
  return String(process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

module.exports = {
  DATA_DIR,
  SESSIONS_DIR,
  ORDERS_FILE,
  CLIENTS_FILE,
  getBotBrand,
  getAllowedOrigins,
};
