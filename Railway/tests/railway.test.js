'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

// Use isolated temp directory for tests
const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hus-railway-test-'));
process.env.DATA_DIR = testDataDir;
process.env.ADMIN_USERNAME = 'studioadmin';
process.env.ADMIN_PASSWORD = 'TestPassword#2026';
process.env.ADMIN_SESSION_SECRET = 'test-session-secret-xyz';
process.env.WHATSAPP_API_SECRET = 'test-wa-relay-secret-xyz';

const catalog = require('../shared/catalog.cjs');
const rootCatalog = require('../../shared/catalog.cjs');
const githubStore = require('../lib/githubDataStore');
const orderStore = require('../lib/orderStore');
const orderFlow = require('../lib/orderFlow');
const { SILENT_PLAY_RE } = require('../lib/playCommand');

test.after(() => {
  fs.rmSync(testDataDir, { recursive: true, force: true });
});

test('catalog inside /Railway matches website shared/catalog.cjs exactly', () => {
  assert.equal(catalog.SERVICES_CATALOG.length, 9);
  assert.deepEqual(catalog.SERVICES_CATALOG, rootCatalog.SERVICES_CATALOG);
  assert.deepEqual(catalog.STUDIO_BRAND, rootCatalog.STUDIO_BRAND);
  assert.equal(catalog.formatPkr(1000), '₨ 1,000');
  assert.equal(catalog.formatPkr(null), 'Custom Quote');
});

test('normalizeWa converts Pakistani formats cleanly', () => {
  assert.equal(orderStore.normalizeWa('03044541401'), '923044541401');
  assert.equal(orderStore.normalizeWa('+92 300 1234567'), '923001234567');
  assert.equal(orderStore.normalizeWa('00923211112222'), '923211112222');
});

test('selector menu contains all 9 website services across 3 categories and hides .play', () => {
  const sections = orderFlow.buildCatalogSections();
  assert.equal(sections.length, 3);
  assert.deepEqual(sections.map((s) => s.title), ['Logo Packages', 'Design Services', 'Web & Typing']);
  const rows = sections.flatMap((s) => s.rows);
  assert.equal(rows.length, 9);
  for (const svc of catalog.SERVICES_CATALOG) {
    assert.ok(rows.some((r) => r.id === `hus_order:${svc.id}`), `Missing row for ${svc.id}`);
  }
  const serialized = JSON.stringify(sections).toLowerCase();
  assert.ok(!serialized.includes('.play') && !serialized.includes('playaudio'), 'Hidden .play must not appear in menu');
  assert.ok(SILENT_PLAY_RE.test('.play faded'));
  assert.ok(SILENT_PLAY_RE.test('.song test'));
  assert.ok(!SILENT_PLAY_RE.test('.menu'));
});

test('direct WhatsApp 7-step NO-OTP order flow saves order, derives client, confirms customer, alerts admin', async () => {
  const sent = [];
  const mockSock = {
    sendMessage: async (jid, content) => {
      sent.push({ jid, content });
      return { key: { id: 'mock-' + sent.length } };
    },
  };
  const chatId = '923005554444@s.whatsapp.net';
  const makeMsg = (text) => ({
    key: { remoteJid: chatId, fromMe: false, id: 'm-' + Math.random() },
    message: { conversation: text },
  });

  // Greeting sends selector menu
  assert.equal(await orderFlow.handleOrderMessage(mockSock, makeMsg('Salam')), true);
  assert.equal(sent.length, 1);
  assert.ok(sent[0].content.interactive?.nativeFlow?.buttons?.[0]?.type === 'single_select');

  // Selecting Premium Logo starts Step 1
  assert.equal(await orderFlow.handleOrderMessage(mockSock, makeMsg('hus_order:premium-logo')), true);
  assert.equal(await orderFlow.handleOrderMessage(mockSock, makeMsg('hus_style:0')), true); // Style
  assert.equal(await orderFlow.handleOrderMessage(mockSock, makeMsg('Ayesha Luxe')), true); // Brand
  assert.equal(await orderFlow.handleOrderMessage(mockSock, makeMsg('Royal Touch')), true); // Tagline
  assert.equal(await orderFlow.handleOrderMessage(mockSock, makeMsg('Black & Gold theme')), true); // Details
  assert.equal(await orderFlow.handleOrderMessage(mockSock, makeMsg('skip')), true); // Sample image
  assert.equal(await orderFlow.handleOrderMessage(mockSock, makeMsg('Ayesha Khan')), true); // Name
  assert.equal(await orderFlow.handleOrderMessage(mockSock, makeMsg('ayesha@example.com')), true); // Email -> saves!

  const { orders, clients } = await orderStore.loadOrdersAndClientsAsync();
  assert.equal(orders.length, 1);
  assert.equal(orders[0].source, 'whatsapp');
  assert.equal(orders[0].productId, 'premium-logo');
  assert.equal(orders[0].price, 1000);
  assert.equal(clients.length, 1);
  assert.equal(clients[0].whatsapp, '923005554444');
  assert.equal(clients[0].totalSpent, 1000);

  // Confirm customer received receipt AND admin received alert
  assert.ok(sent.some((m) => m.jid === chatId && String(m.content.text || '').includes('Order Confirmed')));
  assert.ok(sent.some((m) => m.jid === '923044541401@s.whatsapp.net' && String(m.content.text || '').includes('New WhatsApp Order')));
});

test('OTP lifecycle enforces cooldown, rejects bad code, verifies valid code', async () => {
  const valid = orderStore.buildValidatedOrderPayload({
    productId: 'basic-logo',
    brandName: 'Zain Tech',
    logoTitle: 'Zain',
    tagline: 'Built Fast',
    customerName: 'Zain Ali',
    whatsapp: '03219876543',
    email: 'zain@example.com',
  });
  assert.ok(!valid.error);
  assert.equal(valid.payload.designStyle, '');
  assert.equal(valid.payload.brandTitle, 'Zain — Built Fast');
  const created = orderStore.createPendingOtp(valid.phone, valid.payload);
  assert.match(created.otp, /^\d{6}$/);

  const cooldown = orderStore.createPendingOtp(valid.phone, valid.payload);
  assert.equal(cooldown.statusCode, 429);

  const wrong = await orderStore.verifyPendingOtpAsync(valid.phone, '000000');
  assert.equal(wrong.statusCode, 400);

  const ok = await orderStore.verifyPendingOtpAsync(valid.phone, created.otp);
  assert.equal(ok.order.source, 'website');
  assert.equal(ok.order.otpVerified, true);
  assert.equal(ok.order.whatsapp, '923219876543');
});

test('GitHub store handles repo parsing, 404 create, 409 retry, and zero token leak', async () => {
  assert.deepEqual(githubStore.parseGitHubRepo('https://github.com/acme/studio-data.git'), {
    owner: 'acme',
    repo: 'studio-data',
    fullName: 'acme/studio-data',
  });
  process.env.GITHUB_TOKEN = 'ghp_FAKE_TEST_SECRET_999';
  process.env.GITHUB_REPO = 'acme/studio-data';
  githubStore.clearGitHubCache();

  let puts = 0;
  let stored = null;
  const origFetch = global.fetch;
  global.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.endsWith('/repos/acme/studio-data')) {
      return new Response(JSON.stringify({ default_branch: 'main' }), { status: 200 });
    }
    if (u.includes('/contents/data/test-r.json') && (!opts.method || opts.method === 'GET')) {
      if (!stored) return new Response('{}', { status: 404 });
      return new Response(
        JSON.stringify({ sha: 'sha-1', content: Buffer.from(stored).toString('base64') }),
        { status: 200 }
      );
    }
    if (u.includes('/contents/data/test-r.json') && opts.method === 'PUT') {
      puts++;
      if (puts === 2) return new Response('{}', { status: 409 });
      stored = Buffer.from(JSON.parse(opts.body).content, 'base64').toString('utf8');
      return new Response(JSON.stringify({ content: { sha: 'sha-2' } }), { status: 200 });
    }
    return new Response('unexpected', { status: 500 });
  };

  try {
    const missing = await githubStore.readGitHubJson('data/test-r.json', { force: true });
    assert.equal(missing.missing, true);
    await githubStore.writeGitHubJson('data/test-r.json', [{ id: 1 }], 'create');
    await githubStore.writeGitHubJson('data/test-r.json', [{ id: 2 }], 'retry');
    assert.equal(puts, 3);
    assert.deepEqual(JSON.parse(stored), [{ id: 2 }]);
    assert.ok(!JSON.stringify(githubStore.getStorageStatus()).includes('ghp_FAKE_TEST_SECRET_999'));
  } finally {
    global.fetch = origFetch;
    delete process.env.GITHUB_TOKEN;
    delete process.env.GITHUB_REPO;
    githubStore.clearGitHubCache();
  }
});

test('HTTP server enforces auth, matches website HMAC token, serves /pair, and supports clients API', async () => {
  const port = 3456;
  const serverDir = path.join(__dirname, '..');
  const child = spawn(process.execPath, ['server.js'], {
    cwd: serverDir,
    env: {
      ...process.env,
      PORT: String(port),
      DISABLE_BOT_AUTOSTART: 'true',
      DATA_DIR: testDataDir,
    },
    stdio: 'pipe',
  });

  const base = `http://127.0.0.1:${port}`;
  try {
    // Wait for health
    let ready = false;
    for (let i = 0; i < 30; i++) {
      try {
        const r = await fetch(`${base}/api/health`);
        if (r.ok) { ready = true; break; }
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(ready, true, 'Railway server did not become ready');

    // Public catalog & pairing portal
    const cat = await (await fetch(`${base}/api/catalog`)).json();
    assert.equal(cat.services.length, 9);
    const pairRes = await fetch(`${base}/pair`);
    assert.equal(pairRes.status, 200);
    assert.ok((await pairRes.text()).includes('HIRA ULFAT STUDIO'));

    // Unauthenticated protected routes must return 401
    for (const p of ['/api/admin/orders', '/api/admin/clients', '/api/whatsapp/status']) {
      const r = await fetch(`${base}${p}`);
      assert.equal(r.status, 401, `Expected 401 on ${p}`);
    }

    // Token formula must match root Website app
    const websiteToken = crypto
      .createHmac('sha256', process.env.ADMIN_SESSION_SECRET)
      .update(`env:${process.env.ADMIN_USERNAME}:${process.env.ADMIN_PASSWORD}`)
      .digest('hex');

    const ordersRes = await fetch(`${base}/api/admin/orders`, {
      headers: { Authorization: `Bearer ${websiteToken}` },
    });
    assert.equal(ordersRes.status, 200);
    const ordersJson = await ordersRes.json();
    assert.equal(ordersJson.ok, true);
    assert.equal(ordersJson.orders.length, 2);

    // Server-to-server x-whatsapp-api-secret header works
    const secretRes = await fetch(`${base}/api/whatsapp/status`, {
      headers: { 'x-whatsapp-api-secret': process.env.WHATSAPP_API_SECRET },
    });
    assert.equal(secretRes.status, 200);

    // Add & delete manual client
    const addClient = await fetch(`${base}/api/admin/clients`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${websiteToken}`,
      },
      body: JSON.stringify({ name: 'Railway Lead', whatsapp: '03007776666', notes: 'Interested' }),
    });
    assert.equal(addClient.status, 200);
    const delClient = await fetch(`${base}/api/admin/clients/923007776666`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${websiteToken}` },
    });
    assert.equal(delClient.status, 200);
  } finally {
    child.kill('SIGTERM');
    await new Promise((r) => child.once('exit', r));
  }
});

test('PostgreSQL DATABASE_URL auth state auto-creates table, persists BufferJSON creds/keys, deletes keys, and never leaks secrets', async () => {
  const pgAuth = require('../lib/postgresAuthState');
  const testUrl = 'postgresql://postgres:SUPER_SECRET_PG_PASS_999@db.example-host.supabase.co:5432/postgres';
  process.env.DATABASE_URL = testUrl;
  process.env.PG_SESSION_TABLE = 'whatsapp_auth_sessions';
  process.env.PG_SESSION_ID = 'studio-main';

  assert.deepEqual(pgAuth.resolveSslConfig(testUrl), { rejectUnauthorized: false });
  assert.equal(pgAuth.resolveSslConfig('postgresql://user:pass@localhost:5432/db'), false);
  assert.equal(pgAuth.resolveSslConfig(`${testUrl}?sslmode=disable`), false);
  assert.ok(!pgAuth.sanitizeErrorMessage(new Error(`failed connecting to ${testUrl}`)).includes('SUPER_SECRET_PG_PASS_999'));

  const db = new Map();
  const executedSql = [];
  let createdTableCount = 0;

  const fakePool = {
    on: () => {},
    end: async () => {},
    query: async (sql, params = []) => {
      const normalized = String(sql).replace(/\s+/g, ' ').trim();
      executedSql.push({ sql: normalized, params });

      if (/^CREATE TABLE IF NOT EXISTS/i.test(normalized)) {
        createdTableCount += 1;
        assert.match(normalized, /"whatsapp_auth_sessions"/);
        return { rows: [], rowCount: 0 };
      }
      if (/^CREATE INDEX IF NOT EXISTS/i.test(normalized)) {
        return { rows: [], rowCount: 0 };
      }
      if (/^SELECT key_id, data FROM/i.test(normalized)) {
        assert.ok(createdTableCount >= 1, 'Table must be auto-created before SELECT');
        assert.equal(params[0], 'studio-main');
        const rows = [];
        for (const [k, v] of db.entries()) {
          if (k.startsWith(`${params[0]}:`)) {
            rows.push({ key_id: k.slice(params[0].length + 1), data: JSON.parse(v) });
          }
        }
        return { rows, rowCount: rows.length };
      }
      if (/^INSERT INTO/i.test(normalized)) {
        for (let i = 0; i < params.length; i += 3) {
          db.set(`${params[i]}:${params[i + 1]}`, params[i + 2]);
        }
        return { rows: [], rowCount: params.length / 3 };
      }
      if (/^DELETE FROM .* ANY\(\$2::text\[\]\)/i.test(normalized)) {
        const sid = params[0];
        for (const keyId of params[1]) {
          db.delete(`${sid}:${keyId}`);
        }
        return { rows: [], rowCount: params[1].length };
      }
      if (/^DELETE FROM/i.test(normalized)) {
        const sid = params[0];
        for (const k of [...db.keys()]) {
          if (k.startsWith(`${sid}:`)) db.delete(k);
        }
        return { rows: [], rowCount: 0 };
      }
      throw new Error(`Unexpected SQL in test: ${normalized}`);
    },
  };

  pgAuth.setPoolFactoryForTests(() => fakePool);

  try {
    const auth = await pgAuth.usePostgresAuthState();
    assert.ok(createdTableCount >= 1, 'Expected automatic CREATE TABLE IF NOT EXISTS');

    await auth.saveCreds();
    assert.ok(db.has('studio-main:creds'), 'creds row should persist in PostgreSQL');

    const sampleBuf = Buffer.from([1, 2, 3, 4, 255]);
    await auth.state.keys.set({ 'pre-key': { '42': { public: sampleBuf } } });
    assert.ok(db.has('studio-main:pre-key-42'), 'pre-key row should persist');

    // Reload fresh adapter and verify BufferJSON roundtrip
    const reloaded = await pgAuth.usePostgresAuthState();
    const got = await reloaded.state.keys.get('pre-key', ['42']);
    assert.ok(Buffer.isBuffer(got['42'].public));
    assert.deepEqual(got['42'].public, sampleBuf);

    // Delete single key using parameterized ANY($2::text[])
    await reloaded.state.keys.set({ 'pre-key': { '42': null } });
    assert.equal(db.has('studio-main:pre-key-42'), false);

    // Clear whole session
    await reloaded.clearSession();
    assert.equal(db.size, 0);

    // Status exposes mode & tableReady, never DATABASE_URL or password
    const st = pgAuth.getSessionStorageStatus();
    assert.equal(st.mode, 'postgres');
    assert.equal(st.databaseConfigured, true);
    assert.equal(st.tableReady, true);
    assert.equal(st.sessionId, 'studio-main');
    assert.ok(!JSON.stringify(st).includes('SUPER_SECRET_PG_PASS_999'));
    assert.ok(!JSON.stringify(st).includes('postgresql://'));
  } finally {
    await pgAuth.closePostgresPool();
    pgAuth.setPoolFactoryForTests(null);
    delete process.env.DATABASE_URL;
    delete process.env.PG_SESSION_TABLE;
    delete process.env.PG_SESSION_ID;
  }
});

