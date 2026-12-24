import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import heroEmeraldImg from '../assets/images/hero_emerald_studio_1798029231544.jpg';
import showcaseEmLogo from '../assets/images/showcase_em_logo_1798029257101.jpg';
import showcaseEmCouple from '../assets/images/showcase_em_couple_1798029257637.jpg';
import showcaseEmSocial from '../assets/images/showcase_em_social_1798029277705.jpg';
import showcaseEmCards from '../assets/images/showcase_em_cards_1798029257802.jpg';
import showcaseEmWebsite from '../assets/images/showcase_em_website_1798029259105.jpg';
import bannerBasicLogo from '../assets/images/banner_basic_logo_1798105033529.jpg';
import bannerPremiumLogo from '../assets/images/banner_premium_logo_1798105034932.jpg';
import bannerCoupleLogo from '../assets/images/banner_couple_logo_1798105034152.jpg';
import bannerPostersBanners from '../assets/images/banner_posters_banners_1798105034583.jpg';
import bannerUrduTyping from '../assets/images/banner_urdu_typing_1798105035283.jpg';
import bannerWhatsappBot from '../assets/images/banner_whatsapp_bot_1798105036410.jpg';
import bannerImageRestoration from '../assets/images/banner_image_restoration_1798107234188.jpg';
import bannerImageEdit from '../assets/images/banner_image_edit_1798107236571.jpg';
import {
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  CreditCard,
  Crown,
  FileText,
  Globe,
  Heart,
  Layers,
  Megaphone,
  Menu,
  MessageCircle,
  Palette,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Wand2,
  X,
} from 'lucide-react';
import {
  CATEGORY_FILTERS,
  SERVICES_CATALOG,
  STUDIO_BRAND,
  type ProductCategory,
  type ServiceItem,
} from '../../shared/catalog';
import { filterServicesByCategory } from '../utils/studio';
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
  'image-restoration': Wand2,
  'image-edit': SlidersHorizontal,
  'urdu-english-typing': FileText,
  'business-websites': Globe,
  'whatsapp-bot': Bot,
};

interface ServiceBannerMeta {
  imageUrl: string;
  urduLine: string;
  alt: string;
}

const SERVICE_BANNERS: Record<string, ServiceBannerMeta> = {
  'basic-logo': {
    imageUrl: bannerBasicLogo,
    urduLine: 'اپنے نئے برانڈ کے لیے صاف ستھرا اور جدید لوگو بنوائیں',
    alt: 'Basic Logo minimalist obsidian brand mark banner',
  },
  'premium-logo': {
    imageUrl: bannerPremiumLogo,
    urduLine: 'پریمیم اور شاہانہ لوگو سے اپنے برانڈ کو منفرد پہچان دیں',
    alt: 'Premium Logo metallic gold and emerald crown emblem banner',
  },
  'couple-logos': {
    imageUrl: bannerCoupleLogo,
    urduLine: 'کپل کے لیے انتہائی جدید اور خوبصورت ڈیزائن بنوائیں',
    alt: 'Couple Logos royal wedding and nikah floral wax seal banner',
  },
  'social-media-design': {
    imageUrl: showcaseEmSocial,
    urduLine: 'سوشل میڈیا کے لیے دلکش پوسٹس اور بینرز بنوائیں',
    alt: 'Social Media Design posts, covers and profile branding banner',
  },
  'business-cards': {
    imageUrl: showcaseEmCards,
    urduLine: 'معیاری اور پرنٹ ریڈی بزنس کارڈز بنوائیں',
    alt: 'Business Cards print-ready dark charcoal and emerald banner',
  },
  'posters-banners': {
    imageUrl: bannerPostersBanners,
    urduLine: 'شاندار پروموشنل پوسٹرز اور بینرز بنوائیں',
    alt: 'Posters and Banners rolled matte print and flyer showcase banner',
  },
  'image-restoration': {
    imageUrl: bannerImageRestoration,
    urduLine: 'اپنی پرانی اور دھندلی تصویر کو ایچ ڈی کروائیں',
    alt: 'Image Restoration before and after blurry to sharp HD portrait banner with arrow',
  },
  'image-edit': {
    imageUrl: bannerImageEdit,
    urduLine: 'اپنی تصویر کو پروفیشنل انداز میں ایڈٹ کروائیں',
    alt: 'Image Edit before and after dull to studio retouched photo banner with arrow',
  },
  'urdu-english-typing': {
    imageUrl: bannerUrduTyping,
    urduLine: 'اردو اور انگلش کی درست ٹائپنگ کروائیں',
    alt: 'Urdu and English Typing editorial desk and fountain pen banner',
  },
  'business-websites': {
    imageUrl: showcaseEmWebsite,
    urduLine: 'اپنے کاروبار کی جدید ویب سائٹ بنوائیں',
    alt: 'Business Websites responsive dark-mode web showcase banner',
  },
  'whatsapp-bot': {
    imageUrl: bannerWhatsappBot,
    urduLine: 'اپنے نام کا اسمارٹ واٹس ایپ بوٹ بنوائیں',
    alt: 'WhatsApp Bot glowing emerald smartphone automation banner',
  },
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
    id: 'signature-brand-logos',
    title: 'Signature Brand Logos',
    category: 'Brand Identity',
    description: 'Geometric monograms with brushed emerald and silver foil accents on matte obsidian stock.',
    imageUrl: showcaseEmLogo,
    span: 'md:col-span-2',
  },
  {
    id: 'couple-monogram',
    title: 'Couple Monograms',
    category: 'Wedding & Nikah',
    description: 'Refined wedding and nikah crests styled in silver and deep emerald wax-seal accents.',
    imageUrl: showcaseEmCouple,
  },
  {
    id: 'social-media-kit',
    title: 'Social Media Kits',
    category: 'Digital Presence',
    description: 'Cohesive dark-mode Instagram posts, covers, highlights, and launch carousels.',
    imageUrl: showcaseEmSocial,
  },
  {
    id: 'business-cards',
    title: 'Business Cards',
    category: 'Print Ready',
    description: 'Double-sided matte charcoal cards with crisp emerald painted edges and QR code support.',
    imageUrl: showcaseEmCards,
  },
  {
    id: 'urdu-typography',
    title: 'Urdu & English Typing',
    category: 'Document Formatting',
    description: 'Clean Unicode, InPage, and Word/PDF formatting for books, forms, and CVs.',
    isTypographic: true,
  },
  {
    id: 'modern-websites',
    title: 'Modern Websites & Bots',
    category: 'Web & Automation',
    description: 'Mobile-first business websites (₨ 5,000) and custom WhatsApp automation bots (₨ 1,000).',
    imageUrl: showcaseEmWebsite,
    span: 'md:col-span-3',
  },
];

const FAQ_ITEMS = [
  {
    q: 'How long does it take to deliver a logo, website, or WhatsApp bot?',
    a: 'Basic and Premium logos are typically delivered within 24–48 hours. WhatsApp Bots (₨ 1,000) are configured quickly once you share your bot name and required features, and Business Websites (₨ 5,000) include a clear delivery timeline confirmed right after booking.',
  },
  {
    q: 'Are revisions included in logo packages?',
    a: 'Yes. Basic Logo (₨ 500) includes 1 revision, and Premium Logo (₨ 1,000) includes 3 refinements to make sure colors, typography, and layout match your brand.',
  },
  {
    q: 'What is included in the ₨ 5,000 Business Website package?',
    a: 'A clean mobile-friendly website customized for your business type, WhatsApp contact/order integration, modern responsive design, and clean SEO-ready structure. Share your preferred website type and pages when ordering.',
  },
  {
    q: 'What can the ₨ 1,000 WhatsApp Bot do?',
    a: 'Your custom-named WhatsApp Bot can handle auto-replies, interactive selector menus, customer order flows, or group controls. Just tell us the bot name and features you want in the order form.',
  },
  {
    q: 'Why do website orders ask for a 6-digit WhatsApp OTP?',
    a: 'OTP verification confirms your WhatsApp number is genuine so our team can deliver drafts, updates, and setup links securely without typos. Orders placed directly inside WhatsApp chat skip OTP automatically.',
  },
];

export function PublicStorefront({ onToast }: PublicStorefrontProps) {
  const [activeCategory, setActiveCategory] = useState<'All' | ProductCategory>('All');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [selectedService, setSelectedService] = useState<ServiceItem | null>(null);
  const [lightboxItem, setLightboxItem] = useState<LightboxItem | null>(null);
  const [openFaqIndex, setOpenFaqIndex] = useState<number>(0);
  const [failedBanners, setFailedBanners] = useState<Record<string, boolean>>({});

  const filteredServices = useMemo(
    () => filterServicesByCategory(SERVICES_CATALOG, activeCategory),
    [activeCategory]
  );

  const openOrderFor = (service: ServiceItem) => {
    setSelectedService(service);
    setOrderModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#090B0E] text-[#F4F6F8]">
      {/* Sticky Glass Header — strictly public links only */}
      <header className="glass-header sticky top-0 z-40">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#top"
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-sm font-bold tracking-tight text-[#F4F6F8] sm:text-base"
          >
            <StudioLogo size={32} />
            <span className="font-extrabold tracking-wide">
              <span className="text-[#F4F6F8]">HIRA ULFAT</span>{' '}
              <span className="text-[#34D399]">STUDIO</span>
            </span>
          </a>

          <nav aria-label="Primary navigation" className="hidden items-center gap-7 text-sm font-medium text-[#CBD5E1] md:flex">
            <a href="#services" className="whitespace-nowrap shrink-0 transition-colors hover:text-[#6EE7B7]">
              Services
            </a>
            <a href="#how-it-works" className="whitespace-nowrap shrink-0 transition-colors hover:text-[#6EE7B7]">
              How It Works
            </a>
            <a href="#portfolio" className="whitespace-nowrap shrink-0 transition-colors hover:text-[#6EE7B7]">
              Portfolio
            </a>
            <a href="#faq" className="whitespace-nowrap shrink-0 transition-colors hover:text-[#6EE7B7]">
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
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] text-[#CBD5E1] transition-colors hover:border-[#10B981]/50 hover:text-white md:hidden"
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
              className="overflow-hidden border-t border-white/10 bg-[#0C0F14]/95 px-4 pb-4 pt-3 backdrop-blur-xl md:hidden"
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
                    className="flex h-11 items-center rounded-lg px-3 text-sm font-medium text-[#F4F6F8] transition-colors hover:bg-[#10B981]/12"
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
        {/* Clean Image-Only Hero Banner — directly followed by catalog items */}
        <section aria-label="Studio showcase banner" className="mx-auto max-w-6xl px-4 pb-8 pt-6 sm:px-6 sm:pt-8 lg:px-8">
          <div className="glass-surface relative h-56 w-full overflow-hidden rounded-2xl border-white/12 sm:h-72 md:h-80 lg:h-[360px]">
            <img
              src={heroEmeraldImg}
              alt="HIRA ULFAT STUDIO custom brand identity, print and digital ready showcase banner"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090B0E]/92 via-[#090B0E]/20 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1 p-5 sm:p-7">
              <p className="font-urdu text-lg leading-[2.2] text-[#F4F6F8] sm:text-2xl" dir="rtl">
                خوبصورت ڈیزائن، پروفیشنل پہچان
              </p>
              <p className="text-xs font-medium tracking-wide text-[#CBD5E1] sm:text-sm">
                Custom Brand Identity · Print &amp; Digital Ready
              </p>
            </div>
          </div>
        </section>

        {/* Filterable Products & Services Grid — directly beneath hero banner */}
        <section id="services" className="scroll-mt-20 pb-16 pt-4 sm:pb-20 sm:pt-6">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
              <div>
                <p className="text-xs font-semibold text-[#34D399]">01. Studio Catalog</p>
                <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#F4F6F8] sm:text-3xl">
                  Design Packages &amp; Digital Services
                </h1>
                <p className="mt-2 max-w-xl text-sm text-[#CBD5E1]">
                  Choose any package below and click Order Now to send your project details.
                </p>
                <p className="mt-1 w-fit font-urdu text-sm leading-[2.2] text-[#94A3B8]" dir="rtl">
                  اپنا پسندیدہ پیکج منتخب کریں اور آرڈر ناؤ پر کلک کر کے تفصیلات بھیجیں۔
                </p>
              </div>

              {/* Interactive Category Filter Segmented Controls */}
              <div
                role="tablist"
                aria-label="Filter services by category"
                className="flex flex-nowrap gap-1 overflow-x-auto rounded-xl border border-white/10 bg-[#111419] p-1"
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
                      className={`h-9 rounded-lg px-3 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors sm:px-3.5 sm:text-xs ${
                        active
                          ? 'accent-gradient-bg'
                          : 'text-[#CBD5E1] hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {filteredServices.map((service) => {
                const Icon = SERVICE_ICONS[service.id] || Layers;
                const banner = SERVICE_BANNERS[service.id];
                const imageFailed = Boolean(failedBanners[service.id]);
                return (
                  <motion.article
                    layout
                    key={service.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                    className="glass-surface group flex flex-col overflow-hidden rounded-2xl transition-all duration-200 hover:-translate-y-0.5 hover:border-[#10B981]/50"
                  >
                    {/* 16:9 Service Banner with crisp Urdu Nastaliq overlay */}
                    <button
                      type="button"
                      onClick={() =>
                        banner &&
                        !imageFailed &&
                        setLightboxItem({
                          title: service.name,
                          subtitle: `${service.priceLabel} · ${banner.urduLine}`,
                          imageUrl: banner.imageUrl,
                          downloadName: `${service.id}-banner.jpg`,
                        })
                      }
                      aria-label={`Preview ${service.name} banner`}
                      className="relative aspect-[16/9] w-full overflow-hidden bg-gradient-to-br from-[#0E1714] via-[#111419] to-[#1A160C] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#34D399]"
                    >
                      {banner && !imageFailed ? (
                        <img
                          src={banner.imageUrl}
                          alt={banner.alt}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedBanners((prev) => ({ ...prev, [service.id]: true }))
                          }
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Icon className="h-10 w-10 text-[#34D399]/70" />
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090B0E]/96 via-[#090B0E]/42 to-transparent" />
                      {banner && (
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 px-3.5 pb-2.5 pt-8 text-right" dir="rtl">
                          <p className="font-urdu text-[13px] font-semibold leading-[2.0] text-[#F8FAFC] drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] sm:text-[13.5px]">
                            {banner.urduLine}
                          </p>
                        </div>
                      )}
                    </button>

                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                        <span>{service.category}</span>
                        {service.badge && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#FBBF24]">{service.badge}</span>
                          </>
                        )}
                      </div>

                      <div className="mt-2 flex items-baseline justify-between gap-3">
                        <h2 className="text-lg font-bold tracking-tight text-[#F4F6F8]">
                          {service.name}
                        </h2>
                        <p
                          className={`shrink-0 whitespace-nowrap font-bold ${
                            service.price !== null
                              ? 'font-mono text-base tabular-nums text-[#F4F6F8]'
                              : 'text-sm tracking-tight text-[#6EE7B7]'
                          }`}
                        >
                          {service.priceLabel}
                        </p>
                      </div>

                      <p className="mt-2 text-xs leading-relaxed text-[#CBD5E1]">
                        {service.shortDesc}
                      </p>

                      <ul className="mt-4 flex-1 space-y-1.5 border-t border-white/[0.08] pt-3.5 text-xs text-[#E2E8F0]">
                        {service.features.map((feat) => (
                          <li key={feat} className="flex items-center gap-2">
                            <Check className="h-3.5 w-3.5 shrink-0 text-[#34D399]" />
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
                    </div>
                  </motion.article>
                );
              })}
            </div>
          </div>
        </section>

        {/* How Ordering Works — 3-Step Visual Bento */}
        <section id="how-it-works" className="scroll-mt-20 border-t border-white/[0.08] py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#34D399]">02. Simple Process</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#F4F6F8] sm:text-3xl">
                How Ordering Works
              </h2>
              <p className="mt-2 text-sm text-[#CBD5E1]">
                Three simple steps from your idea to a confirmed studio order.
              </p>
              <p className="mt-1 w-fit font-urdu text-sm leading-[2.2] text-[#94A3B8]" dir="rtl">
                صرف تین آسان مراحل میں اپنا آرڈر مکمل اور کنفرم کریں۔
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
              {[
                {
                  num: 'Step 01',
                  icon: Layers,
                  isAmber: false,
                  title: 'Choose Your Package',
                  desc: 'Pick any logo, design, typing, Business Website (₨ 5,000), or WhatsApp Bot (₨ 1,000) package from our catalog.',
                },
                {
                  num: 'Step 02',
                  icon: FileText,
                  isAmber: true,
                  title: 'Share Project Details',
                  desc: 'Enter your logo, website, or bot name, title, tagline, requirements, WhatsApp number, and email address.',
                },
                {
                  num: 'Step 03',
                  icon: ShieldCheck,
                  isAmber: false,
                  title: 'Confirm With WhatsApp OTP',
                  desc: 'Verify the 6-digit OTP on WhatsApp to receive your Order ID. Your order goes straight to our studio team.',
                },
              ].map((item) => {
                const StepIcon = item.icon;
                return (
                  <div
                    key={item.num}
                    className="glass-surface relative overflow-hidden rounded-2xl p-6"
                  >
                    <div
                      className={`absolute inset-x-0 top-0 h-0.5 ${
                        item.isAmber ? 'bg-[#F59E0B]' : 'bg-[#10B981]'
                      }`}
                    />
                    <div className="flex items-center justify-between gap-3">
                      <span
                        className={`font-mono text-xs font-bold uppercase tracking-wider ${
                          item.isAmber ? 'text-[#FBBF24]' : 'text-[#34D399]'
                        }`}
                      >
                        {item.num}
                      </span>
                      <div
                        className={`flex h-9 w-9 items-center justify-center rounded-lg border ${
                          item.isAmber
                            ? 'border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#FBBF24]'
                            : 'border-[#10B981]/30 bg-[#10B981]/10 text-[#34D399]'
                        }`}
                      >
                        <StepIcon className="h-4 w-4" />
                      </div>
                    </div>
                    <h3 className="mt-4 text-lg font-bold text-[#F4F6F8]">{item.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#CBD5E1]">{item.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Sample Showcase Gallery */}
        <section id="portfolio" className="scroll-mt-20 border-t border-white/[0.08] py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#34D399]">03. Selected Craft</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#F4F6F8] sm:text-3xl">
                Sample Showcase Gallery
              </h2>
              <p className="mt-2 text-sm text-[#CBD5E1]">
                Tap any showcase card to preview our brand identities, wedding monograms, social kits, print cards, and websites.
              </p>
              <p className="mt-1 w-fit font-urdu text-sm leading-[2.2] text-[#94A3B8]" dir="rtl">
                ہمارے ڈیزائن اور ویب ورک کے نمونے دیکھنے کے لیے کسی بھی کارڈ پر کلک کریں۔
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
                        <p className="text-xs font-medium text-[#34D399]">{item.category}</p>
                        <h3 className="mt-1 text-lg font-bold text-[#F4F6F8]">{item.title}</h3>
                        <p className="mt-2 text-xs leading-relaxed text-[#CBD5E1]">
                          {item.description}
                        </p>
                      </div>
                      <div
                        className="mt-6 rounded-xl border border-white/10 bg-[#090B0E]/90 px-4 py-6 text-center"
                        dir="rtl"
                      >
                        <p className="font-urdu text-2xl leading-[2.2] pb-1 text-[#F4F6F8]">
                          حرا الفت اسٹوڈیو
                        </p>
                        <div className="mx-auto mt-1 h-0.5 w-20 rounded-full bg-gradient-to-r from-[#10B981] to-[#F59E0B]" />
                        <p className="mt-3 text-xs text-[#94A3B8]" dir="ltr">
                          InPage · Unicode · Word / PDF
                        </p>
                      </div>
                    </div>
                  );
                }

                const isWide = item.span === 'md:col-span-3';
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
                        downloadName: `${item.id}.jpg`,
                      })
                    }
                    className={`glass-surface group relative overflow-hidden rounded-2xl text-left transition-colors hover:border-[#10B981]/50 ${
                      item.span || ''
                    }`}
                  >
                    <div
                      className={`relative w-full overflow-hidden ${
                        isWide ? 'h-64 sm:h-80 lg:h-96' : 'h-64 sm:h-72'
                      }`}
                    >
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#090B0E]/95 via-[#090B0E]/32 to-transparent" />
                      <div className="absolute inset-x-0 bottom-0 p-5">
                        <p className="text-xs font-medium text-[#34D399]">{item.category}</p>
                        <h3 className="mt-1 text-lg font-bold text-[#F4F6F8]">{item.title}</h3>
                        <p className="mt-1 text-xs text-[#CBD5E1]">{item.description}</p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* FAQ Accordion */}
        <section id="faq" className="scroll-mt-20 border-t border-white/[0.08] py-16 sm:py-20">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <div className="text-center">
              <p className="text-xs font-semibold text-[#34D399]">04. Questions &amp; Answers</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#F4F6F8] sm:text-3xl">
                Frequently Asked Questions
              </h2>
              <p className="mt-1 font-urdu text-sm leading-[2.2] text-[#94A3B8]" dir="rtl">
                عام سوالات اور ان کے واضح جوابات۔
              </p>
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
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-[#F4F6F8] transition-colors hover:text-[#6EE7B7] sm:px-6 sm:text-base"
                    >
                      <span>{faq.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[#34D399] transition-transform duration-200 ${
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
                          <p className="border-t border-white/[0.08] px-5 py-4 text-sm leading-relaxed text-[#CBD5E1] sm:px-6">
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
              <p className="text-xs font-semibold text-[#34D399]">Ready to Start?</p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#F4F6F8] sm:text-3xl">
                Let’s Work Together
              </h2>
              <p className="mt-2 text-sm text-[#CBD5E1]">
                Have a custom logo, wedding monogram, Business Website (₨ 5,000), or WhatsApp Bot (₨ 1,000) in mind? Start an order or message us on WhatsApp.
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
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-6 text-sm font-semibold text-[#E2E8F0] whitespace-nowrap transition-colors hover:border-[#10B981]/50 hover:text-[#6EE7B7]"
              >
                <MessageCircle className="h-4 w-4 text-[#34D399]" />
                {STUDIO_BRAND.whatsappDisplay}
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer — strictly ZERO /admin links anywhere */}
      <footer className="border-t border-white/[0.08] bg-[#090B0E] py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:px-6 md:flex-row md:items-center lg:px-8">
          <div className="flex items-center gap-3">
            <StudioLogo size={32} />
            <div>
              <p className="text-sm font-bold text-[#F4F6F8]">{STUDIO_BRAND.name}</p>
              <p className="text-xs text-[#94A3B8]">{STUDIO_BRAND.copyright}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-[#CBD5E1]">
            <a href="#services" className="transition-colors hover:text-[#6EE7B7]">
              Services
            </a>
            <a href="#how-it-works" className="transition-colors hover:text-[#6EE7B7]">
              How It Works
            </a>
            <a href="#portfolio" className="transition-colors hover:text-[#6EE7B7]">
              Portfolio
            </a>
            <a href="#faq" className="transition-colors hover:text-[#6EE7B7]">
              FAQ
            </a>
            <a
              href={STUDIO_BRAND.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-[#34D399] transition-colors hover:text-[#6EE7B7]"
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
