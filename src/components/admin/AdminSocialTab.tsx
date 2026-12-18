import React, { useState } from 'react';
import { Check, Plus, Save, Trash2, X } from 'lucide-react';
import type { AdminSettingsData } from '../../lib/firestore-service.ts';
import {
  extractXHandle,
  normalizeSafeEmail,
  normalizeSocialLink,
  normalizeSupportAccountHref,
} from '../../shared/social.ts';
import type { SupportAccountItem, SupportAccountType } from '../../types.ts';
import { BrandLoader } from '../BrandLoader.tsx';
import { SocialContactHub } from '../SocialContactHub.tsx';

interface AdminSocialTabProps {
  settings: AdminSettingsData;
  onSave: (next: AdminSettingsData) => Promise<void>;
}

const SOCIAL_FIELDS: Array<{
  key: 'socialX' | 'socialInstagram' | 'socialTiktok' | 'socialYoutube' | 'socialSnapchat';
  label: string;
  placeholder: string;
  platform: 'x' | 'instagram' | 'tiktok' | 'youtube' | 'snapchat';
}> = [
  { key: 'socialX', label: 'منصة إكس (X)', placeholder: '@hezma_sa أو https://x.com/hezma_sa', platform: 'x' },
  { key: 'socialInstagram', label: 'إنستغرام', placeholder: '@hezma_sa أو https://instagram.com/hezma_sa', platform: 'instagram' },
  { key: 'socialTiktok', label: 'تيك توك', placeholder: '@hezma_sa أو https://tiktok.com/@hezma_sa', platform: 'tiktok' },
  { key: 'socialYoutube', label: 'يوتيوب', placeholder: '@hezma_sa أو https://youtube.com/@hezma_sa', platform: 'youtube' },
  { key: 'socialSnapchat', label: 'سناب شات', placeholder: 'hezma_sa أو https://www.snapchat.com/add/hezma_sa', platform: 'snapchat' },
];

const SUPPORT_TYPES: Array<{ value: SupportAccountType; label: string; placeholder: string }> = [
  { value: 'x', label: 'حساب X', placeholder: '@hezma_support' },
  { value: 'whatsapp', label: 'واتساب', placeholder: '9665XXXXXXXX أو https://wa.me/...' },
  { value: 'telegram', label: 'تيليجرام', placeholder: '@hezma_support' },
  { value: 'email', label: 'بريد إلكتروني', placeholder: 'help@hezma.sa' },
  { value: 'link', label: 'رابط خارجي (HTTPS)', placeholder: 'https://support.hezma.sa' },
];

export const AdminSocialTab: React.FC<AdminSocialTabProps> = ({ settings, onSave }) => {
  const [draft, setDraft] = useState<AdminSettingsData>({
    ...settings,
    supportAccounts: settings.supportAccounts ? [...settings.supportAccounts] : [],
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);

  const handleAddAccount = () => {
    const id = `sa_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    setDraft((prev) => ({
      ...prev,
      supportAccounts: [
        ...(prev.supportAccounts ?? []),
        { id, label: '', type: 'whatsapp', value: '' },
      ],
    }));
  };

  const handleUpdateAccount = (idx: number, patch: Partial<SupportAccountItem>) => {
    setDraft((prev) => {
      const next = [...(prev.supportAccounts ?? [])];
      const current = next[idx];
      if (!current) return prev;
      next[idx] = { ...current, ...patch };
      return { ...prev, supportAccounts: next };
    });
  };

  const handleRemoveAccount = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      supportAccounts: (prev.supportAccounts ?? []).filter((_, i) => i !== idx),
    }));
  };

  const handleSave = async () => {
    setError(null);
    setSavedOk(false);

    for (const f of SOCIAL_FIELDS) {
      const val = (draft[f.key] ?? '').trim();
      if (val && !normalizeSocialLink(f.platform, val)) {
        setError(`قيمة ${f.label} غير صالحة. أدخل رابط https:// رسمي أو اسم المستخدم فقط.`);
        return;
      }
    }
    if (draft.contactEmail.trim() && !normalizeSafeEmail(draft.contactEmail)) {
      setError('بريد التواصل العام غير صالح.');
      return;
    }
    if (draft.supportEmail.trim() && !normalizeSafeEmail(draft.supportEmail)) {
      setError('بريد الدعم الفني غير صالح.');
      return;
    }
    for (const acc of draft.supportAccounts ?? []) {
      if (!acc.label.trim() && !acc.value.trim()) continue;
      if (!acc.label.trim() || !acc.value.trim() || !normalizeSupportAccountHref(acc)) {
        setError(`تأكد من صحة بيانات حساب الدعم: ${acc.label || '(بدون عنوان)'}`);
        return;
      }
    }

    setSaving(true);
    try {
      await onSave(draft);
      setSavedOk(true);
      window.setTimeout(() => setSavedOk(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر حفظ الروابط');
    } finally {
      setSaving(false);
    }
  };

  const xHandle = extractXHandle(draft.socialX);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#791C2E] dark:text-[#F8F6EF]">
              روابط التواصل والدعم الرسمية
            </h2>
            <p className="text-xs text-[#6E4F55] dark:text-[#D6C9C4] mt-0.5">
              أي حقل يُترك فارغاً يُخفى تلقائياً من الموقع بالكامل. عند ضبط حساب X يُضاف تلقائياً في مشاركات منصة X.
            </p>
          </div>
          {xHandle && (
            <span className="px-2.5 py-1 rounded-lg bg-[#EDE8D0] dark:bg-[#2A151A] text-[#791C2E] dark:text-[#F4B8C4] text-xs font-bold ltr-isolate">
              @{xHandle}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {SOCIAL_FIELDS.map((field) => {
            const val = draft[field.key] ?? '';
            const normalized = val.trim() ? normalizeSocialLink(field.platform, val) : null;
            return (
              <div key={field.key} className="space-y-1.5">
                <label className="block text-xs font-bold text-[#36171D] dark:text-[#F8F6EF]">
                  {field.label}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    dir="ltr"
                    value={val}
                    onChange={(e) => setDraft((p) => ({ ...p, [field.key]: e.target.value }))}
                    placeholder={field.placeholder}
                    className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-sm text-start focus:border-[#C42348] focus:outline-none"
                  />
                  {val && (
                    <button
                      type="button"
                      onClick={() => setDraft((p) => ({ ...p, [field.key]: '' }))}
                      title="مسح الحقل"
                      className="min-h-[42px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-[#6E4F55] hover:text-red-600 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
                {val.trim() && (
                  <p className={`text-[11px] ${normalized ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                    {normalized ? (
                      <>
                        سيظهر كـ <span className="ltr-isolate font-mono">{normalized.url}</span>
                      </>
                    ) : (
                      'الرابط أو المعرف غير صالح'
                    )}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#E4DBC3]/70 dark:border-[#3A262B]/70">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#36171D] dark:text-[#F8F6EF]">
              البريد الإلكتروني للتواصل العام
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="email"
                dir="ltr"
                value={draft.contactEmail}
                onChange={(e) => setDraft((p) => ({ ...p, contactEmail: e.target.value }))}
                placeholder="hello@hezma.sa"
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-sm text-start focus:border-[#C42348] focus:outline-none"
              />
              {draft.contactEmail && (
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, contactEmail: '' }))}
                  className="min-h-[42px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-[#6E4F55] hover:text-red-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#36171D] dark:text-[#F8F6EF]">
              البريد الإلكتروني للدعم الفني
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="email"
                dir="ltr"
                value={draft.supportEmail}
                onChange={(e) => setDraft((p) => ({ ...p, supportEmail: e.target.value }))}
                placeholder="support@hezma.sa"
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-sm text-start focus:border-[#C42348] focus:outline-none"
              />
              {draft.supportEmail && (
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, supportEmail: '' }))}
                  className="min-h-[42px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-[#6E4F55] hover:text-red-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Dynamic Repeatable Support Accounts */}
      <div className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#791C2E] dark:text-[#F8F6EF]">
              حسابات الدعم الإضافية
            </h3>
            <p className="text-xs text-[#6E4F55] dark:text-[#D6C9C4]">
              أضف قنوات دعم مخصصة (واتساب، تيليجرام، X، بريد، أو رابط HTTPS).
            </p>
          </div>
          <button
            type="button"
            disabled={(draft.supportAccounts?.length ?? 0) >= 10}
            onClick={handleAddAccount}
            className="min-h-[38px] px-3 rounded-xl bg-[#EDE8D0] dark:bg-[#2A151A] text-[#791C2E] dark:text-[#F4B8C4] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة حساب</span>
          </button>
        </div>

        {(draft.supportAccounts?.length ?? 0) === 0 ? (
          <p className="text-xs text-[#6E4F55] dark:text-[#D6C9C4] py-3 text-center rounded-xl border border-dashed border-[#E4DBC3] dark:border-[#3A262B]">
            لا توجد حسابات دعم إضافية حالياً — لن يظهر هذا القسم للزوار.
          </p>
        ) : (
          <div className="space-y-3">
            {(draft.supportAccounts ?? []).map((acc, idx) => {
              const typeMeta = SUPPORT_TYPES.find((t) => t.value === acc.type) ?? SUPPORT_TYPES[0];
              return (
                <div
                  key={acc.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-3 rounded-xl bg-[#F8F6EF] dark:bg-[#181213] border border-[#E4DBC3] dark:border-[#3A262B]"
                >
                  <input
                    type="text"
                    value={acc.label}
                    onChange={(e) => handleUpdateAccount(idx, { label: e.target.value })}
                    placeholder="العنوان (مثال: دعم واتساب)"
                    className="sm:col-span-4 min-h-[38px] px-3 rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] text-xs focus:border-[#C42348] focus:outline-none"
                  />
                  <select
                    value={acc.type}
                    onChange={(e) =>
                      handleUpdateAccount(idx, { type: e.target.value as SupportAccountType })
                    }
                    className="sm:col-span-3 min-h-[38px] px-2.5 rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] text-xs focus:border-[#C42348] focus:outline-none"
                  >
                    {SUPPORT_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    dir="ltr"
                    value={acc.value}
                    onChange={(e) => handleUpdateAccount(idx, { value: e.target.value })}
                    placeholder={typeMeta.placeholder}
                    className="sm:col-span-4 min-h-[38px] px-3 rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] text-xs text-start focus:border-[#C42348] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveAccount(idx)}
                    aria-label="حذف حساب الدعم"
                    className="sm:col-span-1 min-h-[38px] flex items-center justify-center rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Live Preview */}
      <div className="space-y-2">
        <p className="text-xs font-bold text-[#6E4F55] dark:text-[#D6C9C4]">
          معاينة فورية (تظهر للزوار فقط عند وجود قيمة صالحة):
        </p>
        <SocialContactHub config={draft} variant="card" />
      </div>

      {error && (
        <p role="alert" className="text-xs font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 p-3 rounded-xl border border-red-200 dark:border-red-900">
          {error}
        </p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="min-h-[44px] px-6 rounded-xl bg-[#C42348] hover:bg-[#791C2E] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {saving ? <BrandLoader variant="button" /> : savedOk ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
          <span>{saving ? 'جاري الحفظ...' : savedOk ? 'انحفظت الروابط ✓' : 'حفظ روابط التواصل والدعم'}</span>
        </button>
      </div>
    </div>
  );
};
