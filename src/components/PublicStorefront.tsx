import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import heroBlueRedImg from '../assets/images/hero_blue_red_studio_1798021691091.jpg';
import {
  ArrowRight,
  Check,
  ChevronDown,
  CreditCard,
  Crown,
  FileText,
  Globe,
  Heart,
  ImagePlus,
  Layers,
  LayoutGrid,
  Megaphone,
  Menu,
  MessageCircle,
  Palette,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  CATEGORY_FILTERS,
  SERVICES_CATALOG,
  STUDIO_BRAND,
  type ProductCategory,
  type ServiceItem,
} from '../../shared/catalog';
import { buildWhatsAppInquiryUrl, filterServicesByCategory } from '../utils/studio';
import { StudioLogo } from './StudioLogo';
import { OrderModal } from './OrderModal';
import { GalleryLightbox, type LightboxItem } from './GalleryLightbox';

interface PublicStorefrontProps {
  onToast: (message: string, kind?: 'success' | 'error') => void;
}

const SERVICE_ICONS: Record<string, typeof Palette> = {
  'basic-logo': Palette,
  'premium-logo': Crown,
  'couple-logos': Heart,
  'social-media-design': Share2,
  'business-cards': CreditCard,
  'posters-banners': Megaphone,
  'urdu-english-typing': FileText,
  'business-websites': Globe,
};

interface PortfolioItem {
  id: string;
  title: string;
  category: string;
  description: string;
  imageUrl?: string;
  span?: string;
  isTypographic?: boolean;
}

const PORTFOLIO_ITEMS: PortfolioItem[] = [
  {
    id: 'luxury-gold-logo',
    title: 'Luxury Gold Logos',
    category: 'Brand Identity',
    description: 'Metallic royal gold geometric monograms crafted on matte obsidian stationery.',
    imageUrl: '/src/assets/images/showcase_luxury_gold_logo_1798015399576.jpg',
    span: 'md:col-span-2',
  },
  {
    id: 'couple-monogram',
    title: 'Couple Monograms',
    category: 'Wedding & Nikah',
    description: 'Floral gold crests and initials tailored for invitations, wax seals, and events.',
    imageUrl: '/src/assets/images/showcase_couple_monogram_1798015399469.jpg',
  },
  {
    id: 'social-media-kit',
    title: 'Social Media Kits',
    category: 'Digital Presence',
    description: 'Consistent Instagram posts, Facebook covers, highlights, and launch carousels.',
    imageUrl: '/src/assets/images/showcase_social_media_kit_1798015399324.jpg',
  },
  {
    id: 'business-cards',
    title: 'Business Cards',
    category: 'Print Ready',
    description: 'Front and back double-sided layouts with optional QR code and gold foil specs.',
    imageUrl: '/src/assets/images/showcase_business_cards_1798015399843.jpg',
  },
  {
    id: 'modern-websites',
    title: 'Modern Websites',
    category: 'Web Development',
    description: 'Mobile-first business websites, landing pages, and WhatsApp-ready online stores.',
    imageUrl: '/src/assets/images/showcase_modern_website_1798015404148.jpg',
    span: 'md:col-span-2',
  },
  {
    id: 'urdu-typography',
    title: 'Urdu & English Typing',
    category: 'Document Formatting',
    description: 'Clean Unicode, InPage, and Word/PDF formatting for books, forms, and CVs.',
    isTypographic: true,
  },
];

const FAQ_ITEMS = [
  {
    q: 'How long does it take to deliver a logo or design?',
    a: 'Basic and Premium logos are typically delivered within 24–48 hours. Social media kits, posters, typing documents, and full business websites include a clear delivery timeline confirmed right after you submit your order.',
  },
  {
    q: 'Are revisions included in logo packages?',
    a: 'Yes. Basic Logo (₨ 500) includes 1 revision, and Premium Logo (₨ 1,000) includes 3 refinements to make sure colors, typography, and layout match your brand.',
  },
  {
    q: 'Can I upload a sample reference image with my order?',
    a: 'Yes. You can attach a PNG, JPG, or WEBP reference image up to 3 MB inside the website order form, or send a photo directly when ordering through WhatsApp.',
  },
  {
    q: 'How are Custom Quote prices decided?',
    a: 'For Couple Logos, Social Media Kits, Business Cards, Posters, Typing, and Business Websites, pricing depends on page count, deliverables, and complexity. Once your order is submitted, we share a transparent PKR quote on WhatsApp.',
  },
  {
    q: 'Why do website orders ask for a 6-digit WhatsApp OTP?',
    a: 'OTP verification confirms your WhatsApp number is genuine so our designers can deliver drafts and updates securely without typos or spam. Orders placed directly inside WhatsApp chat skip OTP and save immediately.',
  },
];

export function PublicStorefront({ onToast }: PublicStorefrontProps) {
  const [activeCategory, setActiveCategory] = useState<'All' | ProductCategory>('All');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [selectedService, setSelectedService] = useState<ServiceItem | null>(null);
  const [lightboxItem, setLightboxItem] = useState<LightboxItem | null>(null);
  const [openFaqIndex, setOpenFaqIndex] = useState<number>(0);

  const filteredServices = useMemo(
    () => filterServicesByCategory(SERVICES_CATALOG, activeCategory),
    [activeCategory]
  );

  const openOrderFor = (service: ServiceItem) => {
    setSelectedService(service);
    setOrderModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#05070B] text-[#F3F6FB]">
      {/* Sticky Glass Header — strictly public links only */}
      <header className="glass-header sticky top-0 z-40">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#top"
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-sm font-bold tracking-tight text-[#F3F6FB] sm:text-base"
          >
            <StudioLogo size={32} />
            <span className="accent-gradient-text font-extrabold tracking-wide">
              {STUDIO_BRAND.name}
            </span>
          </a>

          <nav aria-label="Primary navigation" className="hidden items-center gap-7 text-sm font-medium text-[#C3CDDC] md:flex">
            <a href="#services" className="whitespace-nowrap shrink-0 transition-colors hover:text-[#93C5FD]">
              Services
            </a>
            <a href="#how-it-works" className="whitespace-nowrap shrink-0 transition-colors hover:text-[#93C5FD]">
              How It Works
            </a>
            <a href="#portfolio" className="whitespace-nowrap shrink-0 transition-colors hover:text-[#93C5FD]">
              Portfolio
            </a>
            <a href="#faq" className="whitespace-nowrap shrink-0 transition-colors hover:text-[#93C5FD]">
              FAQ
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            <a
              href={STUDIO_BRAND.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="accent-gradient-bg hidden h-10 items-center gap-2 rounded-xl px-4 text-xs font-bold whitespace-nowrap shrink-0 transition-transform active:scale-[0.98] sm:inline-flex"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              WhatsApp
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#3B82F6]/30 bg-black/40 text-[#60A5FA] md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.nav
              aria-label="Mobile navigation"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
              className="overflow-hidden border-t border-[#3B82F6]/18 bg-[#070A10]/95 px-4 pb-4 pt-3 backdrop-blur-xl md:hidden"
            >
              <div className="flex flex-col gap-1">
                {[
                  { href: '#services', label: 'Services' },
                  { href: '#how-it-works', label: 'How It Works' },
                  { href: '#portfolio', label: 'Portfolio' },
                  { href: '#faq', label: 'FAQ' },
                ].map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex h-11 items-center rounded-lg px-3 text-sm font-medium text-[#F3F6FB] transition-colors hover:bg-[#3B82F6]/12"
                  >
                    {link.label}
                  </a>
                ))}
                <a
                  href={STUDIO_BRAND.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMobileMenuOpen(false)}
                  className="accent-gradient-bg mt-2 inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold"
                >
                  <MessageCircle className="h-4 w-4" />
                  Chat on WhatsApp ({STUDIO_BRAND.whatsappDisplay})
                </a>
              </div>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      <main id="top">
        {/* Hero Section — Balanced 2-Column Split + 4-Card Bento Strip below */}
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:px-8 lg:pt-20">
          <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="flex flex-col justify-center lg:col-span-6">
              <p className="text-xs font-semibold text-[#60A5FA]">
                {STUDIO_BRAND.name} · {STUDIO_BRAND.whatsappDisplay}
              </p>
              <h1
                className="mt-4 text-4xl font-extrabold leading-[1.08] tracking-tight text-[#F3F6FB] sm:text-5xl lg:text-[54px]"
                style={{ textWrap: 'balance' }}
              >
                Premium Creative Designs &amp;{' '}
                <span className="accent-gradient-text">Digital Services</span>
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-[#C3CDDC] sm:text-lg">
                {STUDIO_BRAND.subtitle} Order custom logos, wedding monograms, social media kits, business cards, Urdu &amp; English typing, or modern websites with instant WhatsApp verification.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <a
                  href="#services"
                  className="accent-gradient-bg inline-flex h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold shadow-lg whitespace-nowrap transition-transform active:scale-[0.98]"
                >
                  Explore Services &amp; Order
                  <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  href={buildWhatsAppInquiryUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#EF4444]/45 bg-[#0B1018]/85 px-6 text-sm font-semibold text-[#FCA5A5] whitespace-nowrap transition-colors hover:border-[#F87171] hover:bg-[#EF4444]/15"
                >
                  <MessageCircle className="h-4 w-4 text-[#F87171]" />
                  Order on WhatsApp
                </a>
              </div>
            </div>

            <div className="relative lg:col-span-6">
              <div className="glass-surface relative h-72 w-full overflow-hidden rounded-2xl border-[#3B82F6]/35 sm:h-96 lg:h-full lg:min-h-[380px]">
                <img
                  src={heroBlueRedImg}
                  alt="HIRA ULFAT STUDIO black, blue, and red brand design showcase"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#05070B]/92 via-[#05070B]/22 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 p-5 sm:p-6">
                  <p className="font-urdu text-base leading-[2.2] text-[#93C5FD] sm:text-lg" dir="rtl">
                    خوبصورت ڈیزائن، پروفیشنل پہچان
                  </p>
                  <p className="text-xs font-medium text-[#CBD5E1]">
                    Custom Brand Identity · Print &amp; Digital Ready
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4 Bento Highlight Cards */}
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:mt-10 lg:grid-cols-4">
            {[
              { icon: LayoutGrid, label: '8 Core Services', detail: 'Logos, print, typing & websites' },
              { icon: Crown, label: 'Starting ₨ 500', detail: 'Transparent PKR package pricing' },
              { icon: ImagePlus, label: 'Sample Pic Upload', detail: 'Attach inspiration up to 3 MB' },
              { icon: ShieldCheck, label: 'WhatsApp Verified Orders', detail: '6-digit OTP & instant ID' },
            ].map((item, idx) => {
              const Icon = item.icon;
              const isRed = idx % 2 === 1;
              return (
                <div
                  key={item.label}
                  className={`glass-surface flex items-start gap-3.5 rounded-2xl p-5 transition-colors ${
                    isRed ? 'hover:border-[#EF4444]/50' : 'hover:border-[#60A5FA]/50'
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                      isRed
                        ? 'border-[#EF4444]/35 bg-[#EF4444]/12 text-[#F87171]'
                        : 'border-[#3B82F6]/35 bg-[#3B82F6]/12 text-[#60A5FA]'
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-[#F3F6FB]">{item.label}</h2>
                    <p className="mt-0.5 text-xs text-[#C3CDDC]">{item.detail}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Filterable Products & Services Grid */}
        <section id="services" className="scroll-mt-20 border-t border-[#3B82F6]/15 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
              <div>
                <p className="text-xs font-semibold text-[#60A5FA]">01. Studio Catalog</p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#F3F6FB] sm:text-3xl">
                  Design Packages &amp; Digital Services
                </h2>
                <p className="mt-2 max-w-xl text-sm text-[#C3CDDC]">
                  Choose a package below and click Order Now to submit your project details.
                </p>
              </div>

              {/* Interactive Category Filter Segmented Controls */}
              <div
                role="tablist"
                aria-label="Filter services by category"
                className="flex flex-wrap gap-1.5 rounded-xl border border-[#3B82F6]/22 bg-[#0B1018]/90 p-1.5"
              >
                {CATEGORY_FILTERS.map((category) => {
                  const active = activeCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveCategory(category)}
                      className={`h-9 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'accent-gradient-bg shadow-sm'
                          : 'text-[#C3CDDC] hover:bg-white/5 hover:text-[#93C5FD]'
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {filteredServices.map((service) => {
                const Icon = SERVICE_ICONS[service.id] || Layers;
                return (
                  <motion.article
                    layout
                    key={service.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className="glass-surface flex flex-col rounded-2xl p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#EF4444]/50"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#3B82F6]/35 bg-[#3B82F6]/12 text-[#60A5FA]">
                        <Icon className="h-5 w-5" />
                      </div>
                      <p
                        className={`text-right text-xs font-semibold ${
                          service.badge ? 'text-[#F87171]' : 'text-[#60A5FA]'
                        }`}
                      >
                        {service.badge ? service.badge : service.category}
                      </p>
                    </div>

                    <div className="mt-4">
                      <h3 className="text-lg font-bold tracking-tight text-[#F3F6FB]">
                        {service.name}
                      </h3>
                      <p
                        className={`mt-1 accent-gradient-text font-bold ${
                          service.price !== null
                            ? 'font-mono text-xl tabular-nums'
                            : 'text-lg tracking-tight'
                        }`}
                      >
                        {service.priceLabel}
                      </p>
                      <p className="mt-2 text-xs leading-relaxed text-[#C3CDDC]">
                        {service.shortDesc}
                      </p>
                    </div>

                    <ul className="mt-4 flex-1 space-y-2 border-t border-[#3B82F6]/15 pt-4 text-xs text-[#DCE4F0]">
                      {service.features.map((feat) => (
                        <li key={feat} className="flex items-center gap-2">
                          <Check className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-5">
                      <button
                        type="button"
                        onClick={() => openOrderFor(service)}
                        className="accent-gradient-bg inline-flex h-11 w-full items-center justify-center rounded-xl px-4 text-xs font-bold whitespace-nowrap transition-transform active:scale-[0.98]"
                      >
                        Order Now
                      </button>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          </div>
        </section>

        {/* How Ordering Works — 3-Step Visual Bento */}
        <section id="how-it-works" className="scroll-mt-20 border-t border-[#3B82F6]/15 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#60A5FA]">02. Simple Process</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#F3F6FB] sm:text-3xl">
                How Ordering Works
              </h2>
              <p className="mt-2 text-sm text-[#C3CDDC]">
                Three quick steps from idea to verified studio booking.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
              {[
                {
                  num: '01',
                  title: 'Choose Your Package',
                  desc: 'Select any logo, couple monogram, social media kit, business card, typing, or website creation package from our catalog.',
                },
                {
                  num: '02',
                  title: 'Share Brand Details',
                  desc: 'Enter your brand name, tagline, preferred style, optional sample reference image, WhatsApp number, and Gmail address.',
                },
                {
                  num: '03',
                  title: 'Confirm With WhatsApp OTP',
                  desc: 'Verify the 6-digit OTP sent to your WhatsApp to receive your Order ID. Orders placed directly in WhatsApp chat skip OTP and save immediately.',
                },
              ].map((item) => (
                <div key={item.num} className="glass-surface rounded-2xl p-6">
                  <span className="font-mono text-2xl font-bold accent-gradient-text tabular-nums">
                    {item.num}
                  </span>
                  <h3 className="mt-3 text-lg font-bold text-[#F3F6FB]">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#C3CDDC]">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Sample Showcase Gallery */}
        <section id="portfolio" className="scroll-mt-20 border-t border-[#3B82F6]/15 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#60A5FA]">03. Selected Craft</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#F3F6FB] sm:text-3xl">
                Sample Showcase Gallery
              </h2>
              <p className="mt-2 text-sm text-[#C3CDDC]">
                Explore representative brand identities, wedding monograms, social kits, print cards, and dark-mode websites.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
              {PORTFOLIO_ITEMS.map((item) => {
                if (item.isTypographic) {
                  return (
                    <div
                      key={item.id}
                      className="glass-surface flex flex-col justify-between rounded-2xl p-6"
                    >
                      <div>
                        <p className="text-xs font-medium text-[#60A5FA]">{item.category}</p>
                        <h3 className="mt-1 text-lg font-bold text-[#F3F6FB]">{item.title}</h3>
                        <p className="mt-2 text-xs leading-relaxed text-[#C3CDDC]">
                          {item.description}
                        </p>
                      </div>
                      <div
                        className="mt-6 rounded-xl border border-[#3B82F6]/25 bg-[#05070B]/80 px-4 py-6 text-center"
                        dir="rtl"
                      >
                        <p className="font-urdu text-2xl leading-[2.2] pb-1 accent-gradient-text">
                          حرا الفت اسٹوڈیو
                        </p>
                        <p className="mt-2 text-xs text-[#8B98AC]" dir="ltr">
                          InPage · Unicode · Word / PDF
                        </p>
                      </div>
                    </div>
                  );
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      item.imageUrl &&
                      setLightboxItem({
                        title: item.title,
                        subtitle: `${item.category} · ${item.description}`,
                        imageUrl: item.imageUrl,
                      })
                    }
                    className={`glass-surface group relative overflow-hidden rounded-2xl text-left transition-colors hover:border-[#60A5FA]/50 ${
                      item.span || ''
                    }`}
                  >
                    <div className="relative h-64 w-full overflow-hidden sm:h-72">
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#05070B]/92 via-[#05070B]/30 to-transparent" />
                      <div className="absolute inset-x-0 bottom-0 p-5">
                        <p className="text-xs font-medium text-[#60A5FA]">{item.category}</p>
                        <h3 className="mt-1 text-lg font-bold text-[#F3F6FB]">{item.title}</h3>
                        <p className="mt-1 text-xs text-[#C3CDDC]">{item.description}</p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* FAQ Accordion */}
        <section id="faq" className="scroll-mt-20 border-t border-[#3B82F6]/15 py-16 sm:py-20">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <div className="text-center">
              <p className="text-xs font-semibold text-[#60A5FA]">04. Questions &amp; Answers</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#F3F6FB] sm:text-3xl">
                Frequently Asked Questions
              </h2>
            </div>

            <div className="mt-10 space-y-3">
              {FAQ_ITEMS.map((faq, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div key={faq.q} className="glass-surface overflow-hidden rounded-2xl">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIndex(isOpen ? -1 : idx)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-[#F3F6FB] transition-colors hover:text-[#93C5FD] sm:px-6 sm:text-base"
                    >
                      <span>{faq.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[#60A5FA] transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.18 }}
                          className="overflow-hidden"
                        >
                          <p className="border-t border-[#3B82F6]/15 px-5 py-4 text-sm leading-relaxed text-[#C3CDDC] sm:px-6">
                            {faq.a}
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Contact Banner */}
        <section className="mx-auto max-w-6xl px-4 pb-20 pt-4 sm:px-6 lg:px-8">
          <div className="glass-surface flex flex-col items-start justify-between gap-6 rounded-3xl px-6 py-10 sm:px-10 md:flex-row md:items-center">
            <div className="max-w-xl">
              <p className="text-xs font-semibold text-[#60A5FA]">Ready to Start?</p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#F3F6FB] sm:text-3xl">
                Let’s Work Together
              </h2>
              <p className="mt-2 text-sm text-[#C3CDDC]">
                Have a custom logo, wedding monogram, typing project, or business website in mind? Message us directly on WhatsApp or start an order now.
              </p>
            </div>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <button
                type="button"
                onClick={() => openOrderFor(SERVICES_CATALOG[1])}
                className="accent-gradient-bg inline-flex h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold whitespace-nowrap"
              >
                Start an Order
                <ArrowRight className="h-4 w-4" />
              </button>
              <a
                href={STUDIO_BRAND.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#3B82F6]/35 bg-black/45 px-6 text-sm font-semibold text-[#93C5FD] whitespace-nowrap transition-colors hover:bg-[#3B82F6]/12"
              >
                <MessageCircle className="h-4 w-4" />
                {STUDIO_BRAND.whatsappDisplay}
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer — strictly ZERO /admin links anywhere */}
      <footer className="border-t border-[#3B82F6]/18 bg-[#05070B] py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:px-6 md:flex-row md:items-center lg:px-8">
          <div className="flex items-center gap-3">
            <StudioLogo size={32} />
            <div>
              <p className="text-sm font-bold text-[#F3F6FB]">{STUDIO_BRAND.name}</p>
              <p className="text-xs text-[#8B98AC]">{STUDIO_BRAND.copyright}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-[#C3CDDC]">
            <a href="#services" className="transition-colors hover:text-[#93C5FD]">
              Services
            </a>
            <a href="#how-it-works" className="transition-colors hover:text-[#93C5FD]">
              How It Works
            </a>
            <a href="#portfolio" className="transition-colors hover:text-[#93C5FD]">
              Portfolio
            </a>
            <a href="#faq" className="transition-colors hover:text-[#93C5FD]">
              FAQ
            </a>
            <a
              href={STUDIO_BRAND.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-[#60A5FA] transition-colors hover:text-[#93C5FD]"
            >
              {STUDIO_BRAND.whatsappDisplay}
            </a>
          </div>
        </div>
      </footer>

      <OrderModal
        isOpen={orderModalOpen}
        initialService={selectedService}
        onClose={() => setOrderModalOpen(false)}
        onToast={onToast}
      />

      <GalleryLightbox item={lightboxItem} onClose={() => setLightboxItem(null)} />
    </div>
  );
}
