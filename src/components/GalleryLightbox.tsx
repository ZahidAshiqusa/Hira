import { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, X } from 'lucide-react';

export interface LightboxItem {
  title: string;
  subtitle?: string;
  imageUrl: string;
  downloadName?: string;
}

interface GalleryLightboxProps {
  item: LightboxItem | null;
  onClose: () => void;
}

export function GalleryLightbox({ item, onClose }: GalleryLightboxProps) {
  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={item.title}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/88 p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="glass-surface relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 border-b border-[#3B82F6]/20 px-5 py-3.5">
              <div className="min-w-0">
                <h3 className="truncate text-base font-semibold text-[#F3F6FB]">{item.title}</h3>
                {item.subtitle && (
                  <p className="truncate text-xs text-[#C3CDDC]">{item.subtitle}</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {item.downloadName && (
                  <a
                    href={item.imageUrl}
                    download={item.downloadName}
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#3B82F6]/35 bg-[#3B82F6]/12 px-3 text-xs font-medium text-[#93C5FD] transition-colors hover:bg-[#3B82F6]/22 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </a>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close lightbox"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#3B82F6]/25 bg-black/40 text-[#60A5FA] transition-colors hover:bg-[#3B82F6]/15"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex flex-1 items-center justify-center overflow-auto bg-[#04060A] p-4">
              <img
                src={item.imageUrl}
                alt={item.title}
                referrerPolicy="no-referrer"
                className="max-h-[72vh] w-auto max-w-full rounded-lg object-contain"
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
