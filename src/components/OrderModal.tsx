import { ChangeEvent, ClipboardEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  SERVICES_CATALOG,
  STUDIO_BRAND,
  type ServiceItem,
  type StoredOrder,
} from '../../shared/catalog';
import {
  buildOrderConfirmationWhatsAppUrl,
  formatCountdown,
  getServiceById,
  normalizeWhatsAppNumber,
  validateOrderStep1,
  type OrderStep1Draft,
} from '../utils/studio';

interface OrderModalProps {
  isOpen: boolean;
  initialService: ServiceItem | null;
  onClose: () => void;
  onToast: (message: string, kind?: 'success' | 'error') => void;
}

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const ALLOWED_MIME = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];

export function OrderModal({ isOpen, initialService, onClose, onToast }: OrderModalProps) {
  const defaultService = initialService || SERVICES_CATALOG[0];

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [draft, setDraft] = useState<OrderStep1Draft>({
    productId: defaultService.id,
    designStyle: defaultService.styleOptions[0],
    brandName: '',
    brandTitle: '',
    projectDetails: '',
    sampleImage: null,
    sampleFileName: null,
    customerName: '',
    whatsapp: '',
    email: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');
  const [botOfflineFallback, setBotOfflineFallback] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Step 2: OTP state
  const [otpDigits, setOtpDigits] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState('');
  const [expiresInSec, setExpiresInSec] = useState(300);
  const [resendCooldownSec, setResendCooldownSec] = useState(60);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);

  // Step 3: Confirmed order
  const [confirmedOrder, setConfirmedOrder] = useState<StoredOrder | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedService = useMemo(() => getServiceById(draft.productId), [draft.productId]);

  useEffect(() => {
    if (!isOpen) return;
    const svc = initialService || SERVICES_CATALOG[0];
    setStep(1);
    setErrors({});
    setSubmitError('');
    setBotOfflineFallback(false);
    setOtpDigits('');
    setConfirmedOrder(null);
    setDraft({
      productId: svc.id,
      designStyle: svc.styleOptions[0],
      brandName: '',
      brandTitle: '',
      projectDetails: '',
      sampleImage: null,
      sampleFileName: null,
      customerName: '',
      whatsapp: '',
      email: '',
    });
  }, [isOpen, initialService]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || step !== 2) return;
    const timer = window.setInterval(() => {
      setExpiresInSec((s) => (s > 0 ? s - 1 : 0));
      setResendCooldownSec((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, step]);

  const handleServiceChange = (newId: string) => {
    const nextSvc = getServiceById(newId);
    setDraft((prev) => ({
      ...prev,
      productId: nextSvc.id,
      designStyle: nextSvc.styleOptions[0] || '',
    }));
    setErrors((prev) => ({ ...prev, productId: '', designStyle: '' }));
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_MIME.includes(file.type)) {
      setErrors((prev) => ({
        ...prev,
        sampleImage: 'Upload a PNG, JPG, or WEBP image only.',
      }));
      e.target.value = '';
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setErrors((prev) => ({
        ...prev,
        sampleImage: 'Image must be 3 MB or smaller.',
      }));
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDraft((prev) => ({
          ...prev,
          sampleImage: reader.result as string,
          sampleFileName: file.name,
        }));
        setErrors((prev) => ({ ...prev, sampleImage: '' }));
      }
    };
    reader.readAsDataURL(file);
  };

  const removeSampleImage = () => {
    setDraft((prev) => ({ ...prev, sampleImage: null, sampleFileName: null }));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const requestOtp = async () => {
    const phone = normalizeWhatsAppNumber(draft.whatsapp);
    const response = await fetch('/api/orders/request-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: selectedService.id,
        productName: selectedService.name,
        price: selectedService.price,
        priceLabel: selectedService.priceLabel,
        designStyle: draft.designStyle,
        brandName: draft.brandName.trim(),
        brandTitle: draft.brandTitle.trim(),
        projectDetails: draft.projectDetails.trim(),
        sampleImage: draft.sampleImage,
        sampleFileName: draft.sampleFileName,
        customerName: draft.customerName.trim(),
        whatsapp: phone,
        email: draft.email.trim(),
      }),
    });
    const data = await response.json().catch(() => ({}));
    return { response, data, phone };
  };

  const handleStep1Submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setBotOfflineFallback(false);

    const validationErrors = validateOrderStep1(draft);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const { response, data, phone } = await requestOtp();
      if (!response.ok) {
        setSubmitError(data.error || 'Could not send OTP right now. Please try again.');
        if (response.status === 503 || data.code === 'BOT_OFFLINE' || data.code === 'RAILWAY_UNREACHABLE') {
          setBotOfflineFallback(true);
        }
        return;
      }
      setNormalizedPhone(phone);
      setOtpDigits('');
      setExpiresInSec(300);
      setResendCooldownSec(60);
      setStep(2);
      onToast('6-digit OTP sent to your WhatsApp.', 'success');
    } catch {
      setSubmitError('Network error while contacting the studio server. Please try again or order on WhatsApp.');
      setBotOfflineFallback(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldownSec > 0 || resending) return;
    setResending(true);
    setSubmitError('');
    try {
      const { response, data } = await requestOtp();
      if (!response.ok) {
        setSubmitError(data.error || 'Failed to resend OTP.');
        return;
      }
      setExpiresInSec(300);
      setResendCooldownSec(60);
      onToast('A fresh OTP code has been sent to your WhatsApp.', 'success');
    } catch {
      setSubmitError('Could not resend OTP right now.');
    } finally {
      setResending(false);
    }
  };

  const handleOtpPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted) {
      e.preventDefault();
      setOtpDigits(pasted);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    const cleanOtp = otpDigits.replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setSubmitError('Enter the exact 6-digit code sent to your WhatsApp.');
      return;
    }
    setVerifying(true);
    try {
      const response = await fetch('/api/orders/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          whatsapp: normalizedPhone,
          otp: cleanOtp,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.order) {
        setSubmitError(data.error || 'Verification failed. Please check the code.');
        return;
      }
      setConfirmedOrder(data.order);
      setStep(3);
      onToast(`Order ${data.order.id} confirmed!`, 'success');
    } catch {
      setSubmitError('Network error while verifying OTP. Please try again.');
    } finally {
      setVerifying(false);
    }
  };

  const directWhatsAppDraftUrl = useMemo(() => {
    const lines = [
      `Assalam-o-Alaikum ${STUDIO_BRAND.name},`,
      `I would like to place this order directly:`,
      `Service: ${selectedService.name} (${selectedService.priceLabel})`,
      `Style: ${draft.designStyle || 'Standard'}`,
      draft.brandName ? `Brand: ${draft.brandName}` : '',
      draft.brandTitle ? `Tagline: ${draft.brandTitle}` : '',
      draft.projectDetails ? `Details: ${draft.projectDetails}` : '',
      draft.customerName ? `Name: ${draft.customerName}` : '',
      draft.whatsapp ? `WhatsApp: +${normalizeWhatsAppNumber(draft.whatsapp)}` : '',
      draft.email ? `Email: ${draft.email}` : '',
    ].filter(Boolean);
    return `${STUDIO_BRAND.whatsappUrl}?text=${encodeURIComponent(lines.join('\n'))}`;
  }, [selectedService, draft]);

  const phonePreview = normalizeWhatsAppNumber(draft.whatsapp);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Place an Order"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 backdrop-blur-md sm:items-center sm:p-4"
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="glass-surface relative flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#3B82F6]/20 px-5 py-4 sm:px-6">
              <div>
                <p className="text-xs font-medium text-[#60A5FA]">
                  Step {step} of 3 · {step === 1 ? 'Order Details' : step === 2 ? 'WhatsApp OTP' : 'Confirmed'}
                </p>
                <h2 className="mt-1 text-lg font-bold tracking-tight text-[#F3F6FB] sm:text-xl">
                  {step === 1
                    ? 'Order Creative Service'
                    : step === 2
                    ? 'Verify Your WhatsApp'
                    : 'Order Confirmed'}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close order modal"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#3B82F6]/25 bg-black/40 text-[#60A5FA] transition-colors hover:bg-[#3B82F6]/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Step progress hairline */}
            <div className="grid grid-cols-3 gap-1 bg-black/50 px-5 py-2 sm:px-6">
              {[1, 2, 3].map((s) => (
                <div
                  key={s}
                  className={`h-1 rounded-full transition-colors ${
                    step >= s ? 'accent-gradient-bg' : 'bg-white/10'
                  }`}
                />
              ))}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
              {step === 1 && (
                <form onSubmit={handleStep1Submit} noValidate className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="order-service" className="mb-1.5 block text-xs font-medium text-[#C3CDDC]">
                        Service / Package *
                      </label>
                      <select
                        id="order-service"
                        value={draft.productId}
                        onChange={(e) => handleServiceChange(e.target.value)}
                        className="studio-input h-11 w-full rounded-xl px-3.5 text-sm"
                      >
                        {SERVICES_CATALOG.map((svc) => (
                          <option key={svc.id} value={svc.id}>
                            {svc.name} — {svc.priceLabel}
                          </option>
                        ))}
                      </select>
                      {errors.productId && <p className="mt-1 text-xs text-red-400">{errors.productId}</p>}
                    </div>

                    <div>
                      <label htmlFor="order-style" className="mb-1.5 block text-xs font-medium text-[#C3CDDC]">
                        Design Style / Type *
                      </label>
                      <select
                        id="order-style"
                        value={draft.designStyle}
                        onChange={(e) => {
                          setDraft((prev) => ({ ...prev, designStyle: e.target.value }));
                          setErrors((prev) => ({ ...prev, designStyle: '' }));
                        }}
                        className="studio-input h-11 w-full rounded-xl px-3.5 text-sm"
                      >
                        {selectedService.styleOptions.map((style) => (
                          <option key={style} value={style}>
                            {style}
                          </option>
                        ))}
                      </select>
                      {errors.designStyle && <p className="mt-1 text-xs text-red-400">{errors.designStyle}</p>}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="order-brand" className="mb-1.5 block text-xs font-medium text-[#C3CDDC]">
                        Brand / Logo / Website Name *
                      </label>
                      <input
                        id="order-brand"
                        type="text"
                        placeholder="e.g. Noor Boutique"
                        value={draft.brandName}
                        onChange={(e) => {
                          setDraft((prev) => ({ ...prev, brandName: e.target.value }));
                          setErrors((prev) => ({ ...prev, brandName: '' }));
                        }}
                        className="studio-input h-11 w-full rounded-xl px-3.5 text-sm"
                      />
                      {errors.brandName && <p className="mt-1 text-xs text-red-400">{errors.brandName}</p>}
                    </div>

                    <div>
                      <label htmlFor="order-tagline" className="mb-1.5 block text-xs font-medium text-[#C3CDDC]">
                        Logo Title / Tagline (Optional)
                      </label>
                      <input
                        id="order-tagline"
                        type="text"
                        placeholder="e.g. Crafted with Elegance"
                        value={draft.brandTitle}
                        onChange={(e) => setDraft((prev) => ({ ...prev, brandTitle: e.target.value }))}
                        className="studio-input h-11 w-full rounded-xl px-3.5 text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="order-details" className="mb-1.5 block text-xs font-medium text-[#C3CDDC]">
                      Design Details / Requirements
                    </label>
                    <textarea
                      id="order-details"
                      rows={3}
                      placeholder="Preferred colors, fonts, Urdu/English text, page count, or special notes..."
                      value={draft.projectDetails}
                      onChange={(e) => setDraft((prev) => ({ ...prev, projectDetails: e.target.value }))}
                      className="studio-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  {/* Sample Image Upload */}
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-[#C3CDDC]">
                      Sample Reference Image (Optional · PNG/JPG/WEBP, max 3 MB)
                    </span>
                    {!draft.sampleImage ? (
                      <div className="flex flex-wrap items-center gap-3">
                        <input
                          ref={fileInputRef}
                          id="order-sample-file"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleFileChange}
                          className="sr-only"
                        />
                        <label
                          htmlFor="order-sample-file"
                          className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#3B82F6]/40 bg-black/35 px-4 text-sm font-medium text-[#60A5FA] transition-colors hover:border-[#60A5FA] hover:bg-[#3B82F6]/10"
                        >
                          <Upload className="h-4 w-4" />
                          Choose Reference Image
                        </label>
                        <span className="text-xs text-[#8B98AC]">No file chosen</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3 rounded-xl border border-[#3B82F6]/30 bg-black/45 p-2.5">
                        <img
                          src={draft.sampleImage}
                          alt="Uploaded sample reference"
                          className="h-14 w-14 rounded-lg object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-[#F3F6FB]">
                            {draft.sampleFileName || 'Sample reference'}
                          </p>
                          <p className="text-xs text-[#8B98AC]">Attached to your order</p>
                        </div>
                        <button
                          type="button"
                          onClick={removeSampleImage}
                          aria-label="Remove sample image"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-500/30 bg-red-500/10 text-red-300 transition-colors hover:bg-red-500/20"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                    {errors.sampleImage && <p className="mt-1 text-xs text-red-400">{errors.sampleImage}</p>}
                  </div>

                  <div className="h-px bg-[#3B82F6]/15" />

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="order-customer-name" className="mb-1.5 block text-xs font-medium text-[#C3CDDC]">
                        Your Full Name *
                      </label>
                      <input
                        id="order-customer-name"
                        type="text"
                        placeholder="e.g. Ayesha Khan"
                        value={draft.customerName}
                        onChange={(e) => {
                          setDraft((prev) => ({ ...prev, customerName: e.target.value }));
                          setErrors((prev) => ({ ...prev, customerName: '' }));
                        }}
                        className="studio-input h-11 w-full rounded-xl px-3.5 text-sm"
                      />
                      {errors.customerName && <p className="mt-1 text-xs text-red-400">{errors.customerName}</p>}
                    </div>

                    <div>
                      <label htmlFor="order-whatsapp" className="mb-1.5 block text-xs font-medium text-[#C3CDDC]">
                        WhatsApp Number *
                      </label>
                      <input
                        id="order-whatsapp"
                        type="tel"
                        placeholder="0304 4541401"
                        value={draft.whatsapp}
                        onChange={(e) => {
                          setDraft((prev) => ({ ...prev, whatsapp: e.target.value }));
                          setErrors((prev) => ({ ...prev, whatsapp: '' }));
                        }}
                        className="studio-input h-11 w-full rounded-xl px-3.5 font-mono text-sm"
                      />
                      {phonePreview.length >= 10 && !errors.whatsapp && (
                        <p className="mt-1 font-mono text-[11px] text-[#8B98AC]">
                          Normalized: +{phonePreview}
                        </p>
                      )}
                      {errors.whatsapp && <p className="mt-1 text-xs text-red-400">{errors.whatsapp}</p>}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="order-email" className="mb-1.5 block text-xs font-medium text-[#C3CDDC]">
                      Gmail / Email Address *
                    </label>
                    <input
                      id="order-email"
                      type="email"
                      placeholder="yourname@gmail.com"
                      value={draft.email}
                      onChange={(e) => {
                        setDraft((prev) => ({ ...prev, email: e.target.value }));
                        setErrors((prev) => ({ ...prev, email: '' }));
                      }}
                      className="studio-input h-11 w-full rounded-xl px-3.5 text-sm"
                    />
                    {errors.email && <p className="mt-1 text-xs text-red-400">{errors.email}</p>}
                  </div>

                  {submitError && (
                    <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-sm text-amber-100">
                      <div className="flex items-start gap-2.5">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                        <div className="space-y-2">
                          <p>{submitError}</p>
                          {botOfflineFallback && (
                            <a
                              href={directWhatsAppDraftUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#25D366]/15 px-3.5 text-xs font-semibold text-[#7CF0A8] ring-1 ring-[#25D366]/40 transition-colors hover:bg-[#25D366]/25"
                            >
                              <MessageCircle className="h-4 w-4" />
                              Send This Order Directly on WhatsApp
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col gap-2.5 pt-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="font-mono text-sm font-semibold text-[#93C5FD]">
                      Total: {selectedService.priceLabel}
                    </p>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="accent-gradient-bg inline-flex h-12 items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold shadow-lg transition-transform active:scale-[0.99] disabled:opacity-60 whitespace-nowrap"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Sending OTP...
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="h-4 w-4" />
                          Order Now &amp; Send WhatsApp OTP
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}

              {step === 2 && (
                <form onSubmit={handleVerifyOtp} className="space-y-5 py-2">
                  <div className="rounded-xl border border-[#3B82F6]/25 bg-black/40 p-4 text-sm text-[#C3CDDC]">
                    <p>
                      We sent a 6-digit verification code to{' '}
                      <span className="font-mono font-semibold text-[#93C5FD]">+{normalizedPhone}</span>.
                    </p>
                    <p className="mt-1.5 font-mono text-xs text-[#8B98AC]">
                      Expires in {formatCountdown(expiresInSec)}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="otp-code-input" className="mb-2 block text-xs font-medium text-[#C3CDDC]">
                      Enter 6-Digit WhatsApp OTP
                    </label>
                    <input
                      id="otp-code-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="••••••"
                      value={otpDigits}
                      onPaste={handleOtpPaste}
                      onChange={(e) => {
                        setOtpDigits(e.target.value.replace(/\D/g, '').slice(0, 6));
                        setSubmitError('');
                      }}
                      className="studio-input h-14 w-full rounded-xl px-4 text-center font-mono text-2xl font-bold tracking-[0.55em] text-[#93C5FD]"
                    />
                  </div>

                  {submitError && (
                    <div className="flex items-start gap-2 rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-sm text-red-200">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setStep(1);
                        setSubmitError('');
                      }}
                      className="inline-flex h-10 items-center gap-1.5 text-xs font-medium text-[#C3CDDC] transition-colors hover:text-[#93C5FD]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Edit Order Details
                    </button>
                    <button
                      type="button"
                      disabled={resendCooldownSec > 0 || resending}
                      onClick={handleResendOtp}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#3B82F6]/30 bg-black/40 px-3 text-xs font-medium text-[#60A5FA] transition-colors hover:bg-[#3B82F6]/12 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} />
                      {resendCooldownSec > 0 ? `Resend in ${resendCooldownSec}s` : 'Resend OTP'}
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={verifying || otpDigits.length !== 6}
                    className="accent-gradient-bg inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl px-6 text-sm font-bold disabled:opacity-50"
                  >
                    {verifying ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Verifying...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        Verify &amp; Confirm Order
                      </>
                    )}
                  </button>
                </form>
              )}

              {step === 3 && confirmedOrder && (
                <div className="space-y-5 py-2 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#3B82F6]/40 bg-[#3B82F6]/12 text-[#93C5FD]">
                    <CheckCircle2 className="h-7 w-7" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[#7CF0A8]">WhatsApp OTP Verified</p>
                    <h3 className="mt-1 font-mono text-2xl font-bold accent-gradient-text">
                      {confirmedOrder.id}
                    </h3>
                    <p className="mt-1 text-sm text-[#C3CDDC]">
                      Thank you, {confirmedOrder.customerName}. Your order has been saved and our studio team has been notified.
                    </p>
                  </div>

                  <div className="space-y-2 rounded-xl border border-[#3B82F6]/22 bg-black/45 p-4 text-left text-sm">
                    <div className="flex justify-between gap-4">
                      <span className="text-[#8B98AC]">Service</span>
                      <span className="font-medium text-[#F3F6FB]">{confirmedOrder.productName}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-[#8B98AC]">Price</span>
                      <span className="font-mono font-semibold text-[#93C5FD]">{confirmedOrder.priceLabel}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-[#8B98AC]">Style</span>
                      <span className="text-[#F3F6FB]">{confirmedOrder.designStyle || 'Standard'}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-[#8B98AC]">Brand</span>
                      <span className="text-[#F3F6FB]">{confirmedOrder.brandName}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-[#8B98AC]">WhatsApp</span>
                      <span className="font-mono text-[#F3F6FB]">+{confirmedOrder.whatsapp}</span>
                    </div>
                    <div className="flex justify-between gap-4">
                      <span className="text-[#8B98AC]">Email</span>
                      <span className="truncate text-[#F3F6FB]">{confirmedOrder.email}</span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row">
                    <a
                      href={buildOrderConfirmationWhatsAppUrl(confirmedOrder)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="accent-gradient-bg inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Chat on WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={onClose}
                      className="inline-flex h-12 items-center justify-center rounded-xl border border-[#3B82F6]/30 bg-black/40 px-6 text-sm font-medium text-[#F3F6FB] transition-colors hover:bg-[#3B82F6]/12"
                    >
                      Done
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
