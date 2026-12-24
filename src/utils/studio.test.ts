import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SERVICES_CATALOG,
  type ClientRecord,
  type StoredOrder,
} from '../../shared/catalog';
import {
  clientsToCsv,
  computeOrderKpis,
  filterClients,
  filterOrders,
  filterServicesByCategory,
  formatCountdown,
  formatPkr,
  normalizeWhatsAppNumber,
  ordersToCsv,
  validateOrderStep1,
} from './studio';

const SAMPLE_ORDERS: StoredOrder[] = [
  {
    id: 'HUS-1001',
    createdAt: '2026-12-20T10:00:00.000Z',
    source: 'website',
    otpVerified: true,
    status: 'Pending',
    productId: 'premium-logo',
    productName: 'Premium Logo',
    price: 1000,
    priceLabel: '₨ 1,000',
    designStyle: 'Luxury Royal Gold',
    brandName: 'Zainab Couture',
    brandTitle: 'Timeless Elegance',
    projectDetails: 'Black and gold monogram',
    sampleImage: null,
    sampleFileName: null,
    customerName: 'Zainab Tariq',
    whatsapp: '923001234567',
    email: 'zainab@gmail.com',
  },
  {
    id: 'HUS-1002',
    createdAt: '2026-12-21T12:30:00.000Z',
    source: 'whatsapp',
    otpVerified: true,
    status: 'In Progress',
    productId: 'basic-logo',
    productName: 'Basic Logo',
    price: 500,
    priceLabel: '₨ 500',
    designStyle: 'Minimalist & Clean',
    brandName: 'Noor Bakery',
    brandTitle: 'Fresh Daily',
    projectDetails: '',
    sampleImage: null,
    sampleFileName: null,
    customerName: 'Bilal Ahmed',
    whatsapp: '923219876543',
    email: 'bilal@gmail.com',
  },
  {
    id: 'HUS-1003',
    createdAt: '2026-12-22T09:15:00.000Z',
    source: 'website',
    otpVerified: true,
    status: 'Cancelled',
    productId: 'basic-logo',
    productName: 'Basic Logo',
    price: 500,
    priceLabel: '₨ 500',
    designStyle: 'Modern 3D',
    brandName: 'Old Brand',
    brandTitle: '',
    projectDetails: '',
    sampleImage: null,
    sampleFileName: null,
    customerName: 'Ali Raza',
    whatsapp: '923451112233',
    email: 'ali@gmail.com',
  },
];

test('normalizeWhatsAppNumber converts local Pakistani formats to 923XXXXXXXXX', () => {
  assert.equal(normalizeWhatsAppNumber('0304 4541401'), '923044541401');
  assert.equal(normalizeWhatsAppNumber('+92-304-4541401'), '923044541401');
  assert.equal(normalizeWhatsAppNumber('00923044541401'), '923044541401');
  assert.equal(normalizeWhatsAppNumber('923044541401'), '923044541401');
});

test('formatPkr renders PKR symbol with commas and handles custom quotes', () => {
  assert.equal(formatPkr(500), '₨ 500');
  assert.equal(formatPkr(1000), '₨ 1,000');
  assert.equal(formatPkr(140000), '₨ 140,000');
  assert.equal(formatPkr(null), 'Custom Quote');
});

test('filterServicesByCategory filters exact catalog counts', () => {
  assert.equal(filterServicesByCategory(SERVICES_CATALOG, 'All').length, 11);
  assert.equal(filterServicesByCategory(SERVICES_CATALOG, 'Logo Packages').length, 2);
  assert.equal(filterServicesByCategory(SERVICES_CATALOG, 'Design Services').length, 6);
  assert.equal(filterServicesByCategory(SERVICES_CATALOG, 'Web & Typing').length, 3);
});

test('validateOrderStep1 rejects missing required fields and accepts valid input', () => {
  const invalid = validateOrderStep1({
    productId: '',
    brandName: '',
    brandTitle: '',
    tagline: '',
    projectDetails: '',
    sampleImage: null,
    sampleFileName: null,
    customerName: '',
    whatsapp: '123',
    email: 'not-an-email',
  });
  assert.ok(invalid.productId);
  assert.equal(invalid.designStyle, undefined);
  assert.ok(invalid.brandName);
  assert.ok(invalid.customerName);
  assert.ok(invalid.whatsapp);
  assert.ok(invalid.email);

  const valid = validateOrderStep1({
    productId: 'premium-logo',
    brandName: 'Hira Craft',
    brandTitle: 'Artisan Goods',
    tagline: 'Handcrafted Quality',
    projectDetails: 'Minimalist blue and red mark',
    sampleImage: null,
    sampleFileName: null,
    customerName: 'Ayesha Khan',
    whatsapp: '03044541401',
    email: 'ayesha@gmail.com',
  });
  assert.deepEqual(valid, {});
});

test('formatCountdown renders mm:ss cleanly', () => {
  assert.equal(formatCountdown(300), '05:00');
  assert.equal(formatCountdown(65), '01:05');
  assert.equal(formatCountdown(0), '00:00');
  assert.equal(formatCountdown(-12), '00:00');
});

test('computeOrderKpis excludes cancelled orders from estimated revenue', () => {
  const kpis = computeOrderKpis(SAMPLE_ORDERS);
  assert.equal(kpis.total, 3);
  assert.equal(kpis.websiteCount, 2);
  assert.equal(kpis.whatsappCount, 1);
  assert.equal(kpis.pending, 1);
  assert.equal(kpis.inProgress, 1);
  assert.equal(kpis.cancelled, 1);
  assert.equal(kpis.estimatedRevenue, 1500);
});

test('filterOrders supports query, source, service, and status combinations', () => {
  assert.equal(filterOrders(SAMPLE_ORDERS, { query: 'HUS-1002', source: 'all', serviceId: 'all', status: 'all' }).length, 1);
  assert.equal(filterOrders(SAMPLE_ORDERS, { query: '', source: 'website', serviceId: 'all', status: 'all' }).length, 2);
  assert.equal(filterOrders(SAMPLE_ORDERS, { query: '', source: 'all', serviceId: 'basic-logo', status: 'In Progress' }).length, 1);
});

test('ordersToCsv escapes commas and quotes properly', () => {
  const csv = ordersToCsv([
    { ...SAMPLE_ORDERS[0], projectDetails: 'Black, "matte" finish' },
  ]);
  assert.ok(csv.includes('Order ID,Date,Source'));
  assert.ok(csv.includes('"Black, ""matte"" finish"'));
  assert.ok(csv.includes('HUS-1001'));
});

test('filterClients and clientsToCsv filter accurately and escape cells', () => {
  const clients: ClientRecord[] = [
    {
      whatsapp: '923001234567',
      name: 'Zainab Tariq',
      email: 'zainab@gmail.com',
      brands: ['Zainab Couture'],
      notes: 'VIP, "gold" lover',
      totalOrders: 2,
      totalSpent: 1500,
      sources: ['website', 'whatsapp'],
      firstOrderAt: '2026-12-20T10:00:00.000Z',
      lastOrderAt: '2026-12-22T10:00:00.000Z',
      lastOrderId: 'HUS-1005',
      lastService: 'Premium Logo',
      lastStatus: 'Completed',
    },
    {
      whatsapp: '923219876543',
      name: 'Bilal Ahmed',
      email: 'bilal@gmail.com',
      brands: ['Noor Bakery'],
      notes: '',
      totalOrders: 1,
      totalSpent: 500,
      sources: ['whatsapp'],
      firstOrderAt: '2026-12-21T12:30:00.000Z',
      lastOrderAt: '2026-12-21T12:30:00.000Z',
      lastOrderId: 'HUS-1002',
      lastService: 'Basic Logo',
      lastStatus: 'In Progress',
    },
  ];
  assert.equal(filterClients(clients, 'noor').length, 1);
  assert.equal(filterClients(clients, '923001234567').length, 1);
  assert.equal(filterClients(clients, '').length, 2);
  const csv = clientsToCsv(clients);
  assert.ok(csv.includes('Client Name,WhatsApp,Email'));
  assert.ok(csv.includes('"VIP, ""gold"" lover"'));
});
