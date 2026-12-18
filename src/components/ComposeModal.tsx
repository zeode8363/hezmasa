import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  KeyRound,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  authorDeleteMessage,
  authorEditMessage,
  createPublicMessage,
  lookupMessageByManageCode,
} from '../lib/firestore-service.ts';
import { MOOD_TAGS, type CardStyle, type MoodTag } from '../shared/arabic.ts';
import { formatManageReceiptText } from '../shared/shareCopy.ts';
import type { PublicMessage } from '../types.ts';
import { triggerHaptic, type ThemeMode } from '../utils/localPrefs.ts';
import { BrandLoader } from './BrandLoader.tsx';
import { TurnstileWidget } from './TurnstileWidget.tsx';
import { useToast } from './Toast.tsx';

interface ComposeModalProps {
  open: boolean;
  inline?: boolean;
  initialRecipientName?: string;
  onClose: () => void;
  onCreated: (message: PublicMessage, pendingReview: boolean) => void;
  onOpenShareCard: (message: PublicMessage) => void;
  onOpenMessage: (shortCode: string) => void;
  turnstileSiteKey: string | null;
  maxMessageLength: number;
  scheduledMessagesEnabled?: boolean;
  allowEditRecipientName?: boolean;
  theme: ThemeMode;
}

const STYLE_OPTIONS: Array<{ id: CardStyle; label: string; previewClass: string }> = [
  { id: 'default', label: 'أبيض نقي', previewClass: 'bg-white border-[#E4DBC3]' },
  { id: 'classic', label: 'رملي دافئ', previewClass: 'bg-[#EDE8D0] border-[#C9BC96]' },
  { id: 'dark', label: 'عقيق داكن', previewClass: 'bg-[#2A151A] border-[#791C2E]' },
];

export function ComposeModal({
  open,
  inline = false,
  initialRecipientName = '',
  onClose,
  onCreated,
  onOpenShareCard,
  onOpenMessage,
  turnstileSiteKey,
  maxMessageLength,
  scheduledMessagesEnabled = true,
  allowEditRecipientName = true,
  theme,
}: ComposeModalProps) {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<'new' | 'manage'>('new');

  // Tab 1: New message state
  const [recipientName, setRecipientName] = useState(initialRecipientName);
  const [body, setBody] = useState('');
  const [cardStyle, setCardStyle] = useState<CardStyle>('default');
  const [moodTag, setMoodTag] = useState<MoodTag | ''>('');
  const [unlockAt, setUnlockAt] = useState('');
  const [website, setWebsite] = useState('');
  const [startedAt, setStartedAt] = useState<number>(() => Date.now());
  const [turnstileToken, setTurnstileToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    message: PublicMessage;
    pendingReview: boolean;
    manageCode: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedReceipt, setCopiedReceipt] = useState(false);

  // Tab 2: Manage code state
  const [manageInput, setManageInput] = useState('');
  const [manageTurnstile, setManageTurnstile] = useState('');
  const [manageLoading, setManageLoading] = useState(false);
  const [manageError, setManageError] = useState<string | null>(null);
  const [foundRecord, setFoundRecord] = useState<{
    codeHash: string;
    message: PublicMessage;
    status: string;
  } | null>(null);
  const [editName, setEditName] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editMood, setEditMood] = useState<MoodTag | ''>('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (open) {
      setStartedAt(Date.now());
      setError(null);
      setManageError(null);
      if (initialRecipientName) {
        setRecipientName(initialRecipientName);
      }
    }
  }, [open, initialRecipientName]);

  if (!open && !inline) return null;

  const resetAll = () => {
    setRecipientName(initialRecipientName || '');
    setBody('');
    setCardStyle('default');
    setMoodTag('');
    setUnlockAt('');
    setCreatedResult(null);
    setError(null);
    setManageInput('');
    setManageError(null);
    setFoundRecord(null);
    setConfirmDelete(false);
    setStartedAt(Date.now());
  };

  const handleSubmitNew = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedName = recipientName.trim();
    const trimmedBody = body.trim();

    if (trimmedName.length < 2 || trimmedName.length > 50) {
      setError('اسم الشخص لازم يكون بين حرفين و50 حرف');
      return;
    }
    if (trimmedBody.length < 5 || trimmedBody.length > maxMessageLength) {
      setError(`كلام الرسالة لازم يكون بين 5 و${maxMessageLength} حرف`);
      return;
    }

    setSubmitting(true);
    try {
      const result = await createPublicMessage({
        recipientName: trimmedName,
        body: trimmedBody,
        cardStyle,
        moodTag,
        unlockAt: unlockAt || null,
        website,
        startedAt,
        turnstileToken,
      });

      setCreatedResult(result);
      onCreated(result.message, result.pendingReview);
      triggerHaptic(15);
      showToast(
        result.pendingReview
          ? 'وصلت رسالتك وبتمر على المراجعة قبل ما تنشر'
          : 'وصلت رسالتك بنجاح!',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ما قدرنا نرسل الرسالة الحين، جرّب مرة ثانية');
    } finally {
      setSubmitting(false);
    }
  };

  const shareUrl = createdResult
    ? `${window.location.origin}/${createdResult.message.shortCode}`
    : '';
  const displayUrl = createdResult ? `hezma.sa/${createdResult.message.shortCode}` : '';

  const copyText = async (text: string, onDone: (v: boolean) => void, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      triggerHaptic(10);
      onDone(true);
      showToast(msg);
      setTimeout(() => onDone(false), 2000);
    } catch {
      showToast('ما ضبط النسخ، انسخه يدوي', 'error');
    }
  };

  const downloadReceiptTxt = () => {
    if (!createdResult) return;
    const text = formatManageReceiptText({
      recipientName: createdResult.message.recipientName,
      shortCode: createdResult.message.shortCode,
      manageCode: createdResult.manageCode,
      url: displayUrl,
    });
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hezma-receipt-${createdResult.message.shortCode}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('حفظنا لك ملف الإيصال');
  };

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    setManageError(null);
    setConfirmDelete(false);
    setManageLoading(true);
    try {
      const found = await lookupMessageByManageCode(manageInput, manageTurnstile);
      setFoundRecord(found);
      setEditName(found.message.recipientName);
      setEditBody(found.message.body);
      setEditMood((found.message.moodTag || '') as MoodTag | '');
    } catch (err) {
      setFoundRecord(null);
      setManageError(err instanceof Error ? err.message : 'ما لقينا رسالة بهالكود، تأكد منه');
    } finally {
      setManageLoading(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!foundRecord) return;
    setManageError(null);
    setSavingEdit(true);
    try {
      const updated = await authorEditMessage({
        codeHash: foundRecord.codeHash,
        shortCode: foundRecord.message.shortCode,
        recipientName: editName,
        body: editBody,
        moodTag: editMood,
      });
      setFoundRecord({ ...foundRecord, message: updated.message, status: updated.status });
      onCreated(updated.message, updated.pendingReview);
      triggerHaptic(12);
      showToast(
        updated.pendingReview
          ? 'حفظنا تعديلاتك وبتمر الرسالة على المراجعة'
          : 'انحفظت التعديلات على رسالتك ✓',
      );
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'ما قدرنا نحفظ التعديلات، جرّب مرة ثانية');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAuthorDelete = async () => {
    if (!foundRecord) return;
    setDeleting(true);
    setManageError(null);
    try {
      await authorDeleteMessage({
        codeHash: foundRecord.codeHash,
        shortCode: foundRecord.message.shortCode,
      });
      onCreated(foundRecord.message, true);
      showToast('انحذفت رسالتك نهائياً');
      setFoundRecord(null);
      setManageInput('');
      setConfirmDelete(false);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'ما قدرنا نحذف الرسالة، جرّب مرة ثانية');
    } finally {
      setDeleting(false);
    }
  };

  const content = (
    <div className="bg-[#FFFFFF] dark:bg-[#22191B] border border-[#E4DBC3] dark:border-[#3A262B] rounded-t-3xl sm:rounded-3xl w-full max-w-xl max-h-[92dvh] overflow-y-auto overscroll-contain-y hezma-scrollbar-subtle p-5 sm:p-7 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pb-7 shadow-2xl space-y-5 animate-hezma-fade-up">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#791C2E] dark:text-[#F8F6EF]">
            {activeTab === 'new'
              ? createdResult
                ? 'تم! رسالتك جاهزة'
                : 'اكتب رسالة مجهولة'
              : 'تعديل / حذف رسالتي'}
          </h2>
          <p className="text-xs sm:text-sm text-[#6E4F55] dark:text-[#D6C9C4] mt-0.5">
            {activeTab === 'new'
              ? 'بدون حسابات أو تتبع — وبنعطيك كود سري لو بغيت تعدّلها أو تحذفها بعدين.'
              : 'حط الكود السري (HZM-...) عشان تعدّل رسالتك أو تحذفها بدون ما ينعرف مين أنت.'}
          </p>
        </div>
        {!inline && (
          <button
            type="button"
            onClick={() => {
              resetAll();
              onClose();
            }}
            aria-label="إغلاق"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#6E4F55] dark:text-[#D6C9C4] hover:bg-[#F8F6EF] dark:hover:bg-[#181213] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Dual Segmented Tabs */}
      {!createdResult && (
        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#F8F6EF] dark:bg-[#181213] border border-[#E4DBC3] dark:border-[#3A262B]">
          <button
            type="button"
            onClick={() => {
              setActiveTab('new');
              setManageError(null);
            }}
            className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
              activeTab === 'new'
                ? 'bg-white dark:bg-[#2A151A] text-[#791C2E] dark:text-[#F8F6EF] shadow-sm'
                : 'text-[#6E4F55] dark:text-[#D6C9C4]'
            }`}
          >
            رسالة جديدة
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('manage');
              setError(null);
            }}
            className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              activeTab === 'manage'
                ? 'bg-white dark:bg-[#2A151A] text-[#791C2E] dark:text-[#F8F6EF] shadow-sm'
                : 'text-[#6E4F55] dark:text-[#D6C9C4]'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>تعديل / حذف رسالتي</span>
          </button>
        </div>
      )}

      {/* TAB 1: NEW MESSAGE */}
      {activeTab === 'new' && createdResult ? (
        <div className="space-y-4">
          {createdResult.pendingReview && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              وصلت رسالتك وبتمر على المراجعة اليدوية قبل ما تظهر للناس.
            </div>
          )}

          {createdResult.message.unlockAt && (
            <div className="rounded-xl border border-[#DFD5B5] dark:border-[#3A262B] bg-[#EDE8D0]/60 dark:bg-[#2A151A] p-3 text-xs text-[#36171D] dark:text-[#EDE8D0]">
              رسالة مجدولة: بتفتح تلقائي في{' '}
              {new Date(createdResult.message.unlockAt).toLocaleString('ar-SA')}
            </div>
          )}

          {/* Public Link */}
          <div className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] p-3.5 flex items-center justify-between gap-3">
            <span dir="ltr" className="font-mono text-sm font-bold text-[#791C2E] dark:text-[#F8F6EF] truncate">
              {displayUrl}
            </span>
            <button
              type="button"
              onClick={() => copyText(shareUrl, setCopiedLink, 'انسخنا لك رابط الرسالة')}
              className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#22191B] border border-[#E4DBC3] dark:border-[#3A262B] text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer hover:border-[#C42348]"
            >
              {copiedLink ? <Check className="w-4 h-4 text-[#C42348]" /> : <Copy className="w-4 h-4" />}
              <span>{copiedLink ? 'انتسخ' : 'انسخ الرابط'}</span>
            </button>
          </div>

          {/* ONE-TIME SECRET MANAGE CODE CARD */}
          <div className="rounded-2xl border-2 border-[#791C2E]/35 dark:border-[#C42348]/50 bg-[#EDE8D0] dark:bg-[#2A151A] p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#791C2E] dark:text-[#EDE8D0]">
              <KeyRound className="w-4 h-4" />
              <span>كودك السري للتعديل أو الحذف</span>
            </div>

            <div className="rounded-xl bg-white dark:bg-[#181213] border border-[#DFD5B5] dark:border-[#3A262B] px-3 py-2.5 flex items-center justify-between gap-2">
              <code
                dir="ltr"
                className="font-mono text-base font-bold tracking-wider text-[#36171D] dark:text-[#F8F6EF] select-all"
              >
                {createdResult.manageCode}
              </code>
              <button
                type="button"
                onClick={() => copyText(createdResult.manageCode, setCopiedCode, 'انسخنا لك الكود السري')}
                className="min-h-[38px] px-3 rounded-lg bg-[#791C2E] text-white text-xs font-bold flex items-center gap-1 cursor-pointer hover:bg-[#5E1523]"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'انتسخ' : 'انسخه'}</span>
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#36171D]/90 dark:text-[#EDE8D0]/85 flex items-start gap-1.5">
              <AlertTriangle className="w-4 h-4 text-[#C42348] shrink-0 mt-0.5" />
              <span>
                انتبه: هالكود يطلع لك مرة واحدة بس، ولو ضاع ما نقدر نرجّعه لك. احفظه الحين لو ودك تعدّل أو تحذف رسالتك بعدين.
              </span>
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  copyText(
                    formatManageReceiptText({
                      recipientName: createdResult.message.recipientName,
                      shortCode: createdResult.message.shortCode,
                      manageCode: createdResult.manageCode,
                      url: displayUrl,
                    }),
                    setCopiedReceipt,
                    'انسخنا لك الإيصال كامل',
                  )
                }
                className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#22191B] border border-[#C9BC96] dark:border-[#3A262B] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer hover:border-[#C42348]"
              >
                {copiedReceipt ? <Check className="w-3.5 h-3.5 text-[#C42348]" /> : <FileText className="w-3.5 h-3.5" />}
                <span>انسخ الإيصال</span>
              </button>
              <button
                type="button"
                onClick={downloadReceiptTxt}
                className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#22191B] border border-[#C9BC96] dark:border-[#3A262B] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer hover:border-[#C42348]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>احفظ الإيصال (.txt)</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onOpenShareCard(createdResult.message)}
              className="min-h-[46px] px-4 rounded-xl bg-[#C42348] hover:bg-[#A61C3B] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>سوّي بطاقة ستوري + QR</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const code = createdResult.message.shortCode;
                resetAll();
                onClose();
                onOpenMessage(code);
              }}
              className="min-h-[46px] px-4 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-sm font-bold flex items-center justify-center gap-2 hover:bg-[#F8F6EF] dark:hover:bg-[#181213] cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
              <span>افتح الرسالة</span>
            </button>
          </div>

          <button
            type="button"
            onClick={resetAll}
            className="w-full text-center text-xs font-bold text-[#791C2E] dark:text-[#EDE8D0] hover:underline pt-1 cursor-pointer min-h-[36px]"
          >
            أرسل رسالة ثانية
          </button>
        </div>
      ) : activeTab === 'new' ? (
        <form onSubmit={handleSubmitNew} className="space-y-4">
          <div className="sr-only" aria-hidden="true">
            <input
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
              className="block text-sm font-bold text-[#36171D] dark:text-[#F8F6EF] mb-1.5"
            >
              لمن هالرسالة؟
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
              placeholder="مثال: خالد، نورة، فهد..."
              className="w-full min-h-[46px] px-4 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-[#36171D] dark:text-[#F8F6EF] text-base sm:text-sm focus:border-[#C42348] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="message-body"
                className="block text-sm font-bold text-[#36171D] dark:text-[#F8F6EF]"
              >
                وش بخاطرك تقول؟
              </label>
              <span className="text-xs tabular-nums text-[#6E4F55] dark:text-[#D6C9C4]">
                {body.length} / {maxMessageLength}
              </span>
            </div>
            <textarea
              id="message-body"
              required
              rows={4}
              minLength={5}
              maxLength={maxMessageLength}
              dir="auto"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="اكتب اللي بقلبك.. كلمة شكر، اعتذار خفيف، أو ذكرى حلوة بينكم."
              className="w-full p-3.5 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-[#36171D] dark:text-[#F8F6EF] text-base sm:text-sm leading-relaxed focus:border-[#C42348] focus:outline-none resize-y"
            />
          </div>

          {/* Mood / Theme Tag */}
          <div>
            <span className="block text-xs font-bold text-[#6E4F55] dark:text-[#D6C9C4] mb-1.5">
              نوع الرسالة (اختياري)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {MOOD_TAGS.map((tag) => (
                <button
                  key={tag.value}
                  type="button"
                  onClick={() => setMoodTag((prev) => (prev === tag.value ? '' : tag.value))}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    moodTag === tag.value
                      ? 'bg-[#791C2E] text-white border-[#791C2E]'
                      : 'border-[#E4DBC3] dark:border-[#3A262B] text-[#6E4F55] dark:text-[#D6C9C4] hover:border-[#C42348]'
                  }`}
                >
                  {tag.label}
                </button>
              ))}
            </div>
          </div>

          {/* Card Style & Optional Future Reveal */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <span className="block text-xs font-bold text-[#6E4F55] dark:text-[#D6C9C4] mb-1.5">
                شكل البطاقة
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCardStyle(opt.id)}
                    className={`min-h-[40px] px-2 rounded-xl border text-[11px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                      cardStyle === opt.id
                        ? 'border-[#C42348] ring-2 ring-[#C42348]/20 bg-[#EDE8D0]/60 dark:bg-[#2A151A]'
                        : 'border-[#E4DBC3] dark:border-[#3A262B]'
                    }`}
                  >
                    <span className={`w-3 h-3 rounded-full border shrink-0 ${opt.previewClass}`} />
                    <span className="truncate">{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {scheduledMessagesEnabled && (
              <div>
                <label
                  htmlFor="unlock-at"
                  className="block text-xs font-bold text-[#6E4F55] dark:text-[#D6C9C4] mb-1.5"
                >
                  تبيها توصل بوقت ثاني؟ (اختياري)
                </label>
                <input
                  id="unlock-at"
                  type="datetime-local"
                  value={unlockAt}
                  onChange={(e) => setUnlockAt(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-xs focus:border-[#C42348] focus:outline-none"
                />
              </div>
            )}
          </div>

          <TurnstileWidget siteKey={turnstileSiteKey} onToken={setTurnstileToken} theme={theme} />

          <div className="rounded-xl bg-[#EDE8D0]/55 dark:bg-[#2A151A] border border-[#E4DBC3] dark:border-[#3A262B] p-3 flex items-start gap-2 text-xs text-[#36171D] dark:text-[#EDE8D0]">
            <ShieldCheck className="w-4 h-4 text-[#791C2E] dark:text-[#C42348] shrink-0 mt-0.5" />
            <span>
              الرسايل تمر على فلترة تلقائية ضد الإساءة والقذف والتهديد ونشر الأرقام أو الروابط.
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-[#2A151A] px-4 py-3 text-xs sm:text-sm text-red-800 dark:text-red-200"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-2xl bg-[#C42348] hover:bg-[#A61C3B] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-md"
          >
            {submitting ? (
              <BrandLoader inline size="xs" label="جاري إرسال رسالتك..." />
            ) : (
              'أرسلها بمجهولية'
            )}
          </button>
        </form>
      ) : (
        /* TAB 2: MANAGE / EDIT / DELETE PREVIOUS MESSAGE */
        <div className="space-y-4">
          {!foundRecord ? (
            <form onSubmit={handleLookup} className="space-y-4">
              <div>
                <label
                  htmlFor="manage-code-input"
                  className="block text-sm font-bold text-[#36171D] dark:text-[#F8F6EF] mb-1.5"
                >
                  كودك السري
                </label>
                <input
                  id="manage-code-input"
                  type="text"
                  dir="ltr"
                  required
                  value={manageInput}
                  onChange={(e) => setManageInput(e.target.value)}
                  placeholder="HZM-XXXX-XXXX-XXXX"
                  className="w-full min-h-[48px] px-4 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] font-mono text-base font-bold text-center tracking-wider uppercase focus:border-[#C42348] focus:outline-none"
                />
              </div>

              <TurnstileWidget siteKey={turnstileSiteKey} onToken={setManageTurnstile} theme={theme} />

              {manageError && (
                <div role="alert" className="rounded-xl border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-[#2A151A] px-4 py-3 text-xs sm:text-sm text-red-800 dark:text-red-200">
                  {manageError}
                </div>
              )}

              <button
                type="submit"
                disabled={manageLoading}
                className="w-full min-h-[46px] rounded-2xl bg-[#791C2E] hover:bg-[#5E1523] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {manageLoading ? <BrandLoader inline size="xs" label="نتأكد من الكود... ثواني بس" /> : 'جيب لي رسالتي'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="rounded-xl bg-[#EDE8D0]/65 dark:bg-[#2A151A] border border-[#E4DBC3] dark:border-[#3A262B] px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="font-bold text-[#791C2E] dark:text-[#EDE8D0]">
                  الحالة:{' '}
                  {foundRecord.status === 'published'
                    ? 'منشورة'
                    : foundRecord.status === 'pending'
                      ? 'بانتظار المراجعة'
                      : 'تحت الفحص'}
                </span>
                <span dir="ltr" className="font-mono text-[#6E4F55] dark:text-[#D6C9C4]">
                  #{foundRecord.message.shortCode}
                </span>
              </div>

              {allowEditRecipientName && (
                <div>
                  <label htmlFor="edit-name" className="block text-xs font-bold mb-1">
                    اسم الشخص
                  </label>
                  <input
                    id="edit-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={50}
                    dir="auto"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-base sm:text-sm focus:border-[#C42348] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="edit-body" className="block text-xs font-bold">
                    كلام الرسالة
                  </label>
                  <span className="text-xs tabular-nums text-[#6E4F55] dark:text-[#D6C9C4]">
                    {editBody.length} / {maxMessageLength}
                  </span>
                </div>
                <textarea
                  id="edit-body"
                  rows={4}
                  required
                  minLength={5}
                  maxLength={maxMessageLength}
                  dir="auto"
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  className="w-full p-3.5 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-base sm:text-sm focus:border-[#C42348] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {MOOD_TAGS.map((tag) => (
                  <button
                    key={tag.value}
                    type="button"
                    onClick={() => setEditMood((prev) => (prev === tag.value ? '' : tag.value))}
                    className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      editMood === tag.value
                        ? 'bg-[#791C2E] text-white border-[#791C2E]'
                        : 'border-[#E4DBC3] dark:border-[#3A262B] text-[#6E4F55] dark:text-[#D6C9C4]'
                    }`}
                  >
                    {tag.label}
                  </button>
                ))}
              </div>

              {manageError && (
                <div role="alert" className="rounded-xl border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-[#2A151A] px-4 py-3 text-xs sm:text-sm text-red-800 dark:text-red-200">
                  {manageError}
                </div>
              )}

              <button
                type="submit"
                disabled={savingEdit}
                className="w-full min-h-[46px] rounded-2xl bg-[#C42348] hover:bg-[#A61C3B] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{savingEdit ? 'جاري الحفظ...' : 'احفظ التعديلات'}</span>
              </button>

              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="w-full min-h-[44px] rounded-2xl border border-red-300 dark:border-red-800/70 text-red-700 dark:text-red-300 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>احذف الرسالة نهائياً</span>
                </button>
              ) : (
                <div className="rounded-2xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-3.5 space-y-2.5">
                  <p className="text-xs font-bold text-red-800 dark:text-red-200">
                    متأكد تبي تحذف هالرسالة نهائياً وما ترجع؟
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={handleAuthorDelete}
                      className="min-h-[40px] rounded-xl bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      {deleting ? 'جاري الحذف...' : 'إيه، احذفها الحين'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="min-h-[40px] rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] text-xs font-bold cursor-pointer"
                    >
                      خلاص، لا تحذفها
                    </button>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setFoundRecord(null);
                  setConfirmDelete(false);
                }}
                className="w-full text-center text-xs text-[#6E4F55] dark:text-[#D6C9C4] hover:underline cursor-pointer"
              >
                جرّب كود ثاني
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );

  if (inline) {
    return <div className="flex justify-center py-6 px-3">{content}</div>;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="اكتب أو عدّل رسالة مجهولة"
      onClick={() => {
        if (!createdResult) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 bg-[#181213]/65 backdrop-blur-safari flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full flex justify-center" onClick={(e) => e.stopPropagation()}>
        {content}
      </div>
    </div>
  );
}
