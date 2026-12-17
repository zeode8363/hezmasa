import { useState, type FormEvent } from 'react';
import { Flag, X } from 'lucide-react';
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
  const [reason, setReason] = useState<string>('abuse');
  const [note, setNote] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!target) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: target.type,
          targetId: target.id,
          reason,
          note: note.trim() || undefined,
          turnstileToken,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'تعذر إرسال البلاغ', 'error');
        return;
      }
      if (json.alreadyReported) {
        showToast('لقد قمت بالإبلاغ عن هذا المحتوى مسبقاً');
      } else if (json.autoHidden) {
        showToast('تم استلام البلاغ وإخفاء المحتوى تلقائياً للمراجعة');
      } else {
        showToast('شكراً لك، تم استلام البلاغ وسيتم مراجعته');
      }
      setNote('');
      onClose();
    } catch {
      showToast('تعذر الاتصال بالخادم', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="إبلاغ عن محتوى"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="bg-white dark:bg-[#181214] border border-[#EAE4E0] dark:border-[#2D2125] rounded-2xl w-full max-w-md p-6 shadow-xl space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-[#791C2E] dark:text-[#E37589]" />
            <h2 className="text-base font-bold text-[#1A1416] dark:text-[#F5F1ED]">
              إبلاغ عن {target.label}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة البلاغ"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#6B5E62] dark:text-[#A9989E]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-[#6B5E62] dark:text-[#A9989E] mb-2">
              سبب البلاغ
            </legend>
            {REPORT_REASONS.map((item) => (
              <label
                key={item.value}
                className={`flex items-center gap-3 p-3 rounded-xl border text-sm cursor-pointer transition-colors ${
                  reason === item.value
                    ? 'border-[#791C2E] dark:border-[#B5334C] bg-[#F5ECEE]/60 dark:bg-[#2C151B]'
                    : 'border-[#EAE4E0] dark:border-[#2D2125] hover:bg-[#FAF9F6] dark:hover:bg-[#1F1619]'
                }`}
              >
                <input
                  type="radio"
                  name="report-reason"
                  value={item.value}
                  checked={reason === item.value}
                  onChange={() => setReason(item.value)}
                  className="accent-[#791C2E]"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </fieldset>

          <div>
            <label
              htmlFor="report-note"
              className="block text-xs font-semibold text-[#6B5E62] dark:text-[#A9989E] mb-1.5"
            >
              ملاحظة إضافية (اختياري)
            </label>
            <textarea
              id="report-note"
              rows={2}
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="أي تفاصيل تساعد فريق المراجعة..."
              className="w-full p-3 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#120D0F] text-sm focus:outline-none focus:border-[#791C2E]"
            />
          </div>

          <TurnstileWidget siteKey={turnstileSiteKey} onToken={setTurnstileToken} theme={theme} />

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] rounded-xl bg-[#791C2E] hover:bg-[#5E1523] dark:bg-[#B5334C] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'جارٍ الإرسال...' : 'إرسال البلاغ'}
          </button>
        </form>
      </div>
    </div>
  );
}
