export type ProductCategory = 'Logo Packages' | 'Design Services' | 'Web & Typing';

export interface ServiceItem {
  id: string;
  name: string;
  category: ProductCategory;
  price: number | null;
  priceLabel: string;
  shortDesc: string;
  features: string[];
  badge?: string;
  styleOptions: string[];
}

export type OrderStatus = 'Pending' | 'In Progress' | 'Completed' | 'Cancelled';
export type OrderSource = 'website' | 'whatsapp';

export interface StoredOrder {
  id: string;
  createdAt: string;
  source: OrderSource;
  otpVerified: boolean;
  status: OrderStatus;
  productId: string;
  productName: string;
  price: number | null;
  priceLabel: string;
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

export interface ClientRecord {
  whatsapp: string;
  name: string;
  email: string;
  brands: string[];
  notes: string;
  totalOrders: number;
  totalSpent: number;
  sources: OrderSource[];
  firstOrderAt: string | null;
  lastOrderAt: string | null;
  lastOrderId: string | null;
  lastService: string;
  lastStatus: string;
  manual?: boolean;
}

export interface StorageStatus {
  mode: 'github' | 'local';
  githubConfigured: boolean;
  repoLabel: string | null;
  ordersPath: string;
  clientsPath: string;
  lastSyncAt: string | null;
  lastError: string | null;
}

export const STUDIO_BRAND = {
  name: 'HIRA ULFAT STUDIO',
  tagline: 'Premium Creative Designs & Digital Services',
  subtitle: 'Make Your Business Look Beautiful & Professional.',
  whatsappDigits: '923044541401',
  whatsappDisplay: '+92 304 4541401',
  whatsappUrl: 'https://wa.me/923044541401',
  copyright: '© 2026 HIRA ULFAT STUDIO. All Rights Reserved.',
} as const;

export const SERVICES_CATALOG: ServiceItem[] = [
  {
    id: 'basic-logo',
    name: 'Basic Logo',
    category: 'Logo Packages',
    price: 500,
    priceLabel: '₨ 500',
    shortDesc: 'Clean custom logo design crafted for new brands and startups.',
    features: ['1 Custom Logo Design', '1 Revision', 'Digital Delivery'],
    badge: 'Popular',
    styleOptions: [
      'Minimalist & Clean',
      'Luxury Black & Gold',
      'Modern 3D',
      'Signature / Calligraphy',
      'Icon + Text Mark',
      'Vintage / Badge',
    ],
  },
  {
    id: 'premium-logo',
    name: 'Premium Logo',
    category: 'Logo Packages',
    price: 1000,
    priceLabel: '₨ 1,000',
    shortDesc: 'Signature high-impact logo package with multiple refinements.',
    features: ['Custom Premium Logo', '3 Revisions', 'Digital Delivery'],
    badge: 'Best Value',
    styleOptions: [
      'Luxury Royal Gold',
      'Modern Corporate',
      '3D Metallic / Glass',
      'Monogram / Emblem',
      'Arabic / Urdu Calligraphy',
      'Custom Concept',
    ],
  },
  {
    id: 'couple-logos',
    name: 'Couple Logos',
    category: 'Design Services',
    price: null,
    priceLabel: 'Custom Quote',
    shortDesc: 'Beautiful couple designs & wedding/nikah monograms.',
    features: ['Custom Monogram', 'Wedding & Nikah Ready', 'High-Res Export'],
    styleOptions: [
      'Floral Gold Monogram',
      'Royal Crest / Frame',
      'Calligraphy Initials',
      'Minimalist Couple Line',
    ],
  },
  {
    id: 'social-media-design',
    name: 'Social Media Design',
    category: 'Design Services',
    price: null,
    priceLabel: 'Custom Quote',
    shortDesc: 'Posts, covers, banners, and profile kits.',
    features: ['Posts & Carousels', 'Page Covers', 'Profile Branding'],
    styleOptions: [
      'Instagram Post Pack',
      'Facebook Cover & Profile',
      'YouTube Banner & Thumbnail',
      'Complete Social Kit',
    ],
  },
  {
    id: 'business-cards',
    name: 'Business Cards',
    category: 'Design Services',
    price: null,
    priceLabel: 'Custom Quote',
    shortDesc: 'Professional print-ready business cards.',
    features: ['Print-Ready PDF', 'Front & Back Design', 'QR Code Option'],
    styleOptions: [
      'Luxury Black & Gold',
      'Minimalist White',
      'Modern Corporate',
      'Vertical / Creative',
    ],
  },
  {
    id: 'posters-banners',
    name: 'Posters & Banners',
    category: 'Design Services',
    price: null,
    priceLabel: 'Custom Quote',
    shortDesc: 'Creative promotional designs, flyers, and event banners.',
    features: ['Promotional Flyers', 'Event Banners', 'Print & Digital Ready'],
    styleOptions: [
      'Product Promo Poster',
      'Event / Seminar Banner',
      'Flex / Shop Signage',
      'Sale Flyer',
    ],
  },
  {
    id: 'image-restoration',
    name: 'Image Restoration',
    category: 'Design Services',
    price: null,
    priceLabel: 'Custom Quote',
    shortDesc: 'Restore old, blurry, faded, or damaged photos into crisp HD quality.',
    features: ['Blur & Scratch Removal', 'Natural Color Restoration', 'HD Print-Ready Export'],
    badge: 'New',
    styleOptions: [
      'Old Photo HD Restoration',
      'Black & White to Color',
      'Blur & Noise Fix',
      'Damaged / Torn Repair',
    ],
  },
  {
    id: 'image-edit',
    name: 'Image Edit',
    category: 'Design Services',
    price: null,
    priceLabel: 'Custom Quote',
    shortDesc: 'Professional photo retouching, background change, and color grading.',
    features: ['Background Change & Cleanup', 'Lighting & Color Grading', 'High-Res Delivery'],
    styleOptions: [
      'Background Change / Removal',
      'Product Photo Retouching',
      'Portrait Enhancement',
      'Color Grading & Filters',
    ],
  },
  {
    id: 'urdu-english-typing',
    name: 'Urdu & English Typing',
    category: 'Web & Typing',
    price: null,
    priceLabel: 'Custom Quote',
    shortDesc: 'Accurate typing and document formatting (Word/PDF).',
    features: ['Urdu & English Typing', 'Document Formatting', 'Word / PDF Delivery'],
    styleOptions: [
      'Urdu Typing (Unicode / InPage)',
      'English Document Typing',
      'Bilingual Form / Paper',
      'CV / Resume Formatting',
    ],
  },
  {
    id: 'business-websites',
    name: 'Business Websites',
    category: 'Web & Typing',
    price: 5000,
    priceLabel: '₨ 5,000',
    shortDesc: 'Mobile-friendly custom websites, landing pages, and online stores.',
    features: ['Responsive Mobile-First', 'WhatsApp Integration', 'Modern UI & SEO'],
    badge: 'Featured',
    styleOptions: [
      'Business / Portfolio Website',
      'E-Commerce Online Store',
      'Product Landing Page',
      'Order Portal + Admin Panel',
      'Restaurant / Service Menu',
    ],
  },
  {
    id: 'whatsapp-bot',
    name: 'WhatsApp Bot',
    category: 'Web & Typing',
    price: 1000,
    priceLabel: '₨ 1,000',
    shortDesc: 'Custom branded WhatsApp automation bot with menus, replies, and order tools.',
    features: ['Custom Bot Name & Branding', 'Auto-Reply & Selector Menu', 'Admin Controls & Setup'],
    badge: 'New',
    styleOptions: [
      'Business Order Bot',
      'Auto-Reply & FAQ Bot',
      'Group Management Bot',
      'Custom Multi-Feature Bot',
    ],
  },
];

export const ORDER_STATUS_OPTIONS: OrderStatus[] = [
  'Pending',
  'In Progress',
  'Completed',
  'Cancelled',
];

export const CATEGORY_FILTERS: Array<'All' | ProductCategory> = [
  'All',
  'Logo Packages',
  'Design Services',
  'Web & Typing',
];
