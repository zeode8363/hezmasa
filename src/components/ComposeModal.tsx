import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Download, ExternalLink, ShieldCheck, X } from 'lucide-react';
import type { CardStyle } from '../shared/arabic.ts';
import type { PublicMessage } from '../types.ts';
import type { ThemeMode } from '../utils/localPrefs.ts';
import { TurnstileWidget } from './TurnstileWidget.tsx';
import { useToast } from './Toast.tsx';

interface ComposeModalProps {
  open: boolean;
  inline?: boolean;
  onClose: () => void;
  onCreated: (message: PublicMessage, pendingReview: boolean) => void;
  onOpenShareCard: (message: PublicMessage) => void;
  onOpenMessage: (shortCode: string) => void;
  turnstileSiteKey: string | null;
  maxMessageLength: number;
  theme: ThemeMode;
}

const STYLE_OPTIONS: Array<{ id: CardStyle; label: string; previewClass: string }> = [
  {
    id: 'default',
    label: 'ورق أبيض',
    previewClass: 'bg-white border-[#EAE4E0] text-[#1A1416]',
  },
  {
    id: 'classic',
    label: 'رسالة دافئة',
    previewClass: 'bg-[#FAF9F6] border-[#DFD5CC] text-[#1A1416]',
  },
  {
    id: 'dark',
    label: 'حبر داكن',
    previewClass: 'bg-[#1A1416] border-[#2D2125] text-[#F5F1ED]',
  },
];

export function ComposeModal({
  open,
  inline = false,
  onClose,
  onCreated,
  onOpenShareCard,
  onOpenMessage,
  turnstileSiteKey,
  maxMessageLength,
  theme,
}: ComposeModalProps) {
  const { showToast } = useToast();
  const [recipientName, setRecipientName] = useState('');
  const [body, setBody] = useState('');
  const [cardStyle, setCardStyle] = useState<CardStyle>('default');
  const [website, setWebsite] = useState(''); // Honeypot
  const [startedAt, setStartedAt] = useState<number>(() => Date.now());
  const [turnstileToken, setTurnstileToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    message: PublicMessage;
    pendingReview: boolean;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setStartedAt(Date.now());
      setError(null);
    }
  }, [open]);

  if (!open && !inline) return null;

  const resetForm = () => {
    setRecipientName('');
    setBody('');
    setCardStyle('default');
    setCreatedResult(null);
    setError(null);
    setStartedAt(Date.now());
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = recipientName.trim();
    const trimmedBody = body.trim();

    if (trimmedName.length < 2 || trimmedName.length > 50) {
      setError('اسم المستلم يجب أن يكون بين حرفين و50 حرفاً');
      return;
    }
    if (trimmedBody.length < 5 || trimmedBody.length > maxMessageLength) {
      setError(`نص الرسالة يجب أن يكون بين 5 و${maxMessageLength} حرفاً`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientName: trimmedName,
          body: trimmedBody,
          cardStyle,
          website,
          startedAt,
          turnstileToken,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'تعذر نشر الرسالة');
        return;
      }

      setCreatedResult({
        message: json.message,
        pendingReview: Boolean(json.pendingReview),
      });
      onCreated(json.message, Boolean(json.pendingReview));
      showToast(
        json.pendingReview
          ? 'تم استلام رسالتك وهي بانتظار المراجعة'
          : 'تم نشر رسالتك المجهولة بنجاح',
      );
    } catch {
      setError('حدث خطأ في الاتصال، يرجى المحاولة مجدداً');
    } finally {
      setSubmitting(false);
    }
  };

  const shareUrl = createdResult
    ? `${window.location.origin}/${createdResult.message.shortCode}`
    : '';
  const displayUrl = createdResult ? `hezma.sa/${createdResult.message.shortCode}` : '';

  const copyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      showToast('تم نسخ رابط الرسالة');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('تعذر النسخ التلقائي', 'error');
    }
  };

  const content = (
    <div className="bg-white dark:bg-[#181214] border border-[#EAE4E0] dark:border-[#2D2125] rounded-2xl w-full max-w-xl p-6 sm:p-8 shadow-xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#1A1416] dark:text-[#F5F1ED]">
            {createdResult ? 'تم إعداد رسالتك' : 'أرسل رسالة مجهولة'}
          </h2>
          <p className="text-xs sm:text-sm text-[#6B5E62] dark:text-[#A9989E] mt-0.5">
            {createdResult
              ? 'شارك الرابط المختصر أو حمّل بطاقة القصة مباشرة.'
              : 'بدون تسجيل أو بيانات شخصية — تُنشر رسالتك بهوية مجهولة تماماً.'}
          </p>
        </div>
        {!inline && (
          <button
            type="button"
            onClick={() => {
              resetForm();
              onClose();
            }}
            aria-label="إغلاق نافذة كتابة الرسالة"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#6B5E62] dark:text-[#A9989E] hover:bg-[#FAF9F6] dark:hover:bg-[#241A1D]"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {createdResult ? (
        <div className="space-y-5">
          {createdResult.pendingReview && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              وضع المراجعة المسبقة مفعل حالياً؛ ستظهر رسالتك في الصفحة العامة فور اعتمادها.
            </div>
          )}

          <div className="rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#120D0F] p-4 flex items-center justify-between gap-3">
            <span dir="ltr" className="font-mono text-sm font-semibold text-[#791C2E] dark:text-[#E37589] truncate">
              {displayUrl}
            </span>
            <button
              type="button"
              onClick={copyLink}
              className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#181214] border border-[#EAE4E0] dark:border-[#2D2125] text-xs font-semibold flex items-center gap-1.5 shrink-0 hover:bg-[#F5ECEE] dark:hover:bg-[#2C151B] transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-[#791C2E]" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'تم النسخ' : 'نسخ الرابط'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onOpenShareCard(createdResult.message)}
              className="min-h-[44px] px-4 rounded-xl bg-[#791C2E] hover:bg-[#5E1523] dark:bg-[#B5334C] dark:hover:bg-[#9E2A40] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>تحميل بطاقة المشاركة</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const code = createdResult.message.shortCode;
                resetForm();
                onClose();
                onOpenMessage(code);
              }}
              className="min-h-[44px] px-4 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#FAF9F6] dark:hover:bg-[#241A1D] transition-colors cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
              <span>عرض صفحة الرسالة</span>
            </button>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#EAE4E0] dark:border-[#2D2125] text-xs">
            <button
              type="button"
              onClick={resetForm}
              className="text-[#791C2E] dark:text-[#E37589] font-semibold hover:underline cursor-pointer"
            >
              إرسال رسالة أخرى
            </button>
            <div className="flex items-center gap-3 text-[#6B5E62] dark:text-[#A9989E]">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`رسالة على حزمة: ${shareUrl}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#1A1416] dark:hover:text-white"
              >
                واتساب
              </a>
              <span aria-hidden="true">·</span>
              <a
                href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`رسالة مجهولة عبر حزمة`)}&url=${encodeURIComponent(shareUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#1A1416] dark:hover:text-white"
              >
                إكس (X)
              </a>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Honeypot field */}
          <div className="sr-only" aria-hidden="true">
            <label htmlFor="compose-website">Website</label>
            <input
              id="compose-website"
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </div>

          <div>
            <label
              htmlFor="recipient-name"
              className="block text-sm font-semibold text-[#1A1416] dark:text-[#F5F1ED] mb-1.5"
            >
              إلى من توجه الرسالة؟
            </label>
            <input
              id="recipient-name"
              type="text"
              required
              minLength={2}
              maxLength={50}
              dir="auto"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              placeholder="مثال: أحمد العتيبي، سارة، Khalid..."
              className="w-full min-h-[46px] px-4 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#120D0F] text-[#1A1416] dark:text-[#F5F1ED] placeholder:text-[#8E7F84] text-sm focus:border-[#791C2E] dark:focus:border-[#B5334C] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="message-body"
                className="block text-sm font-semibold text-[#1A1416] dark:text-[#F5F1ED]"
              >
                نص الرسالة
              </label>
              <span className="text-xs tabular-nums text-[#6B5E62] dark:text-[#A9989E]">
                {body.length} / {maxMessageLength}
              </span>
            </div>
            <textarea
              id="message-body"
              required
              rows={5}
              minLength={5}
              maxLength={maxMessageLength}
              dir="auto"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="اكتب ما لم تقله بعد... كلمة امتنان، اعتذار لطيف، أو ذكرى جميلة."
              className="w-full p-4 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#120D0F] text-[#1A1416] dark:text-[#F5F1ED] placeholder:text-[#8E7F84] text-sm leading-relaxed focus:border-[#791C2E] dark:focus:border-[#B5334C] focus:outline-none resize-y"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#6B5E62] dark:text-[#A9989E] mb-2">
              مظهر البطاقة
            </span>
            <div className="grid grid-cols-3 gap-2.5">
              {STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCardStyle(opt.id)}
                  className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                    cardStyle === opt.id
                      ? 'border-[#791C2E] dark:border-[#B5334C] ring-2 ring-[#791C2E]/20 dark:ring-[#B5334C]/30 bg-[#F5ECEE]/50 dark:bg-[#2C151B]'
                      : 'border-[#EAE4E0] dark:border-[#2D2125] hover:bg-[#FAF9F6] dark:hover:bg-[#1F1619]'
                  }`}
                >
                  <span className={`w-3.5 h-3.5 rounded-full border ${opt.previewClass}`} />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <TurnstileWidget siteKey={turnstileSiteKey} onToken={setTurnstileToken} theme={theme} />

          <div className="rounded-xl bg-[#FAF9F6] dark:bg-[#120D0F] border border-[#EAE4E0] dark:border-[#2D2125] p-3 flex items-start gap-2.5 text-xs text-[#6B5E62] dark:text-[#A9989E]">
            <ShieldCheck className="w-4 h-4 text-[#791C2E] dark:text-[#E37589] shrink-0 mt-0.5" />
            <span>
              يُمنع نشر أرقام الهواتف، الحسابات الشخصية، الروابط، أو أي محتوى مسيء. يتم فحص الرسائل آلياً لحماية الخصوصية.
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-[#2C151B] px-4 py-3 text-xs sm:text-sm text-red-800 dark:text-red-200"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-xl bg-[#791C2E] hover:bg-[#5E1523] dark:bg-[#B5334C] dark:hover:bg-[#9E2A40] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {submitting ? 'جارٍ نشر الرسالة...' : 'نشر الرسالة بشكل مجهول'}
          </button>
        </form>
      )}
    </div>
  );

  if (inline) {
    return <div className="flex justify-center py-6">{content}</div>;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="كتابة رسالة مجهولة"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
    >
      {content}
    </div>
  );
}
