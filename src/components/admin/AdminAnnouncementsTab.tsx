import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Edit3,
  Eye,
  Info,
  PartyPopper,
  Pause,
  Play,
  Plus,
  Siren,
  Trash2,
} from 'lucide-react';
import {
  adminDeleteAnnouncement,
  adminSaveAnnouncement,
  adminToggleAnnouncementActive,
  fetchAdminAnnouncements,
} from '../../lib/firestore-service.ts';
import type {
  AnnouncementDisplayMode,
  AnnouncementItem,
  AnnouncementType,
} from '../../types.ts';
import { BrandLoader } from '../BrandLoader.tsx';

interface AdminAnnouncementsTabProps {
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const QUICK_PRESETS: Array<{ label: string; ms: number }> = [
  { label: 'ساعة واحدة', ms: 60 * 60 * 1000 },
  { label: '6 ساعات', ms: 6 * 60 * 60 * 1000 },
  { label: '24 ساعة', ms: 24 * 60 * 60 * 1000 },
  { label: '3 أيام', ms: 3 * 24 * 60 * 60 * 1000 },
  { label: 'أسبوع', ms: 7 * 24 * 60 * 60 * 1000 },
  { label: 'شهر', ms: 30 * 24 * 60 * 60 * 1000 },
];

const TYPE_META: Record<AnnouncementType, { label: string; icon: React.FC<{ className?: string }>; cls: string }> = {
  info: { label: 'معلومة', icon: Info, cls: 'bg-[#EDE8D0] text-[#791C2E]' },
  celebration: { label: 'احتفال / مناسبة', icon: PartyPopper, cls: 'bg-amber-100 text-amber-800' },
  warning: { label: 'تحذير', icon: AlertTriangle, cls: 'bg-orange-100 text-orange-800' },
  urgent: { label: 'عاجل', icon: Siren, cls: 'bg-rose-100 text-rose-800' },
};

const MODE_LABELS: Record<AnnouncementDisplayMode, string> = {
  banner: 'شريط علوي',
  floating_card: 'بطاقة عائمة',
  modal: 'نافذة منبثقة (بعد الميثاق)',
};

// Asia/Riyadh is fixed UTC+3 (no DST)
const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;

function utcIsoToRiyadhInput(iso: string): string {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return '';
  const riyadh = new Date(ms + RIYADH_OFFSET_MS);
  return riyadh.toISOString().slice(0, 16);
}

function riyadhInputToUtcIso(value: string): string {
  if (!value) return '';
  const [datePart, timePart] = value.split('T');
  if (!datePart || !timePart) return '';
  const [y, m, d] = datePart.split('-').map(Number);
  const [hh, mm] = timePart.split(':').map(Number);
  const utcMs = Date.UTC(y, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, 0) - RIYADH_OFFSET_MS;
  return new Date(utcMs).toISOString();
}

function getAnnouncementStatus(a: AnnouncementItem, nowMs: number) {
  const startMs = new Date(a.startsAt).getTime();
  const endMs = new Date(a.endsAt).getTime();
  if (!a.isActive) return { key: 'paused', label: 'موقوف', cls: 'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300' };
  if (nowMs >= endMs) return { key: 'expired', label: 'منتهي', cls: 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300' };
  if (nowMs < startMs) return { key: 'scheduled', label: 'مجدول', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200' };
  return { key: 'live', label: 'نشط الآن', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' };
}

function formatRemainingArabic(endIso: string, nowMs: number): string {
  const diff = new Date(endIso).getTime() - nowMs;
  if (diff <= 0) return 'انتهى';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `متبقي ${mins} د`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return `متبقي ${hrs} س`;
  const days = Math.floor(hrs / 24);
  return `متبقي ${days} ي`;
}

export const AdminAnnouncementsTab: React.FC<AdminAnnouncementsTabProps> = ({ onToast }) => {
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewDark, setPreviewDark] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [type, setType] = useState<AnnouncementType>('info');
  const [displayMode, setDisplayMode] = useState<AnnouncementDisplayMode>('banner');
  const [ctaLabel, setCtaLabel] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [isDismissible, setIsDismissible] = useState(true);
  const [priority, setPriority] = useState(10);
  const [startsAtRiyadh, setStartsAtRiyadh] = useState(() => utcIsoToRiyadhInput(new Date().toISOString()));
  const [endsAtRiyadh, setEndsAtRiyadh] = useState(() =>
    utcIsoToRiyadhInput(new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()),
  );

  const loadList = async () => {
    setLoading(true);
    try {
      setItems(await fetchAdminAnnouncements());
    } catch {
      onToast('تعذر تحميل الإعلانات', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadList();
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setBody('');
    setType('info');
    setDisplayMode('banner');
    setCtaLabel('');
    setCtaUrl('');
    setIsActive(true);
    setIsDismissible(true);
    setPriority(10);
    const now = Date.now();
    setStartsAtRiyadh(utcIsoToRiyadhInput(new Date(now).toISOString()));
    setEndsAtRiyadh(utcIsoToRiyadhInput(new Date(now + 24 * 60 * 60 * 1000).toISOString()));
  };

  const openEdit = (item: AnnouncementItem, duplicate = false) => {
    setEditingId(duplicate ? null : item.id);
    setTitle(duplicate ? `${item.title} (نسخة)` : item.title);
    setBody(item.body);
    setType(item.type);
    setDisplayMode(item.displayMode);
    setCtaLabel(item.ctaLabel ?? '');
    setCtaUrl(item.ctaUrl ?? '');
    setIsActive(duplicate ? false : item.isActive);
    setIsDismissible(item.isDismissible);
    setPriority(item.priority);
    setStartsAtRiyadh(utcIsoToRiyadhInput(item.startsAt));
    setEndsAtRiyadh(utcIsoToRiyadhInput(item.endsAt));
    setShowForm(true);
  };

  const applyPreset = (durationMs: number) => {
    const baseMs = startsAtRiyadh ? new Date(riyadhInputToUtcIso(startsAtRiyadh)).getTime() : Date.now();
    const safeStart = Number.isNaN(baseMs) ? Date.now() : baseMs;
    setEndsAtRiyadh(utcIsoToRiyadhInput(new Date(safeStart + durationMs).toISOString()));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await adminSaveAnnouncement({
        id: editingId ?? undefined,
        title,
        body,
        type,
        displayMode,
        ctaLabel: ctaLabel.trim() || null,
        ctaUrl: ctaUrl.trim() || null,
        isActive,
        isDismissible,
        startsAtIso: riyadhInputToUtcIso(startsAtRiyadh),
        endsAtIso: riyadhInputToUtcIso(endsAtRiyadh),
        priority,
      });
      onToast(editingId ? 'تم تحديث الإعلان' : 'تم إنشاء الإعلان بنجاح');
      resetForm();
      setShowForm(false);
      await loadList();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذر حفظ الإعلان', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item: AnnouncementItem) => {
    try {
      await adminToggleAnnouncementActive(item.id, !item.isActive);
      onToast(item.isActive ? 'تم إيقاف الإعلان' : 'تم تفعيل الإعلان');
      await loadList();
    } catch {
      onToast('تعذر تحديث حالة الإعلان', 'error');
    }
  };

  const handleDelete = async (item: AnnouncementItem) => {
    try {
      await adminDeleteAnnouncement(item.id);
      onToast('تم حذف الإعلان');
      await loadList();
    } catch {
      onToast('تعذر حذف الإعلان', 'error');
    }
  };

  const previewBannerCls =
    type === 'urgent'
      ? 'bg-[#A61B2B] text-white'
      : type === 'warning'
        ? 'bg-[#9A4A10] text-white'
        : type === 'celebration'
          ? 'bg-[#8B5E1A] text-white'
          : 'bg-[#791C2E] text-[#F8F6EF]';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#791C2E] dark:text-[#F8F6EF]">
            إدارة الإعلانات المؤقتة
          </h2>
          <p className="text-xs text-[#6E4F55] dark:text-[#D6C9C4]">
            أنشئ إعلانات بمدة انتهاء إلزامية (توقيت الرياض UTC+3). تختفي تلقائياً عند انتهاء الوقت دون أي تدخل.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            resetForm();
            setShowForm((s) => !s);
          }}
          className="min-h-[42px] px-4 rounded-xl bg-[#C42348] hover:bg-[#791C2E] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{showForm && !editingId ? 'إغلاق النموذج' : 'إعلان جديد'}</span>
        </button>
      </div>

      {showForm && (
        <div className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#791C2E] dark:text-[#F8F6EF]">
            {editingId ? 'تعديل الإعلان' : 'إنشاء إعلان جديد'}
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold">العنوان *</label>
              <input
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: تحديث جديد في حزمة"
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold">النوع</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as AnnouncementType)}
                  className="w-full min-h-[42px] px-2.5 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-xs"
                >
                  {Object.entries(TYPE_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-bold">طريقة العرض</label>
                <select
                  value={displayMode}
                  onChange={(e) => setDisplayMode(e.target.value as AnnouncementDisplayMode)}
                  className="w-full min-h-[42px] px-2.5 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-xs"
                >
                  {Object.entries(MODE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold">نص الإعلان *</label>
            <textarea
              rows={3}
              maxLength={600}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="اكتب محتوى الإعلان بوضوح (يُعرض كنص آمن بدون HTML)..."
              className="w-full p-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-sm"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold">وقت البداية (بتوقيت الرياض)</label>
              <input
                type="datetime-local"
                dir="ltr"
                value={startsAtRiyadh}
                onChange={(e) => setStartsAtRiyadh(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold">وقت الانتهاء الإلزامي (بتوقيت الرياض) *</label>
              <input
                type="datetime-local"
                dir="ltr"
                value={endsAtRiyadh}
                onChange={(e) => setEndsAtRiyadh(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-[#6E4F55] dark:text-[#D6C9C4] me-1">
              مدة سريعة:
            </span>
            {QUICK_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => applyPreset(p.ms)}
                className="min-h-[32px] px-2.5 rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-xs font-semibold hover:border-[#C42348] cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              maxLength={60}
              value={ctaLabel}
              onChange={(e) => setCtaLabel(e.target.value)}
              placeholder="نص الزر (اختياري)"
              className="min-h-[40px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-xs"
            />
            <input
              type="text"
              dir="ltr"
              maxLength={300}
              value={ctaUrl}
              onChange={(e) => setCtaUrl(e.target.value)}
              placeholder="رابط الزر https://... أو /about"
              className="min-h-[40px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-xs text-start"
            />
            <input
              type="number"
              min={0}
              max={100}
              value={priority}
              onChange={(e) => setPriority(Number(e.target.value))}
              placeholder="الأولوية (0-100)"
              className="min-h-[40px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-bold">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="accent-[#C42348] w-4 h-4"
              />
              <span>مفعّل فوراً</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isDismissible}
                onChange={(e) => setIsDismissible(e.target.checked)}
                className="accent-[#C42348] w-4 h-4"
              />
              <span>قابل للإغلاق من قِبَل الزائر</span>
            </label>
          </div>

          {/* Live Preview */}
          <div className={`rounded-2xl border p-4 space-y-2 ${previewDark ? 'bg-[#181213] border-[#3A262B] text-[#F8F6EF]' : 'bg-[#F8F6EF] border-[#E4DBC3] text-[#36171D]'}`}>
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="inline-flex items-center gap-1 opacity-75">
                <Eye className="w-3.5 h-3.5" /> معاينة حية ({MODE_LABELS[displayMode]})
              </span>
              <button
                type="button"
                onClick={() => setPreviewDark((d) => !d)}
                className="underline cursor-pointer"
              >
                {previewDark ? 'معاينة النهاري' : 'معاينة الليلي'}
              </button>
            </div>
            {displayMode === 'banner' ? (
              <div className={`rounded-xl px-3.5 py-2 text-xs flex items-center justify-between gap-2 ${previewBannerCls}`}>
                <p>
                  <strong className="me-1">{title || 'عنوان الإعلان'}:</strong>
                  <span>{body || 'نص الإعلان التجريبي يظهر هنا...'}</span>
                </p>
                {ctaLabel && <span className="px-2 py-0.5 rounded bg-white/20 text-[11px]">{ctaLabel}</span>}
              </div>
            ) : (
              <div className={`rounded-xl border border-s-[4px] border-s-[#C42348] p-3.5 text-xs space-y-1.5 ${previewDark ? 'bg-[#22191B] border-[#3A262B]' : 'bg-white border-[#E4DBC3]'}`}>
                <p className="font-bold">{title || 'عنوان الإعلان'}</p>
                <p className="opacity-85 whitespace-pre-wrap">{body || 'نص الإعلان التجريبي يظهر هنا...'}</p>
                {ctaLabel && (
                  <span className="inline-block px-3 py-1 rounded-lg bg-[#C42348] text-white font-bold text-[11px]">
                    {ctaLabel}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="min-h-[42px] px-5 rounded-xl bg-[#C42348] hover:bg-[#791C2E] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {saving && <BrandLoader variant="button" />}
              <span>{editingId ? 'حفظ التعديلات' : 'نشر الإعلان'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="min-h-[42px] px-4 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-xs font-bold cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <BrandLoader variant="section" label="نحمّل الإعلانات..." />
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E4DBC3] dark:border-[#3A262B] p-10 text-center text-sm text-[#6E4F55] dark:text-[#D6C9C4]">
          لا توجد إعلانات مسجلة بعد. اضغط «إعلان جديد» لإنشاء أول إعلان مؤقت.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const st = getAnnouncementStatus(item, nowMs);
            const tMeta = TYPE_META[item.type];
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                    <span className={`px-2 py-0.5 rounded-md ${st.cls}`}>{st.label}</span>
                    <span className="px-2 py-0.5 rounded-md bg-[#F8F6EF] dark:bg-[#181213] border border-[#E4DBC3] dark:border-[#3A262B]">
                      {MODE_LABELS[item.displayMode]}
                    </span>
                    <span className={`px-2 py-0.5 rounded-md ${tMeta.cls}`}>{tMeta.label}</span>
                    {st.key === 'live' && (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {formatRemainingArabic(item.endsAt, nowMs)}
                      </span>
                    )}
                  </div>
                  <h4 className="font-bold text-sm text-[#36171D] dark:text-[#F8F6EF]">
                    {item.title}
                  </h4>
                  <p className="text-xs text-[#6E4F55] dark:text-[#D6C9C4] line-clamp-2">
                    {item.body}
                  </p>
                  <p className="text-[11px] text-[#6E4F55] dark:text-[#D6C9C4] ltr-isolate inline-block">
                    {utcIsoToRiyadhInput(item.startsAt).replace('T', ' ')} →{' '}
                    {utcIsoToRiyadhInput(item.endsAt).replace('T', ' ')} (KSA)
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggle(item)}
                    title={item.isActive ? 'إيقاف مؤقت' : 'تفعيل'}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] hover:border-[#C42348] cursor-pointer"
                  >
                    {item.isActive ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(item, false)}
                    title="تعديل"
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] hover:border-[#C42348] cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(item, true)}
                    title="نسخ كإعلان جديد"
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] hover:border-[#C42348] cursor-pointer"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    title="حذف"
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
