import { useState, type FormEvent } from 'react';
import { AlertCircle, Flag, X } from 'lucide-react';
import { submitPublicReport } from '../lib/firestore-service.ts';
import { REPORT_REASONS } from '../shared/arabic.ts';
import type { ThemeMode } from '../utils/localPrefs.ts';
import { TurnstileWidget } from './TurnstileWidget.tsx';
import { useToast } from './Toast.tsx';

interface ReportModalProps {
  target: { type: 'message' | 'reply'; id: string; label: string } | null;
  onClose: () => void;
  turnstileSiteKey: string | null;
  theme: ThemeMode;
}

export function ReportModal({ target, onClose, turnstileSiteKey, theme }: ReportModalProps) {
  const { showToast } = useToast();
  const [reason, setReason] = useState<string>('about_me');
  const [note, setNote] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!target) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const outcome = await submitPublicReport({
        targetType: target.type,
        targetId: target.id,
        reason,
        note: note.trim() || undefined,
        turnstileToken,
      });
      if (outcome.alreadyReported) {
        showToast('سبق وبلّغت عنها، وصلنا بلاغك ولا تشيل هم');
      } else if (outcome.autoHidden) {
        showToast('وصل بلاغك العاجل وأخفيناها مؤقتاً لين نراجعها');
      } else {
        showToast('يعطيك العافية، وصل بلاغك وبنراجعه بأقرب وقت');
      }
      setNote('');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ما قدرنا نرسل البلاغ الحين، جرّب مرة ثانية', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="إبلاغ عن محتوى"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#181213]/65 backdrop-blur-safari flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-[#22191B] border border-[#E4DBC3] dark:border-[#3A262B] rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain-y hezma-scrollbar-subtle p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pb-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-[#C42348]" />
            <h2 className="text-base font-bold text-[#791C2E] dark:text-[#F8F6EF]">
              فيه شي غلط في هالرسالة؟
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#6E4F55] dark:text-[#D6C9C4] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold text-[#6E4F55] dark:text-[#D6C9C4] mb-2">
              وش السبب؟
            </legend>
            {REPORT_REASONS.map((item) => (
              <label
                key={item.value}
                className={`flex items-center gap-3 p-3 rounded-xl border text-sm cursor-pointer transition-colors ${
                  reason === item.value
                    ? 'border-[#C42348] bg-[#EDE8D0]/60 dark:bg-[#2A151A] font-semibold'
                    : 'border-[#E4DBC3] dark:border-[#3A262B] hover:bg-[#F8F6EF] dark:hover:bg-[#181213]'
                }`}
              >
                <input
                  type="radio"
                  name="report-reason"
                  value={item.value}
                  checked={reason === item.value}
                  onChange={() => setReason(item.value)}
                  className="accent-[#C42348]"
                />
                <span className="flex-1">{item.label}</span>
                {item.urgent && (
                  <AlertCircle className="w-4 h-4 text-[#C42348] shrink-0" aria-label="أولوية عاجلة" />
                )}
              </label>
            ))}
          </fieldset>

          <div>
            <label
              htmlFor="report-note"
              className="block text-xs font-bold text-[#6E4F55] dark:text-[#D6C9C4] mb-1.5"
            >
              تفاصيل زيادة (اختياري)
            </label>
            <textarea
              id="report-note"
              rows={2}
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="لو فيه شي تحب توضّحه لفريق المراجعة..."
              className="w-full p-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-base sm:text-sm focus:outline-none focus:border-[#C42348]"
            />
          </div>

          <TurnstileWidget siteKey={turnstileSiteKey} onToken={setTurnstileToken} theme={theme} />

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] rounded-xl bg-[#C42348] hover:bg-[#A61C3B] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'جاري الإرسال...' : 'أرسل البلاغ'}
          </button>
        </form>
      </div>
    </div>
  );
}
