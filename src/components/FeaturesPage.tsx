import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  Search,
  Send,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  FEATURE_CATEGORIES,
  FEATURES_REGISTRY,
  getFeatureCategoryLabel,
} from '../config/features-registry';
import {
  groupFeaturesByMonth,
  isFeatureNew,
  isSafeInternalFeatureHref,
  mergeFeaturesWithRegistry,
  resolveFeatureDynamicCopy,
  resolveFeatureEffectiveStatus,
  type EffectiveFeatureStatus,
} from '../lib/features-sync';
import { fetchPublicSiteFeatures } from '../lib/firestore-service';
import type { FeatureCategory, SiteFeatureRecord, SitePublicConfig } from '../types';
import { HezmaLoader } from './BrandLoader';
import { FeatureIcon } from './FeatureIcon';
import { HezmaLogo } from './HezmaLogo';
import { QuranVerseCard } from './QuranVerseCard';

interface FeaturesPageProps {
  siteConfig: SitePublicConfig;
  onNavigate: (path: string) => void;
  onFocusSearch: () => void;
  onOpenCompose: () => void;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type FilterKey = 'all' | 'new' | FeatureCategory;

const STATUS_BADGE: Record<
  EffectiveFeatureStatus,
  { label: string; className: string }
> = {
  live: {
    label: 'شغّال الحين',
    className:
      'bg-[#791C2E]/10 text-[#791C2E] border-[#791C2E]/20 dark:bg-[#C42348]/18 dark:text-[#F4B8C4] dark:border-[#C42348]/30',
  },
  beta: {
    label: 'تجريبي',
    className:
      'bg-amber-500/10 text-amber-800 border-amber-500/25 dark:bg-amber-400/15 dark:text-amber-200 dark:border-amber-400/30',
  },
  coming_soon: {
    label: 'قريباً',
    className:
      'bg-[#EDE8D0] text-[#36171D] border-[#D8D0B2] dark:bg-[#2F2325] dark:text-[#EDE8D0] dark:border-[#49373B]',
  },
  paused: {
    label: 'موقف مؤقتاً',
    className:
      'bg-stone-200/80 text-stone-700 border-stone-300 dark:bg-stone-800/70 dark:text-stone-300 dark:border-stone-700',
  },
};

function formatDateShortAr(isoDate: string): string {
  const parsed = new Date(isoDate.length === 10 ? `${isoDate}T00:00:00Z` : isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat('ar-SA', { day: 'numeric', month: 'long', year: 'numeric' }).format(
    parsed,
  );
}

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string): () => void {
  const selector = `meta[${attr}="${key}"]`;
  const existing = document.head.querySelector(selector) as HTMLMetaElement | null;
  if (existing) {
    const prev = existing.getAttribute('content') ?? '';
    existing.setAttribute('content', content);
    return () => existing.setAttribute('content', prev);
  }
  const el = document.createElement('meta');
  el.setAttribute(attr, key);
  el.setAttribute('content', content);
  document.head.appendChild(el);
  return () => el.remove();
}

export const FeaturesPage: React.FC<FeaturesPageProps> = ({
  siteConfig,
  onNavigate,
  onFocusSearch,
  onOpenCompose,
  onShowToast,
}) => {
  const [features, setFeatures] = useState<SiteFeatureRecord[]>(() =>
    mergeFeaturesWithRegistry([], FEATURES_REGISTRY, { includeHidden: false }),
  );
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<FilterKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedShare, setCopiedShare] = useState(false);

  // Sync dynamic <title> and OpenGraph metadata for /features
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'مميزات حِزْمَة | وش يميز منصتنا؟';

    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://hezma.sa';
    const cleanups = [
      upsertMetaTag(
        'name',
        'description',
        'كل مميزات منصة حِزْمَة بمكان واحد: رسايل مجهولة بخصوصية كاملة، كود سري للتعديل والحذف، بحث ذكي بالاسم فقط، وبطاقات ستوري بـ QR.',
      ),
      upsertMetaTag('property', 'og:title', 'مميزات حِزْمَة | وش يميز منصتنا؟'),
      upsertMetaTag(
        'property',
        'og:description',
        'تعرّف على كل شي يميز حِزْمَة وآخر الإضافات والتحديثات أول بأول.',
      ),
      upsertMetaTag('property', 'og:image', `${origin}/api/og/features`),
    ];

    return () => {
      document.title = prevTitle;
      cleanups.forEach((fn) => fn());
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchPublicSiteFeatures()
      .then((records) => {
        if (active) setFeatures(records);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const enrichedFeatures = useMemo(() => {
    return features.map((feature) => {
      const effectiveStatus = resolveFeatureEffectiveStatus(feature, siteConfig);
      const isNew = isFeatureNew(feature.addedAt);
      const dynamicDescription = resolveFeatureDynamicCopy(feature, siteConfig);
      return { feature, effectiveStatus, isNew, dynamicDescription };
    });
  }, [features, siteConfig]);

  const liveCount = useMemo(
    () => enrichedFeatures.filter((item) => item.effectiveStatus === 'live').length,
    [enrichedFeatures],
  );
  const newCount = useMemo(
    () => enrichedFeatures.filter((item) => item.isNew).length,
    [enrichedFeatures],
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedFeatures.filter(({ feature, dynamicDescription, isNew }) => {
      if (activeFilter === 'new' && !isNew) return false;
      if (activeFilter !== 'all' && activeFilter !== 'new' && feature.category !== activeFilter) {
        return false;
      }
      if (!q) return true;
      const catLabel = getFeatureCategoryLabel(feature.category).toLowerCase();
      return (
        feature.titleAr.toLowerCase().includes(q) ||
        dynamicDescription.toLowerCase().includes(q) ||
        catLabel.includes(q)
      );
    });
  }, [enrichedFeatures, activeFilter, searchQuery]);

  const isDefaultView = activeFilter === 'all' && searchQuery.trim().length === 0;

  const featuredItems = useMemo(
    () =>
      isDefaultView
        ? enrichedFeatures.filter(({ feature }) => feature.isFeatured).slice(0, 6)
        : [],
    [enrichedFeatures, isDefaultView],
  );

  const timelineGroups = useMemo(() => groupFeaturesByMonth(features), [features]);

  const handleFeatureCta = (href: string) => {
    if (!isSafeInternalFeatureHref(href)) return;
    if (href === '/#search') {
      onFocusSearch();
      return;
    }
    if (href === '/send') {
      onOpenCompose();
      return;
    }
    onNavigate(href);
  };

  const handleShareFeaturesPage = async () => {
    const shareUrl = 'https://hezma.sa/features';
    const shareText =
      'شوف كل مميزات حِزْمَة بمكان واحد.. رسايل مجهولة بخصوصية كاملة وبحث بالاسم فقط:\nhttps://hezma.sa/features';
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = shareUrl;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setCopiedShare(true);
      onShowToast?.('نسخنا رابط مميزات حِزْمَة.. شاركه مع اللي تحب!', 'success');
      window.setTimeout(() => setCopiedShare(false), 2400);
    } catch {
      onShowToast?.('ما قدرنا ننسخ الرابط، جرّب تنسخه من شريط العنوان.', 'error');
    }
  };

  const filterChips: Array<{ key: FilterKey; label: string; count?: number }> = [
    { key: 'all', label: 'الكل', count: enrichedFeatures.length },
    ...(newCount > 0 ? [{ key: 'new' as FilterKey, label: 'جديد', count: newCount }] : []),
    ...FEATURE_CATEGORIES.map((c) => ({
      key: c.value as FilterKey,
      label: c.label,
      count: enrichedFeatures.filter((item) => item.feature.category === c.value).length,
    })),
  ];

  if (loading) {
    return <HezmaLoader variant="page" size="md" label="نحمّل لك مميزات حِزْمَة..." />;
  }

  return (
    <div dir="rtl" className="w-full max-w-5xl mx-auto px-4 sm:px-6 pb-20 pt-4 sm:pt-8 space-y-8 sm:space-y-10">
      {/* 1. Hero Section */}
      <section className="relative overflow-hidden rounded-[28px] bg-[#FFFFFF] dark:bg-[#22191B] border border-[#E5DFC7] dark:border-[#3A282D] p-6 sm:p-10 shadow-sm">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -start-24 w-64 h-64 rounded-full bg-[#791C2E]/8 dark:bg-[#C42348]/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -end-24 w-64 h-64 rounded-full bg-[#EDE8D0]/80 dark:bg-[#791C2E]/20 blur-3xl"
        />

        <div className="relative flex flex-col items-start gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <HezmaLogo size="sm" variant="auto" />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EDE8D0] dark:bg-[#332428] border border-[#DFD8BE] dark:border-[#49343A] px-3 py-1 text-xs font-bold text-[#791C2E] dark:text-[#F4B8C4]">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              كل شي في حِزْمَة
            </span>
          </div>

          <div className="space-y-2.5 max-w-2xl">
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#36171D] dark:text-[#F8F6EF] leading-tight">
              كل اللي يميز حِزْمَة.. بمكان واحد
            </h1>
            <p className="text-sm sm:text-base text-[#6E4F55] dark:text-[#D6C9C4] leading-relaxed">
              منصة رسايل مجهولة مصمّمة بخصوصية كاملة وبساطة تفتح النفس. هنا تلاقي كل ميزة شغّالة
              وآخر الإضافات والتحديثات أول بأول.
            </p>
          </div>

          {/* Live Counters */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#791C2E]/8 dark:bg-[#C42348]/18 border border-[#791C2E]/15 dark:border-[#C42348]/30 px-3.5 py-1.5 text-xs sm:text-sm font-bold text-[#791C2E] dark:text-[#F8F6EF]">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-[#C42348] motion-safe:animate-pulse"
              />
              {liveCount} ميزة شغّالة
            </span>

            {newCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C42348] text-white px-3.5 py-1.5 text-xs sm:text-sm font-bold shadow-xs">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                {newCount} إضافة جديدة هالشهر
              </span>
            )}
          </div>
        </div>
      </section>

      {/* 2. Sticky Filter & Search Bar */}
      <section
        aria-label="تصفية وبحث المميزات"
        className="sticky top-[68px] z-20 rounded-2xl bg-[#F8F6EF]/92 dark:bg-[#181213]/92 backdrop-blur-md border border-[#E5DFC7] dark:border-[#342327] p-3 sm:p-4 shadow-sm space-y-3"
      >
        <div className="relative">
          <Search
            className="w-4 h-4 text-[#8C6D73] dark:text-[#B9A8A3] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="دوّر عن ميزة..."
            aria-label="دوّر عن ميزة"
            className="w-full min-h-[44px] rounded-xl bg-[#FFFFFF] dark:bg-[#22191B] border border-[#DFD8BE] dark:border-[#3A282D] ps-10 pe-10 py-2.5 text-base text-[#36171D] dark:text-[#F8F6EF] placeholder:text-[#96787D] dark:placeholder:text-[#9E8B86] focus:outline-none focus:ring-2 focus:ring-[#C42348]/40 focus:border-[#C42348] transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="مسح البحث"
              className="w-9 h-9 rounded-lg flex items-center justify-center absolute top-1/2 -translate-y-1/2 end-1.5 text-[#7D5C63] hover:text-[#791C2E] dark:text-[#CBBAB5] dark:hover:text-[#F8F6EF] transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {filterChips.map((chip) => {
            const active = activeFilter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => setActiveFilter(chip.key)}
                className={[
                  'shrink-0 min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border transition cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5',
                  active
                    ? 'bg-[#791C2E] text-white border-[#791C2E] dark:bg-[#C42348] dark:border-[#C42348] shadow-xs'
                    : 'bg-[#FFFFFF] text-[#36171D] border-[#DFD8BE] hover:border-[#C42348]/50 hover:text-[#791C2E] dark:bg-[#22191B] dark:text-[#EDE8D0] dark:border-[#3A282D] dark:hover:border-[#C42348]/50',
                ].join(' ')}
                aria-pressed={active}
              >
                {chip.key === 'new' && <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />}
                <span>{chip.label}</span>
                {typeof chip.count === 'number' && (
                  <span
                    className={[
                      'text-[11px] font-semibold px-1.5 py-0.5 rounded-full',
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-[#EDE8D0] text-[#791C2E] dark:bg-[#332428] dark:text-[#E5C9CF]',
                    ].join(' ')}
                  >
                    {chip.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Featured Bento Row (default view only) */}
      {isDefaultView && featuredItems.length > 0 && (
        <section aria-labelledby="featured-heading" className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="featured-heading"
              className="text-lg sm:text-xl font-extrabold text-[#36171D] dark:text-[#F8F6EF]"
            >
              أبرز مميزات حِزْمَة
            </h2>
            <span className="text-xs font-semibold text-[#7D5C63] dark:text-[#B9A8A3]">
              مختارة لك
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {featuredItems.map(({ feature, effectiveStatus, isNew, dynamicDescription }, idx) => {
              const badge = STATUS_BADGE[effectiveStatus];
              const isHeroTile = idx === 0;
              return (
                <article
                  key={`featured-${feature.slug}`}
                  className={[
                    'rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all motion-safe:duration-200 hover:-translate-y-0.5 hover:shadow-md',
                    isHeroTile
                      ? 'md:col-span-2 bg-[#791C2E] text-white border-[#791C2E] dark:bg-[#2C161B] dark:border-[#C42348]/40'
                      : 'bg-[#FFFFFF] text-[#36171D] border-[#DFD8BE] dark:bg-[#22191B] dark:text-[#F8F6EF] dark:border-[#3A282D]',
                  ].join(' ')}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div
                        className={[
                          'w-11 h-11 rounded-2xl flex items-center justify-center shrink-0',
                          isHeroTile
                            ? 'bg-white/15 text-[#EDE8D0]'
                            : 'bg-[#EDE8D0]/80 text-[#791C2E] dark:bg-[#C42348]/20 dark:text-[#F4B8C4]',
                        ].join(' ')}
                      >
                        <FeatureIcon name={feature.iconName} className="w-5 h-5" />
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {isNew && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#C42348] text-white px-2.5 py-0.5 text-[11px] font-bold">
                            جديد
                          </span>
                        )}
                        <span
                          className={[
                            'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold',
                            isHeroTile
                              ? 'bg-white/15 text-white border-white/25'
                              : badge.className,
                          ].join(' ')}
                        >
                          {badge.label}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="text-base sm:text-lg font-extrabold leading-snug">
                        {feature.titleAr}
                      </h3>
                      <p
                        className={[
                          'text-sm leading-relaxed',
                          isHeroTile
                            ? 'text-[#F8F6EF]/90'
                            : 'text-[#6E4F55] dark:text-[#D6C9C4]',
                        ].join(' ')}
                      >
                        {dynamicDescription}
                      </p>
                    </div>
                  </div>

                  {feature.ctaHref && isSafeInternalFeatureHref(feature.ctaHref) && (
                    <div>
                      <button
                        type="button"
                        onClick={() => handleFeatureCta(feature.ctaHref!)}
                        className={[
                          'inline-flex items-center gap-1.5 min-h-[40px] rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition cursor-pointer',
                          isHeroTile
                            ? 'bg-white text-[#791C2E] hover:bg-[#EDE8D0]'
                            : 'bg-[#791C2E]/8 text-[#791C2E] hover:bg-[#791C2E] hover:text-white dark:bg-[#C42348]/20 dark:text-[#F8F6EF] dark:hover:bg-[#C42348]',
                        ].join(' ')}
                      >
                        <span>{feature.ctaLabelAr || 'جرّبها الحين'}</span>
                        <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Full Categorized Features Grid */}
      <section aria-labelledby="all-features-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="all-features-heading"
            className="text-lg sm:text-xl font-extrabold text-[#36171D] dark:text-[#F8F6EF]"
          >
            {activeFilter === 'all'
              ? 'كل مميزات حِزْمَة'
              : activeFilter === 'new'
                ? 'أحدث الإضافات (آخر ٣٠ يوم)'
                : getFeatureCategoryLabel(activeFilter)}
          </h2>
          <span className="text-xs font-semibold text-[#7D5C63] dark:text-[#B9A8A3]">
            {filteredItems.length} ميزة
          </span>
        </div>

        {filteredItems.length === 0 ? (
          <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22191B] border border-[#E5DFC7] dark:border-[#3A282D] p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#EDE8D0]/80 dark:bg-[#332428] text-[#791C2E] dark:text-[#F4B8C4] flex items-center justify-center mx-auto">
              <Search className="w-5 h-5" aria-hidden="true" />
            </div>
            <p className="text-base font-bold text-[#36171D] dark:text-[#F8F6EF]">
              ما لقينا ميزة بهالاسم.. جرّب كلمة ثانية
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveFilter('all');
              }}
              className="inline-flex items-center gap-1.5 min-h-[44px] rounded-xl bg-[#791C2E] hover:bg-[#C42348] text-white px-5 py-2.5 text-sm font-bold transition cursor-pointer"
            >
              عرض كل المميزات
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredItems.map(({ feature, effectiveStatus, isNew, dynamicDescription }) => {
              const badge = STATUS_BADGE[effectiveStatus];
              return (
                <article
                  key={feature.slug}
                  className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22191B] border border-[#E5DFC7] dark:border-[#3A282D] p-5 flex flex-col justify-between gap-4 transition-all motion-safe:duration-200 hover:border-[#C42348]/45 hover:shadow-sm"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-[#EDE8D0]/75 dark:bg-[#332428] text-[#791C2E] dark:text-[#F4B8C4] flex items-center justify-center shrink-0">
                        <FeatureIcon name={feature.iconName} className="w-5 h-5" />
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {isNew && (
                          <span className="inline-flex items-center rounded-full bg-[#C42348] text-white px-2.5 py-0.5 text-[11px] font-bold">
                            جديد
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="text-[15px] font-extrabold text-[#36171D] dark:text-[#F8F6EF] leading-snug">
                        {feature.titleAr}
                      </h3>
                      <p className="text-sm text-[#6E4F55] dark:text-[#D6C9C4] leading-relaxed">
                        {dynamicDescription}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F0ECDB] dark:border-[#322427]">
                    <span className="text-[11px] font-semibold text-[#8C6D73] dark:text-[#B9A8A3]">
                      {getFeatureCategoryLabel(feature.category)}
                    </span>

                    {feature.ctaHref && isSafeInternalFeatureHref(feature.ctaHref) ? (
                      <button
                        type="button"
                        onClick={() => handleFeatureCta(feature.ctaHref!)}
                        className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-bold text-[#C42348] hover:bg-[#C42348]/10 dark:text-[#F4B8C4] dark:hover:bg-[#C42348]/20 transition cursor-pointer"
                      >
                        <span>{feature.ctaLabelAr || 'جرّبها الحين'}</span>
                        <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </button>
                    ) : feature.version ? (
                      <span
                        dir="ltr"
                        className="inline-block text-[11px] font-mono font-medium text-[#96787D] dark:text-[#9E8B86]"
                      >
                        {feature.version}
                      </span>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. Auto-Generated Updates Timeline */}
      {timelineGroups.length > 0 && (
        <section aria-labelledby="timeline-heading" className="space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#791C2E]/10 dark:bg-[#C42348]/20 text-[#791C2E] dark:text-[#F4B8C4] flex items-center justify-center shrink-0">
              <CalendarClock className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="timeline-heading"
                className="text-lg sm:text-xl font-extrabold text-[#36171D] dark:text-[#F8F6EF]"
              >
                آخر الإضافات والتحديثات
              </h2>
              <p className="text-xs text-[#7D5C63] dark:text-[#B9A8A3]">
                تحديث تلقائي لكل ميزة تنضاف في حِزْمَة حسب تاريخ إطلاقها
              </p>
            </div>
          </div>

          <div className="space-y-5">
            {timelineGroups.map((group) => (
              <div
                key={group.monthKey}
                className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22191B] border border-[#E5DFC7] dark:border-[#3A282D] p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#F0ECDB] dark:border-[#322427]">
                  <h3 className="text-sm sm:text-base font-extrabold text-[#791C2E] dark:text-[#F4B8C4]">
                    {group.labelAr}
                  </h3>
                  <span className="text-[11px] font-bold rounded-full bg-[#EDE8D0] dark:bg-[#332428] text-[#36171D] dark:text-[#EDE8D0] px-2.5 py-0.5">
                    {group.items.length} تحديث
                  </span>
                </div>

                <ol className="relative border-s-2 border-[#EDE8D0] dark:border-[#3A282D] ms-2 ps-5 space-y-4">
                  {group.items.map((item) => {
                    const isNew = isFeatureNew(item.addedAt);
                    return (
                      <li key={`tl-${item.slug}`} className="relative">
                        <span
                          aria-hidden="true"
                          className={[
                            'absolute -start-[27px] top-1.5 w-3 h-3 rounded-full border-2',
                            isNew
                              ? 'bg-[#C42348] border-[#F8F6EF] dark:border-[#181213]'
                              : 'bg-[#EDE8D0] border-[#791C2E]/40 dark:bg-[#49343A] dark:border-[#C42348]/50',
                          ].join(' ')}
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#36171D] dark:text-[#F8F6EF]">
                            {item.titleAr}
                          </span>
                          {isNew && (
                            <span className="rounded-full bg-[#C42348] text-white px-2 py-0.5 text-[10px] font-bold">
                              جديد
                            </span>
                          )}
                          {item.version && (
                            <span
                              dir="ltr"
                              className="inline-block text-[11px] font-mono text-[#8C6D73] dark:text-[#B9A8A3]"
                            >
                              {item.version}
                            </span>
                          )}
                        </div>
                        <p className="text-xs sm:text-sm text-[#6E4F55] dark:text-[#D6C9C4] mt-0.5 leading-relaxed">
                          {resolveFeatureDynamicCopy(item, siteConfig)}
                        </p>
                        <time
                          dateTime={item.addedAt}
                          className="block text-[11px] text-[#8C6D73] dark:text-[#9E8B86] mt-1"
                        >
                          {formatDateShortAr(item.addedAt)}
                        </time>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 6. Bottom Warm Sand CTA + Verbatim Quranic Verse */}
      <section className="rounded-[28px] bg-[#EDE8D0] dark:bg-[#24191B] border border-[#DFD8BE] dark:border-[#3A262B] p-6 sm:p-9 space-y-6">
        <QuranVerseCard className="bg-[#F8F6EF]/80 dark:bg-[#1C1416]" />

        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-5">
          <div className="space-y-1.5">
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#36171D] dark:text-[#F8F6EF]">
              جاهز تجرّب حِزْمَة؟
            </h2>
            <p className="text-sm text-[#6E4F55] dark:text-[#D6C9C4]">
              دوّر على اسمك وشوف وش وصلك، أو أرسل رسالة لطيفة لشخص ببالك الحين.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onFocusSearch}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#791C2E] hover:bg-[#C42348] text-white px-5 py-2.5 text-sm font-bold transition cursor-pointer shadow-xs"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>دوّر على اسمك</span>
            </button>

            <button
              type="button"
              onClick={onOpenCompose}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#C42348] hover:bg-[#791C2E] text-white px-5 py-2.5 text-sm font-bold transition cursor-pointer shadow-xs"
            >
              <Send className="w-4 h-4 rtl:-scale-x-100" aria-hidden="true" />
              <span>أرسل رسالة</span>
            </button>

            <button
              type="button"
              onClick={handleShareFeaturesPage}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#FFFFFF] hover:bg-[#F8F6EF] text-[#791C2E] border border-[#D8D0B2] dark:bg-[#2F2325] dark:text-[#EDE8D0] dark:border-[#49373B] dark:hover:bg-[#3A2B2E] px-4 py-2.5 text-sm font-bold transition cursor-pointer"
            >
              {copiedShare ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>تم النسخ</span>
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4" aria-hidden="true" />
                  <span>شارك الصفحة</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
