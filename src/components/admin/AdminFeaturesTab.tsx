import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  FEATURE_CATEGORIES,
  getFeatureCategoryLabel,
} from '../../config/features-registry';
import {
  isFeatureNew,
  isSafeInternalFeatureHref,
} from '../../lib/features-sync';
import {
  adminDeleteSiteFeature,
  adminResetSystemFeature,
  adminSaveSiteFeature,
  adminSyncFeaturesFromRegistry,
  fetchAdminSiteFeatures,
} from '../../lib/firestore-service';
import type { FeatureCategory, FeatureStatus, SiteFeatureRecord } from '../../types';
import { BrandLoader } from '../BrandLoader';
import { FEATURE_ICON_OPTIONS, FeatureIcon } from '../FeatureIcon';

interface AdminFeaturesTabProps {
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const STATUS_OPTIONS: Array<{ value: FeatureStatus; label: string }> = [
  { value: 'live', label: 'شغّال الحين' },
  { value: 'beta', label: 'تجريبي' },
  { value: 'coming_soon', label: 'قريباً' },
  { value: 'hidden', label: 'مخفي' },
];

const SETTING_KEY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'بدون ربط بإعداد تلقائي' },
  { value: 'submissions_enabled', label: 'استقبال الرسايل الجديدة' },
  { value: 'replies_enabled', label: 'الردود المجهولة' },
  { value: 'reactions_enabled', label: 'التفاعلات الخفيفة' },
  { value: 'scheduled_messages_enabled', label: 'الرسايل المؤجلة' },
  { value: 'show_live_stats', label: 'عداد المتواجدين والإحصاءات' },
  { value: 'show_quran_card', label: 'بطاقة التذكير القرآني' },
  { value: 'show_trending_names', label: 'الأسماء المتداولة' },
];

interface FeatureFormState {
  slug: string;
  titleAr: string;
  descriptionAr: string;
  category: FeatureCategory;
  iconName: string;
  addedAt: string;
  version: string;
  status: FeatureStatus;
  isFeatured: boolean;
  settingKey: string;
  ctaLabelAr: string;
  ctaHref: string;
  sortOrder: number;
  source: 'system' | 'custom';
  isVisible: boolean;
  isExistingInDb: boolean;
}

function emptyForm(): FeatureFormState {
  return {
    slug: '',
    titleAr: '',
    descriptionAr: '',
    category: 'experience',
    iconName: 'Sparkles',
    addedAt: new Date().toISOString().slice(0, 10),
    version: 'v1.6',
    status: 'live',
    isFeatured: false,
    settingKey: '',
    ctaLabelAr: '',
    ctaHref: '',
    sortOrder: 400,
    source: 'custom',
    isVisible: true,
    isExistingInDb: false,
  };
}

function recordToForm(record: SiteFeatureRecord): FeatureFormState {
  return {
    slug: record.slug,
    titleAr: record.titleAr,
    descriptionAr: record.descriptionAr,
    category: record.category,
    iconName: record.iconName,
    addedAt: record.addedAt,
    version: record.version ?? '',
    status: record.status,
    isFeatured: record.isFeatured,
    settingKey: record.settingKey ?? '',
    ctaLabelAr: record.ctaLabelAr ?? '',
    ctaHref: record.ctaHref ?? '',
    sortOrder: record.sortOrder,
    source: record.source,
    isVisible: record.isVisible,
    isExistingInDb: true,
  };
}

export function AdminFeaturesTab({ onToast }: AdminFeaturesTabProps) {
  const [features, setFeatures] = useState<SiteFeatureRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FeatureCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | FeatureStatus>('all');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'visible' | 'hidden'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FeatureFormState>(() => emptyForm());
  const [saving, setSaving] = useState(false);

  const loadFeatures = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAdminSiteFeatures();
      setFeatures(list);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر تحميل المميزات', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadFeatures();
  }, [loadFeatures]);

  const filteredFeatures = useMemo(() => {
    const q = search.trim().toLowerCase();
    return features.filter((f) => {
      if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && f.status !== statusFilter) return false;
      if (visibilityFilter === 'visible' && (!f.isVisible || f.status === 'hidden')) return false;
      if (visibilityFilter === 'hidden' && f.isVisible && f.status !== 'hidden') return false;
      if (!q) return true;
      return (
        f.titleAr.toLowerCase().includes(q) ||
        f.descriptionAr.toLowerCase().includes(q) ||
        f.slug.toLowerCase().includes(q)
      );
    });
  }, [features, search, categoryFilter, statusFilter, visibilityFilter]);

  const handleSyncFromCode = async () => {
    setSyncing(true);
    try {
      const result = await adminSyncFeaturesFromRegistry();
      if (result.createdCount > 0) {
        onToast(`انضافت ${result.createdCount} ميزة جديدة تلقائياً!`, 'success');
      } else if (result.updatedCount > 0) {
        onToast(`تم تحديث ${result.updatedCount} ميزة من الكود (مع الحفاظ على تعديلاتك).`, 'success');
      } else {
        onToast('كل المميزات محدثة ومطابقة لسجل الكود الحالي.', 'info');
      }
      await loadFeatures();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّرت المزامنة من الكود', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const openCreateModal = () => {
    setForm(emptyForm());
    setModalOpen(true);
  };

  const openEditModal = (record: SiteFeatureRecord) => {
    setForm(recordToForm(record));
    setModalOpen(true);
  };

  const handleSaveForm = async (e: FormEvent) => {
    e.preventDefault();
    if (form.ctaHref.trim() && !isSafeInternalFeatureHref(form.ctaHref.trim())) {
      onToast('رابط الزر لازم يكون مسار داخلي يبدأ بـ / فقط (مثل /send أو /to/سارة).', 'error');
      return;
    }
    setSaving(true);
    try {
      await adminSaveSiteFeature({
        slug: form.slug,
        titleAr: form.titleAr,
        descriptionAr: form.descriptionAr,
        category: form.category,
        iconName: form.iconName,
        addedAt: form.addedAt,
        version: form.version || null,
        status: form.status,
        isFeatured: form.isFeatured,
        settingKey: form.settingKey || null,
        ctaLabelAr: form.ctaLabelAr || null,
        ctaHref: form.ctaHref.trim() || null,
        sortOrder: Number(form.sortOrder) || 100,
        source: form.source,
        isVisible: form.isVisible,
        isExistingInDb: form.isExistingInDb,
      });
      onToast(
        form.source === 'custom' && !form.isExistingInDb
          ? 'انضافت الميزة الجديدة وبتظهر فوراً في /features!'
          : 'حفظنا تعديلات الميزة بنجاح.',
        'success',
      );
      setModalOpen(false);
      await loadFeatures();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ما قدرنا نحفظ الميزة', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleVisibility = async (record: SiteFeatureRecord) => {
    setBusySlug(record.slug);
    try {
      await adminSaveSiteFeature({
        slug: record.slug,
        titleAr: record.titleAr,
        descriptionAr: record.descriptionAr,
        category: record.category,
        iconName: record.iconName,
        addedAt: record.addedAt,
        version: record.version ?? null,
        status: record.status,
        isFeatured: record.isFeatured,
        settingKey: record.settingKey ?? null,
        ctaLabelAr: record.ctaLabelAr ?? null,
        ctaHref: record.ctaHref ?? null,
        sortOrder: record.sortOrder,
        source: record.source,
        isVisible: !record.isVisible,
        isExistingInDb: true,
      });
      onToast(!record.isVisible ? 'تم إظهار الميزة في /features' : 'تم إخفاء الميزة مؤقتاً', 'success');
      await loadFeatures();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر تحديث حالة الإظهار', 'error');
    } finally {
      setBusySlug(null);
    }
  };

  const handleResetToCode = async (slug: string) => {
    setBusySlug(slug);
    try {
      await adminResetSystemFeature(slug);
      onToast('تم إرجاع الميزة للنص الافتراضي من الكود.', 'success');
      await loadFeatures();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر إرجاع الميزة للنص الافتراضي', 'error');
    } finally {
      setBusySlug(null);
    }
  };

  const handleDeleteCustom = async (slug: string) => {
    setBusySlug(slug);
    try {
      await adminDeleteSiteFeature(slug);
      onToast('تم حذف الميزة المخصّصة نهائياً.', 'success');
      setConfirmDeleteSlug(null);
      await loadFeatures();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذّر حذف الميزة', 'error');
    } finally {
      setBusySlug(null);
    }
  };

  const ctaHrefInvalid = form.ctaHref.trim().length > 0 && !isSafeInternalFeatureHref(form.ctaHref);

  return (
    <div dir="rtl" className="space-y-5">
      {/* Header Actions */}
      <div className="rounded-2xl bg-white dark:bg-[#22191B] border border-[#E4DBC3] dark:border-[#3A262B] p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-extrabold text-[#36171D] dark:text-[#F8F6EF] flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#C42348]" aria-hidden="true" />
            <span>إدارة مميزات حِزْمَة</span>
          </h2>
          <p className="text-xs sm:text-sm text-[#6E4F55] dark:text-[#D6C9C4]">
            أي ميزة جديدة بالكود تظهر تلقائياً في{' '}
            <span dir="ltr" className="inline-block font-mono font-semibold text-[#791C2E] dark:text-[#F4B8C4]">
              /features
            </span>
            ، ومن هنا تقدر تخصّصها أو تضيف مميزات جديدة بدون تعديل كود.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleSyncFromCode}
            disabled={syncing}
            className="min-h-[42px] px-4 rounded-xl bg-[#EDE8D0] hover:bg-[#DFD8BE] dark:bg-[#332428] dark:hover:bg-[#443137] text-[#36171D] dark:text-[#F8F6EF] text-xs sm:text-sm font-bold flex items-center gap-2 transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{syncing ? 'جاري المزامنة...' : 'مزامنة المميزات من الكود'}</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[42px] px-4 rounded-xl bg-[#791C2E] hover:bg-[#C42348] text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>إضافة ميزة</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl bg-white dark:bg-[#22191B] border border-[#E4DBC3] dark:border-[#3A262B] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#8C6D73] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالعنوان أو slug..."
            className="w-full min-h-[42px] rounded-xl bg-[#F8F6EF] dark:bg-[#181213] border border-[#DFD8BE] dark:border-[#3A262B] ps-9 pe-3 text-sm text-[#36171D] dark:text-[#F8F6EF] focus:outline-none focus:border-[#C42348]"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | FeatureCategory)}
          aria-label="تصفية حسب القسم"
          className="min-h-[42px] rounded-xl bg-[#F8F6EF] dark:bg-[#181213] border border-[#DFD8BE] dark:border-[#3A262B] px-3 text-sm text-[#36171D] dark:text-[#F8F6EF]"
        >
          <option value="all">كل الأقسام</option>
          {FEATURE_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | FeatureStatus)}
          aria-label="تصفية حسب الحالة"
          className="min-h-[42px] rounded-xl bg-[#F8F6EF] dark:bg-[#181213] border border-[#DFD8BE] dark:border-[#3A262B] px-3 text-sm text-[#36171D] dark:text-[#F8F6EF]"
        >
          <option value="all">كل الحالات</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>

        <select
          value={visibilityFilter}
          onChange={(e) => setVisibilityFilter(e.target.value as 'all' | 'visible' | 'hidden')}
          aria-label="تصفية حسب الظهور"
          className="min-h-[42px] rounded-xl bg-[#F8F6EF] dark:bg-[#181213] border border-[#DFD8BE] dark:border-[#3A262B] px-3 text-sm text-[#36171D] dark:text-[#F8F6EF]"
        >
          <option value="all">الكل (الظاهر والمخفي)</option>
          <option value="visible">الظاهرة فقط</option>
          <option value="hidden">المخفية فقط</option>
        </select>
      </div>

      {/* Features List */}
      {loading ? (
        <BrandLoader variant="section" label="نحمّل سجل المميزات..." />
      ) : filteredFeatures.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#22191B] border border-[#E4DBC3] dark:border-[#3A262B] p-10 text-center text-sm text-[#6E4F55] dark:text-[#D6C9C4]">
          ما لقينا ميزات مطابقة للبحث أو التصفية الحالية.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredFeatures.map((item) => {
            const isBusy = busySlug === item.slug;
            const isHidden = !item.isVisible || item.status === 'hidden';
            const isNew = isFeatureNew(item.addedAt);
            return (
              <div
                key={item.slug}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
                  isHidden
                    ? 'bg-stone-100/70 dark:bg-[#1C1617] border-stone-300 dark:border-stone-700 opacity-80'
                    : 'bg-white dark:bg-[#22191B] border-[#E4DBC3] dark:border-[#3A262B]'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[#EDE8D0]/80 dark:bg-[#332428] text-[#791C2E] dark:text-[#F4B8C4] flex items-center justify-center shrink-0">
                        <FeatureIcon name={item.iconName} className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-extrabold text-[#36171D] dark:text-[#F8F6EF] leading-snug">
                          {item.titleAr}
                        </h3>
                        <p className="text-[11px] text-[#8C6D73] dark:text-[#B9A8A3] mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>{getFeatureCategoryLabel(item.category)}</span>
                          <span>•</span>
                          <span dir="ltr" className="inline-block font-mono">
                            {item.slug}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                      {item.source === 'custom' ? (
                        <span className="rounded-full bg-[#C42348]/15 text-[#C42348] dark:text-[#F4B8C4] px-2 py-0.5 text-[10px] font-bold">
                          مضافة من الإدارة
                        </span>
                      ) : item.isCustomized ? (
                        <span className="rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-200 px-2 py-0.5 text-[10px] font-bold">
                          معدّلة يدوياً
                        </span>
                      ) : (
                        <span className="rounded-full bg-[#EDE8D0] dark:bg-[#332428] text-[#36171D] dark:text-[#EDE8D0] px-2 py-0.5 text-[10px] font-bold">
                          من الكود
                        </span>
                      )}
                      {isNew && (
                        <span className="rounded-full bg-[#C42348] text-white px-2 py-0.5 text-[10px] font-bold">
                          جديد
                        </span>
                      )}
                      {isHidden && (
                        <span className="rounded-full bg-stone-300 dark:bg-stone-700 text-stone-800 dark:text-stone-100 px-2 py-0.5 text-[10px] font-bold">
                          مخفية
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-[#6E4F55] dark:text-[#D6C9C4] leading-relaxed">
                    {item.descriptionAr}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F0ECDB] dark:border-[#322427]">
                  <div className="flex items-center gap-2 text-[11px] text-[#8C6D73] dark:text-[#B9A8A3]">
                    <span>التاريخ: {item.addedAt}</span>
                    {item.isFeatured && (
                      <span className="font-bold text-[#791C2E] dark:text-[#F4B8C4]">• مميزة</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      disabled={isBusy}
                      className="min-h-[34px] px-2.5 rounded-lg text-xs font-bold bg-[#EDE8D0]/80 hover:bg-[#DFD8BE] dark:bg-[#332428] text-[#36171D] dark:text-[#F8F6EF] inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>تعديل</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleVisibility(item)}
                      disabled={isBusy}
                      className="min-h-[34px] px-2.5 rounded-lg text-xs font-bold bg-[#F8F6EF] hover:bg-[#EDE8D0] dark:bg-[#181213] border border-[#DFD8BE] dark:border-[#3A262B] text-[#36171D] dark:text-[#F8F6EF] inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      {item.isVisible ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>إخفاء</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>إظهار</span>
                        </>
                      )}
                    </button>

                    {item.source === 'system' && item.isCustomized && (
                      <button
                        type="button"
                        onClick={() => handleResetToCode(item.slug)}
                        disabled={isBusy}
                        className="min-h-[34px] px-2.5 rounded-lg text-xs font-bold bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-200 inline-flex items-center gap-1 cursor-pointer transition"
                        title="إرجاع للنص الافتراضي من الكود"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>إرجاع للنص الافتراضي من الكود</span>
                      </button>
                    )}

                    {item.source === 'custom' &&
                      (confirmDeleteSlug === item.slug ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteCustom(item.slug)}
                            disabled={isBusy}
                            className="min-h-[34px] px-2.5 rounded-lg text-xs font-bold bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                          >
                            تأكيد الحذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSlug(null)}
                            className="min-h-[34px] px-2 rounded-lg text-xs font-bold bg-stone-200 dark:bg-stone-700 text-stone-800 dark:text-stone-100 cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSlug(item.slug)}
                          disabled={isBusy}
                          className="min-h-[34px] px-2.5 rounded-lg text-xs font-bold bg-red-500/10 hover:bg-red-500/20 text-red-700 dark:text-red-300 inline-flex items-center gap-1 cursor-pointer transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف</span>
                        </button>
                      ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal with Live Preview */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => !saving && setModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-3xl bg-[#F8F6EF] dark:bg-[#181213] border border-[#DFD8BE] dark:border-[#3A262B] shadow-2xl overflow-hidden my-8"
          >
            <div className="flex items-center justify-between px-6 py-4 bg-white dark:bg-[#22191B] border-b border-[#E4DBC3] dark:border-[#3A262B]">
              <h3 className="text-base font-extrabold text-[#36171D] dark:text-[#F8F6EF]">
                {form.isExistingInDb ? 'تعديل الميزة' : 'إضافة ميزة جديدة لـ /features'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-[#6E4F55] hover:bg-[#EDE8D0]/60 dark:hover:bg-[#332428] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              {/* Live Card Preview */}
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-[#7D5C63] dark:text-[#B9A8A3]">معاينة البطاقة</p>
                <div className="rounded-2xl bg-white dark:bg-[#22191B] border border-[#E5DFC7] dark:border-[#3A282D] p-4 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="w-10 h-10 rounded-xl bg-[#EDE8D0]/75 dark:bg-[#332428] text-[#791C2E] dark:text-[#F4B8C4] flex items-center justify-center shrink-0">
                      <FeatureIcon name={form.iconName} className="w-5 h-5" />
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isFeatureNew(form.addedAt) && (
                        <span className="rounded-full bg-[#C42348] text-white px-2.5 py-0.5 text-[11px] font-bold">
                          جديد
                        </span>
                      )}
                      <span className="rounded-full bg-[#791C2E]/10 text-[#791C2E] dark:bg-[#C42348]/20 dark:text-[#F4B8C4] px-2.5 py-0.5 text-[11px] font-bold">
                        {STATUS_OPTIONS.find((s) => s.value === form.status)?.label}
                      </span>
                    </div>
                  </div>
                  <div>
                    <h4 className="text-[15px] font-extrabold text-[#36171D] dark:text-[#F8F6EF]">
                      {form.titleAr || 'عنوان الميزة'}
                    </h4>
                    <p className="text-sm text-[#6E4F55] dark:text-[#D6C9C4] mt-1 leading-relaxed">
                      {form.descriptionAr || 'هنا يظهر الوصف المختصر للميزة باللهجة السعودية.'}
                    </p>
                  </div>
                  {form.ctaHref && !ctaHrefInvalid && (
                    <div className="flex items-center justify-end">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#C42348] dark:text-[#F4B8C4]">
                        {form.ctaLabelAr || 'جرّبها الحين'}
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="space-y-1 text-xs font-bold text-[#36171D] dark:text-[#EDE8D0]">
                  <span>المعرّف بالإنجليزي (slug)</span>
                  <input
                    type="text"
                    dir="ltr"
                    required
                    disabled={form.source === 'system'}
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    placeholder="custom-feature-slug"
                    className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#22191B] border border-[#DFD8BE] dark:border-[#3A262B] px-3 text-sm font-mono disabled:opacity-60"
                  />
                </label>

                <label className="space-y-1 text-xs font-bold text-[#36171D] dark:text-[#EDE8D0]">
                  <span>القسم</span>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value as FeatureCategory })
                    }
                    className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#22191B] border border-[#DFD8BE] dark:border-[#3A262B] px-3 text-sm"
                  >
                    {FEATURE_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1 text-xs font-bold text-[#36171D] dark:text-[#EDE8D0]">
                <span>عنوان الميزة</span>
                <input
                  type="text"
                  required
                  value={form.titleAr}
                  onChange={(e) => setForm({ ...form, titleAr: e.target.value })}
                  placeholder="مثال: تصدير رسايلك كصورة وحدة"
                  className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#22191B] border border-[#DFD8BE] dark:border-[#3A262B] px-3 text-sm"
                />
              </label>

              <label className="block space-y-1 text-xs font-bold text-[#36171D] dark:text-[#EDE8D0]">
                <span>وصف قصير (اللهجة السعودية)</span>
                <textarea
                  required
                  rows={3}
                  value={form.descriptionAr}
                  onChange={(e) => setForm({ ...form, descriptionAr: e.target.value })}
                  placeholder="وصف خفيف وواضح يشرح فائدة الميزة للزائر..."
                  className="w-full rounded-xl bg-white dark:bg-[#22191B] border border-[#DFD8BE] dark:border-[#3A262B] p-3 text-sm"
                />
              </label>

              {/* Allowlisted Icon Picker */}
              <div className="space-y-2">
                <span className="block text-xs font-bold text-[#36171D] dark:text-[#EDE8D0]">
                  اختيار الأيقونة ({form.iconName})
                </span>
                <div className="grid grid-cols-5 sm:grid-cols-8 gap-2 max-h-36 overflow-y-auto p-2 rounded-xl bg-white dark:bg-[#22191B] border border-[#DFD8BE] dark:border-[#3A262B]">
                  {FEATURE_ICON_OPTIONS.map((opt) => {
                    const selected = form.iconName === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setForm({ ...form, iconName: opt.value })}
                        title={opt.labelAr}
                        className={`min-h-[40px] rounded-xl flex items-center justify-center border transition cursor-pointer ${
                          selected
                            ? 'bg-[#791C2E] text-white border-[#791C2E] dark:bg-[#C42348] dark:border-[#C42348]'
                            : 'bg-[#F8F6EF] dark:bg-[#181213] text-[#36171D] dark:text-[#EDE8D0] border-transparent hover:border-[#C42348]/40'
                        }`}
                      >
                        <FeatureIcon name={opt.value} className="w-4 h-4" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <label className="space-y-1 text-xs font-bold text-[#36171D] dark:text-[#EDE8D0]">
                  <span>الحالة</span>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as FeatureStatus })}
                    className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#22191B] border border-[#DFD8BE] dark:border-[#3A262B] px-3 text-sm"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs font-bold text-[#36171D] dark:text-[#EDE8D0]">
                  <span>تاريخ الإضافة</span>
                  <input
                    type="date"
                    dir="ltr"
                    value={form.addedAt}
                    onChange={(e) => setForm({ ...form, addedAt: e.target.value })}
                    className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#22191B] border border-[#DFD8BE] dark:border-[#3A262B] px-3 text-sm"
                  />
                </label>

                <label className="space-y-1 text-xs font-bold text-[#36171D] dark:text-[#EDE8D0]">
                  <span>الترتيب</span>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={form.sortOrder}
                    onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })}
                    className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#22191B] border border-[#DFD8BE] dark:border-[#3A262B] px-3 text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="space-y-1 text-xs font-bold text-[#36171D] dark:text-[#EDE8D0]">
                  <span>نص الزر (اختياري)</span>
                  <input
                    type="text"
                    value={form.ctaLabelAr}
                    onChange={(e) => setForm({ ...form, ctaLabelAr: e.target.value })}
                    placeholder="جرّبها الحين"
                    className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#22191B] border border-[#DFD8BE] dark:border-[#3A262B] px-3 text-sm"
                  />
                </label>

                <label className="space-y-1 text-xs font-bold text-[#36171D] dark:text-[#EDE8D0]">
                  <span>رابط الزر الداخلي (يبدأ بـ / فقط)</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={form.ctaHref}
                    onChange={(e) => setForm({ ...form, ctaHref: e.target.value })}
                    placeholder="/send أو /#search"
                    className={`w-full min-h-[42px] rounded-xl bg-white dark:bg-[#22191B] border px-3 text-sm font-mono ${
                      ctaHrefInvalid
                        ? 'border-red-500 text-red-700'
                        : 'border-[#DFD8BE] dark:border-[#3A262B]'
                    }`}
                  />
                  {ctaHrefInvalid && (
                    <span className="text-[11px] font-medium text-red-600">
                      مسموح بالمسارات الداخلية فقط (يبدأ بـ / بدون روابط خارجية).
                    </span>
                  )}
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="space-y-1 text-xs font-bold text-[#36171D] dark:text-[#EDE8D0]">
                  <span>الإصدار (اختياري)</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={form.version}
                    onChange={(e) => setForm({ ...form, version: e.target.value })}
                    placeholder="v1.6"
                    className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#22191B] border border-[#DFD8BE] dark:border-[#3A262B] px-3 text-sm font-mono"
                  />
                </label>

                <label className="space-y-1 text-xs font-bold text-[#36171D] dark:text-[#EDE8D0]">
                  <span>ربط بحالة إعداد حي (اختياري)</span>
                  <select
                    value={form.settingKey}
                    onChange={(e) => setForm({ ...form, settingKey: e.target.value })}
                    className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#22191B] border border-[#DFD8BE] dark:border-[#3A262B] px-3 text-sm"
                  >
                    {SETTING_KEY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-[#36171D] dark:text-[#EDE8D0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isFeatured}
                    onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
                    className="w-4 h-4 accent-[#C42348]"
                  />
                  <span>ميزة بارزة بأعلى الصفحة</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-bold text-[#36171D] dark:text-[#EDE8D0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isVisible}
                    onChange={(e) => setForm({ ...form, isVisible: e.target.checked })}
                    className="w-4 h-4 accent-[#C42348]"
                  />
                  <span>ظاهرة للزوار</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E4DBC3] dark:border-[#3A262B]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                  className="min-h-[42px] px-4 rounded-xl bg-[#EDE8D0] dark:bg-[#332428] text-[#36171D] dark:text-[#F8F6EF] text-sm font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving || ctaHrefInvalid}
                  className="min-h-[42px] px-5 rounded-xl bg-[#791C2E] hover:bg-[#C42348] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'جاري الحفظ...' : 'حفظ الميزة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
