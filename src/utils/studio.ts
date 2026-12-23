import {
  SERVICES_CATALOG,
  STUDIO_BRAND,
  type ClientRecord,
  type OrderSource,
  type OrderStatus,
  type ProductCategory,
  type ServiceItem,
  type StoredOrder,
} from '../../shared/catalog';

export function normalizeWhatsAppNumber(input: string): string {
  let digits = String(input || '').replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length >= 10) {
    digits = '92' + digits.slice(1);
  }
  return digits;
}

export function formatPkr(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return 'Custom Quote';
  }
  return `₨ ${Math.round(amount).toLocaleString('en-PK')}`;
}

export function formatOrderDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-PK', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function filterServicesByCategory(
  services: ServiceItem[],
  category: 'All' | ProductCategory
): ServiceItem[] {
  if (category === 'All') return services;
  return services.filter((item) => item.category === category);
}

export function getServiceById(id: string): ServiceItem {
  return SERVICES_CATALOG.find((s) => s.id === id) || SERVICES_CATALOG[0];
}

export function buildWhatsAppInquiryUrl(service?: ServiceItem): string {
  const text = service
    ? `Assalam-o-Alaikum ${STUDIO_BRAND.name}, I would like to inquire about *${service.name}* (${service.priceLabel}).`
    : `Assalam-o-Alaikum ${STUDIO_BRAND.name}, I would like to place an order for your creative design services.`;
  return `${STUDIO_BRAND.whatsappUrl}?text=${encodeURIComponent(text)}`;
}

export function buildOrderConfirmationWhatsAppUrl(order: StoredOrder): string {
  const lines = [
    `Assalam-o-Alaikum ${STUDIO_BRAND.name},`,
    `My order is confirmed!`,
    `Order ID: ${order.id}`,
    `Service: ${order.productName} (${order.priceLabel})`,
    `Style: ${order.designStyle || 'Standard'}`,
    `Brand: ${order.brandName}`,
    order.brandTitle ? `Tagline: ${order.brandTitle}` : '',
    `Name: ${order.customerName}`,
  ].filter(Boolean);
  return `${STUDIO_BRAND.whatsappUrl}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function buildCustomerWhatsAppUrl(order: StoredOrder): string {
  const digits = normalizeWhatsAppNumber(order.whatsapp);
  const text = [
    `Assalam-o-Alaikum ${order.customerName},`,
    `Regarding your ${STUDIO_BRAND.name} order *${order.id}* (${order.productName}):`,
    `Current Status: *${order.status}*`,
  ].join('\n');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export interface OrderStep1Draft {
  productId: string;
  designStyle: string;
  brandName: string;
  brandTitle: string;
  projectDetails: string;
  sampleImage: string | null;
  sampleFileName: string | null;
  customerName: string;
  whatsapp: string;
  email: string;
}

export function validateOrderStep1(draft: OrderStep1Draft): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!draft.productId) {
    errors.productId = 'Please select a service package.';
  }
  if (!draft.designStyle.trim()) {
    errors.designStyle = 'Please select a design style.';
  }
  if (!draft.brandName.trim()) {
    errors.brandName = 'Brand, logo, or website name is required.';
  }
  if (!draft.customerName.trim()) {
    errors.customerName = 'Your full name is required.';
  }
  const normalizedPhone = normalizeWhatsAppNumber(draft.whatsapp);
  if (normalizedPhone.length < 10 || normalizedPhone.length > 15) {
    errors.whatsapp = 'Enter a valid WhatsApp number (e.g. 03044541401 or 923044541401).';
  }
  const emailTrim = draft.email.trim();
  if (!emailTrim || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
    errors.email = 'Enter a valid Gmail or email address.';
  }
  return errors;
}

export function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface OrderFilters {
  query: string;
  source: 'all' | OrderSource;
  serviceId: 'all' | string;
  status: 'all' | OrderStatus;
}

export function filterOrders(orders: StoredOrder[], filters: OrderFilters): StoredOrder[] {
  const q = filters.query.trim().toLowerCase();
  return orders.filter((order) => {
    if (filters.source !== 'all' && order.source !== filters.source) return false;
    if (filters.serviceId !== 'all' && order.productId !== filters.serviceId) return false;
    if (filters.status !== 'all' && order.status !== filters.status) return false;
    if (!q) return true;
    const haystack = [
      order.id,
      order.customerName,
      order.whatsapp,
      order.email,
      order.brandName,
      order.brandTitle,
      order.productName,
      order.designStyle,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export interface OrderKpis {
  total: number;
  websiteCount: number;
  whatsappCount: number;
  pending: number;
  inProgress: number;
  completed: number;
  cancelled: number;
  estimatedRevenue: number;
}

export function computeOrderKpis(orders: StoredOrder[]): OrderKpis {
  return orders.reduce<OrderKpis>(
    (acc, order) => {
      acc.total += 1;
      if (order.source === 'website') acc.websiteCount += 1;
      else acc.whatsappCount += 1;
      if (order.status === 'Pending') acc.pending += 1;
      else if (order.status === 'In Progress') acc.inProgress += 1;
      else if (order.status === 'Completed') acc.completed += 1;
      else if (order.status === 'Cancelled') acc.cancelled += 1;
      if (order.status !== 'Cancelled' && typeof order.price === 'number' && Number.isFinite(order.price)) {
        acc.estimatedRevenue += order.price;
      }
      return acc;
    },
    {
      total: 0,
      websiteCount: 0,
      whatsappCount: 0,
      pending: 0,
      inProgress: 0,
      completed: 0,
      cancelled: 0,
      estimatedRevenue: 0,
    }
  );
}

export function buildOrderSummaryText(order: StoredOrder): string {
  return [
    `${STUDIO_BRAND.name} — Order Summary`,
    `Order ID: ${order.id}`,
    `Date: ${formatOrderDate(order.createdAt)}`,
    `Source: ${order.source === 'website' ? 'Website (OTP Verified)' : 'WhatsApp (Direct)'}`,
    `Status: ${order.status}`,
    `Service: ${order.productName} (${order.priceLabel})`,
    `Style: ${order.designStyle || 'Standard'}`,
    `Brand / Project: ${order.brandName}`,
    order.brandTitle ? `Tagline: ${order.brandTitle}` : '',
    order.projectDetails ? `Details: ${order.projectDetails}` : '',
    `Customer: ${order.customerName}`,
    `WhatsApp: +${normalizeWhatsAppNumber(order.whatsapp)}`,
    `Email: ${order.email}`,
  ]
    .filter(Boolean)
    .join('\n');
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function ordersToCsv(orders: StoredOrder[]): string {
  const headers = [
    'Order ID',
    'Date',
    'Source',
    'OTP Verified',
    'Status',
    'Service',
    'Price',
    'Style',
    'Brand Name',
    'Tagline',
    'Details',
    'Customer Name',
    'WhatsApp',
    'Email',
  ];
  const rows = orders.map((o) =>
    [
      o.id,
      o.createdAt,
      o.source,
      o.otpVerified ? 'Yes' : 'No',
      o.status,
      o.productName,
      o.priceLabel,
      o.designStyle,
      o.brandName,
      o.brandTitle,
      o.projectDetails,
      o.customerName,
      `+${normalizeWhatsAppNumber(o.whatsapp)}`,
      o.email,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function filterClients(clients: ClientRecord[], query: string): ClientRecord[] {
  const q = query.trim().toLowerCase();
  if (!q) return clients;
  return clients.filter((client) => {
    const haystack = [
      client.name,
      client.whatsapp,
      client.email,
      client.brands.join(' '),
      client.lastService,
      client.notes,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function clientsToCsv(clients: ClientRecord[]): string {
  const headers = [
    'Client Name',
    'WhatsApp',
    'Email',
    'Brands',
    'Total Orders',
    'Total Spent (PKR)',
    'Sources',
    'Last Order ID',
    'Last Service',
    'Last Status',
    'Last Order Date',
    'Notes',
  ];
  const rows = clients.map((c) =>
    [
      c.name,
      `+${normalizeWhatsAppNumber(c.whatsapp)}`,
      c.email,
      c.brands.join(' | '),
      c.totalOrders,
      c.totalSpent,
      c.sources.join(', '),
      c.lastOrderId || '',
      c.lastService || '',
      c.lastStatus || '',
      c.lastOrderAt || '',
      c.notes || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}
