import { useEffect, useState } from 'react';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import { MESSAGE_SHARE_TEMPLATES, buildXShareUrl, extractXHandle } from '../shared/shareCopy.ts';
import type { PublicMessage } from '../types.ts';
import { renderStoryCardDataUrl, type StoryCardTemplate } from '../utils/storyCardCanvas.ts';
import { triggerHaptic } from '../utils/localPrefs.ts';
import { BrandLoader } from './BrandLoader.tsx';
import { useToast } from './Toast.tsx';

interface ShareCardModalProps {
  message: PublicMessage | null;
  socialX?: string;
  onClose: () => void;
}

const TEMPLATES: Array<{ id: StoryCardTemplate; label: string; swatch: string }> = [
  { id: 'bone', label: 'عظمي', swatch: 'bg-[#F8F6EF] border-[#E4DBC3]' },
  { id: 'garnet', label: 'عقيق', swatch: 'bg-[#791C2E] border-[#C42348]' },
  { id: 'sand', label: 'رملي', swatch: 'bg-[#EDE8D0] border-[#C9BC96]' },
  { id: 'espresso', label: 'داكن', swatch: 'bg-[#181213] border-[#3A262B]' },
];

export function ShareCardModal({ message, socialX, onClose }: ShareCardModalProps) {
  const { showToast } = useToast();
  const [aspect, setAspect] = useState<'9:16' | '4:5'>('9:16');
  const [template, setTemplate] = useState<StoryCardTemplate>('bone');
  const [selectedCopyIdx, setSelectedCopyIdx] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedText, setCopiedText] = useState(false);

  useEffect(() => {
    if (!message) return;
    let active = true;
    setPreviewUrl('');
    renderStoryCardDataUrl({
      recipientName: message.recipientName,
      body: message.body,
      shortCode: message.shortCode,
      moodTag: message.moodTag,
      aspect,
      template,
      originUrl: window.location.origin,
    })
      .then((url) => {
        if (active) setPreviewUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [message, aspect, template]);

  if (!message) return null;

  const shareUrl = `${window.location.origin}/${message.shortCode}`;
  const activeTemplate = MESSAGE_SHARE_TEMPLATES[selectedCopyIdx] ?? MESSAGE_SHARE_TEMPLATES[0];
  const viralCopy = activeTemplate.getText({
    recipientName: message.recipientName,
    url: shareUrl,
    shortCode: message.shortCode,
  });

  const handleCopy = async (text: string, setter: (v: boolean) => void, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      triggerHaptic(10);
      setter(true);
      showToast(label);
      setTimeout(() => setter(false), 1800);
    } catch {
      showToast('ما ضبط النسخ، انسخه يدوي', 'error');
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `رسالة لـ ${message.recipientName} — حِزْمَة`,
          text: viralCopy,
          url: shareUrl,
        });
      } catch {
        // User cancelled
      }
    } else {
      await handleCopy(viralCopy, setCopiedText, 'انسخنا لك كلام المشاركة');
    }
  };

  const handleDownload = () => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = `hezma-${message.shortCode}-${aspect.replace(':', 'x')}.png`;
    link.click();
    triggerHaptic(12);
    showToast('نزّلنا لك البطاقة بجودة عالية!');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="مشاركة وتحميل بطاقة القصة"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#181213]/65 backdrop-blur-safari flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-[#22191B] border border-[#E4DBC3] dark:border-[#3A262B] rounded-t-3xl sm:rounded-3xl w-full max-w-3xl max-h-[92dvh] overflow-y-auto overscroll-contain-y hezma-scrollbar-subtle p-5 sm:p-7 pb-[max(1.75rem,env(safe-area-inset-bottom))] sm:pb-7 shadow-2xl space-y-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#791C2E] dark:text-[#F8F6EF]">
              شارك البطاقة + كود QR
            </h2>
            <p className="text-xs text-[#6E4F55] dark:text-[#D6C9C4]">
              بطاقة جاهزة للستوري أو البوست وفيها كود QR يوصلك للرسالة على طول.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#6E4F55] dark:text-[#D6C9C4] hover:bg-[#F8F6EF] dark:hover:bg-[#181213] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          {/* Preview */}
          <div className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] p-3 flex items-center justify-center min-h-[280px]">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt={`بطاقة رسالة إلى ${message.recipientName}`}
                className="max-h-[360px] w-auto rounded-xl shadow-md"
              />
            ) : (
              <BrandLoader size="md" label="نجهز لك البطاقة بشكل مرتب..." />
            )}
          </div>

          {/* Controls */}
          <div className="space-y-4">
            <div>
              <span className="block text-xs font-bold text-[#6E4F55] dark:text-[#D6C9C4] mb-1.5">
                المقاس
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAspect('9:16')}
                  className={`min-h-[40px] rounded-xl border text-xs font-bold cursor-pointer ${
                    aspect === '9:16'
                      ? 'bg-[#791C2E] text-white border-transparent'
                      : 'border-[#E4DBC3] dark:border-[#3A262B]'
                  }`}
                >
                  ستوري (9:16)
                </button>
                <button
                  type="button"
                  onClick={() => setAspect('4:5')}
                  className={`min-h-[40px] rounded-xl border text-xs font-bold cursor-pointer ${
                    aspect === '4:5'
                      ? 'bg-[#791C2E] text-white border-transparent'
                      : 'border-[#E4DBC3] dark:border-[#3A262B]'
                  }`}
                >
                  بوست (4:5)
                </button>
              </div>
            </div>

            <div>
              <span className="block text-xs font-bold text-[#6E4F55] dark:text-[#D6C9C4] mb-1.5">
                اللون
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTemplate(t.id)}
                    className={`min-h-[40px] px-1 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer ${
                      template === t.id
                        ? 'border-[#C42348] ring-2 ring-[#C42348]/25 bg-[#EDE8D0]/40 dark:bg-[#2A151A]'
                        : 'border-[#E4DBC3] dark:border-[#3A262B]'
                    }`}
                  >
                    <span className={`w-4 h-4 rounded-full border ${t.swatch}`} />
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-bold text-[#6E4F55] dark:text-[#D6C9C4] mb-1.5">
                كلام جاهز للمشاركة
              </span>
              <div className="flex gap-1.5 mb-2">
                {MESSAGE_SHARE_TEMPLATES.map((tpl, idx) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedCopyIdx(idx)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                      selectedCopyIdx === idx
                        ? 'bg-[#EDE8D0] dark:bg-[#2A151A] border-[#791C2E] text-[#791C2E] dark:text-[#EDE8D0]'
                        : 'border-[#E4DBC3] dark:border-[#3A262B] text-[#6E4F55] dark:text-[#D6C9C4]'
                    }`}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
              <div className="rounded-xl bg-[#F8F6EF] dark:bg-[#181213] border border-[#E4DBC3] dark:border-[#3A262B] p-2.5 text-xs leading-relaxed whitespace-pre-line text-[#36171D] dark:text-[#F8F6EF]">
                {viralCopy}
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownload}
              disabled={!previewUrl}
              className="w-full min-h-[46px] rounded-xl bg-[#C42348] hover:bg-[#A61C3B] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>حمّل البطاقة (PNG + QR)</span>
            </button>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleCopy(shareUrl, setCopiedLink, 'انسخنا لك الرابط')}
                className="min-h-[40px] rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-[#C42348]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>الرابط</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopy(viralCopy, setCopiedText, 'انسخنا لك الكلام')}
                className="min-h-[40px] rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                {copiedText ? <Check className="w-3.5 h-3.5 text-[#C42348]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>الكلام</span>
              </button>
              <button
                type="button"
                onClick={handleNativeShare}
                className="min-h-[40px] rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>شارك</span>
              </button>
            </div>

            <div className="flex items-center justify-center gap-4 pt-1 text-xs font-bold text-[#6E4F55] dark:text-[#D6C9C4]">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(viralCopy)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#C42348]"
              >
                واتساب
              </a>
              <span aria-hidden="true">·</span>
              <a
                href={buildXShareUrl({
                  socialX,
                  recipientName: message.recipientName,
                  url: shareUrl,
                  customText: viralCopy,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#C42348] inline-flex items-center gap-1"
              >
                <span>إكس (X)</span>
                {extractXHandle(socialX) && (
                  <span className="ltr-isolate text-[11px] opacity-75">@{extractXHandle(socialX)}</span>
                )}
              </a>
              <span aria-hidden="true">·</span>
              <a
                href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(viralCopy)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#C42348]"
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
