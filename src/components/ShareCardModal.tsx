import { useEffect, useState } from 'react';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import type { PublicMessage } from '../types.ts';
import { renderStoryCardDataUrl } from '../utils/storyCardCanvas.ts';
import { useToast } from './Toast.tsx';

interface ShareCardModalProps {
  message: PublicMessage | null;
  onClose: () => void;
}

export function ShareCardModal({ message, onClose }: ShareCardModalProps) {
  const { showToast } = useToast();
  const [aspect, setAspect] = useState<'9:16' | '4:5'>('9:16');
  const [cardTheme, setCardTheme] = useState<'light' | 'dark'>('light');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!message) return;
    let active = true;
    renderStoryCardDataUrl({
      recipientName: message.recipientName,
      body: message.body,
      shortCode: message.shortCode,
      aspect,
      theme: cardTheme,
    })
      .then((url) => {
        if (active) setPreviewUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [message, aspect, cardTheme]);

  if (!message) return null;

  const shareUrl = `${window.location.origin}/${message.shortCode}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      showToast('تم نسخ الرابط المختصر');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('تعذر النسخ', 'error');
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `رسالة إلى ${message.recipientName} — حزمة`,
          text: message.body.slice(0, 100),
          url: shareUrl,
        });
      } catch {
        // User cancelled native share
      }
    } else {
      await handleCopy();
    }
  };

  const handleDownload = () => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = `hezma-${message.shortCode}-${aspect.replace(':', 'x')}.png`;
    link.click();
    showToast('تم تنزيل بطاقة المشاركة');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="مشاركة وتحميل بطاقة القصة"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white dark:bg-[#181214] border border-[#EAE4E0] dark:border-[#2D2125] rounded-2xl w-full max-w-2xl p-5 sm:p-7 shadow-xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#1A1416] dark:text-[#F5F1ED]">
              مشاركة البطاقة
            </h2>
            <p className="text-xs text-[#6B5E62] dark:text-[#A9989E]">
              جهّز بطاقة احترافية لقصص إنستغرام وسناب شات أو لمنصات التواصل.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة المشاركة"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#6B5E62] dark:text-[#A9989E] hover:bg-[#FAF9F6] dark:hover:bg-[#241A1D]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          {/* Preview Image */}
          <div className="rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#120D0F] p-3 flex items-center justify-center">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt={`بطاقة رسالة إلى ${message.recipientName}`}
                className="max-h-[360px] w-auto rounded-lg shadow-sm"
              />
            ) : (
              <div className="h-[300px] w-full flex items-center justify-center text-xs text-[#6B5E62]">
                جارٍ تجهيز المعاينة...
              </div>
            )}
          </div>

          {/* Controls */}
          <div className="space-y-4">
            <div>
              <span className="block text-xs font-semibold text-[#6B5E62] dark:text-[#A9989E] mb-2">
                الأبعاد
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAspect('9:16')}
                  className={`min-h-[40px] rounded-xl border text-xs font-semibold cursor-pointer ${
                    aspect === '9:16'
                      ? 'bg-[#791C2E] dark:bg-[#B5334C] text-white border-transparent'
                      : 'border-[#EAE4E0] dark:border-[#2D2125] text-[#1A1416] dark:text-[#F5F1ED]'
                  }`}
                >
                  قصة (9:16)
                </button>
                <button
                  type="button"
                  onClick={() => setAspect('4:5')}
                  className={`min-h-[40px] rounded-xl border text-xs font-semibold cursor-pointer ${
                    aspect === '4:5'
                      ? 'bg-[#791C2E] dark:bg-[#B5334C] text-white border-transparent'
                      : 'border-[#EAE4E0] dark:border-[#2D2125] text-[#1A1416] dark:text-[#F5F1ED]'
                  }`}
                >
                  منشور (4:5)
                </button>
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-[#6B5E62] dark:text-[#A9989E] mb-2">
                مظهر البطاقة
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCardTheme('light')}
                  className={`min-h-[40px] rounded-xl border text-xs font-semibold cursor-pointer ${
                    cardTheme === 'light'
                      ? 'bg-[#791C2E] dark:bg-[#B5334C] text-white border-transparent'
                      : 'border-[#EAE4E0] dark:border-[#2D2125] text-[#1A1416] dark:text-[#F5F1ED]'
                  }`}
                >
                  فاتح (عنابي)
                </button>
                <button
                  type="button"
                  onClick={() => setCardTheme('dark')}
                  className={`min-h-[40px] rounded-xl border text-xs font-semibold cursor-pointer ${
                    cardTheme === 'dark'
                      ? 'bg-[#791C2E] dark:bg-[#B5334C] text-white border-transparent'
                      : 'border-[#EAE4E0] dark:border-[#2D2125] text-[#1A1416] dark:text-[#F5F1ED]'
                  }`}
                >
                  داكن (فاخر)
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownload}
              disabled={!previewUrl}
              className="w-full min-h-[44px] rounded-xl bg-[#791C2E] hover:bg-[#5E1523] dark:bg-[#B5334C] dark:hover:bg-[#9E2A40] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>تحميل البطاقة (PNG)</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="min-h-[40px] rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#FAF9F6] dark:hover:bg-[#241A1D] cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>نسخ الرابط</span>
              </button>
              <button
                type="button"
                onClick={handleNativeShare}
                className="min-h-[40px] rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#FAF9F6] dark:hover:bg-[#241A1D] cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>مشاركة</span>
              </button>
            </div>

            <div className="flex items-center justify-center gap-4 pt-2 text-xs text-[#6B5E62] dark:text-[#A9989E]">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`رسالة إلى ${message.recipientName} على حزمة: ${shareUrl}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#791C2E] dark:hover:text-white"
              >
                واتساب
              </a>
              <span aria-hidden="true">·</span>
              <a
                href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`رسالة إلى ${message.recipientName} عبر حزمة`)}&url=${encodeURIComponent(shareUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#791C2E] dark:hover:text-white"
              >
                إكس (X)
              </a>
              <span aria-hidden="true">·</span>
              <a
                href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(`رسالة إلى ${message.recipientName}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#791C2E] dark:hover:text-white"
              >
                تيليجرام
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
