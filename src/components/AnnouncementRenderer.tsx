import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Info,
  PartyPopper,
  Siren,
  X,
} from 'lucide-react';
import { normalizeSafeCtaUrl } from '../shared/social.ts';
import type { AnnouncementItem, AnnouncementType } from '../types.ts';
import { dismissAnnouncement, isAnnouncementDismissed } from '../utils/localPrefs.ts';

interface AnnouncementRendererProps {
  announcements: AnnouncementItem[];
  termsBlocking: boolean;
  onNavigate?: (path: string) => void;
}

const TYPE_STYLES: Record<
  AnnouncementType,
  {
    banner: string;
    cardBorder: string;
    badgeBg: string;
    badgeText: string;
    icon: React.FC<{ className?: string }>;
    label: string;
  }
> = {
  info: {
    banner: 'bg-[#791C2E] text-[#F8F6EF] border-[#5E1523]',
    cardBorder: 'border-s-[#791C2E] dark:border-s-[#C42348]',
    badgeBg: 'bg-[#EDE8D0] dark:bg-[#2F1A20]',
    badgeText: 'text-[#791C2E] dark:text-[#F4B8C4]',
    icon: Info,
    label: 'تنويه',
  },
  celebration: {
    banner: 'bg-[#8B5E1A] text-[#FFFDF5] border-[#6D4712]',
    cardBorder: 'border-s-amber-600 dark:border-s-amber-400',
    badgeBg: 'bg-amber-100 dark:bg-amber-950/60',
    badgeText: 'text-amber-800 dark:text-amber-200',
    icon: PartyPopper,
    label: 'مناسبة',
  },
  warning: {
    banner: 'bg-[#9A4A10] text-[#FFFDF5] border-[#78380B]',
    cardBorder: 'border-s-orange-600 dark:border-s-orange-400',
    badgeBg: 'bg-orange-100 dark:bg-orange-950/60',
    badgeText: 'text-orange-800 dark:text-orange-200',
    icon: AlertTriangle,
    label: 'تحذير',
  },
  urgent: {
    banner: 'bg-[#A61B2B] text-[#FFFFFF] border-[#7F1320]',
    cardBorder: 'border-s-rose-600 dark:border-s-rose-400',
    badgeBg: 'bg-rose-100 dark:bg-rose-950/70',
    badgeText: 'text-rose-800 dark:text-rose-200',
    icon: Siren,
    label: 'عاجل',
  },
};

export const AnnouncementRenderer: React.FC<AnnouncementRendererProps> = ({
  announcements,
  termsBlocking,
  onNavigate,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [dismissedTick, setDismissedTick] = useState(0);

  // Tick every 30s so expired announcements vanish automatically without reload
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const visible = useMemo(() => {
    void dismissedTick;
    return announcements.filter((a) => {
      if (!a.isActive) return false;
      const startMs = new Date(a.startsAt).getTime();
      const endMs = new Date(a.endsAt).getTime();
      if (Number.isNaN(startMs) || Number.isNaN(endMs)) return false;
      if (nowMs < startMs || nowMs >= endMs) return false;
      if (a.isDismissible && isAnnouncementDismissed(a.id, a.updatedAt)) return false;
      return true;
    });
  }, [announcements, nowMs, dismissedTick]);

  const bannerAnn = visible.find((a) => a.displayMode === 'banner');
  const floatingAnn = visible.find((a) => a.displayMode === 'floating_card');
  const modalAnn = !termsBlocking ? visible.find((a) => a.displayMode === 'modal') : undefined;

  const handleDismiss = (a: AnnouncementItem) => {
    dismissAnnouncement(a.id, a.updatedAt);
    setDismissedTick((t) => t + 1);
  };

  const renderCta = (a: AnnouncementItem, variant: 'banner' | 'card') => {
    if (!a.ctaLabel || !a.ctaUrl) return null;
    const safeUrl = normalizeSafeCtaUrl(a.ctaUrl);
    if (!safeUrl) return null;
    const isInternal = safeUrl.startsWith('/') && !safeUrl.startsWith('//');

    const cls =
      variant === 'banner'
        ? 'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/18 hover:bg-white/28 text-[12px] font-semibold whitespace-nowrap transition-colors'
        : 'inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-xl bg-[#C42348] hover:bg-[#791C2E] text-white text-[13px] font-semibold transition-colors';

    if (isInternal && onNavigate) {
      return (
        <button
          type="button"
          onClick={() => {
            onNavigate(safeUrl);
            if (a.displayMode === 'modal' && a.isDismissible) handleDismiss(a);
          }}
          className={cls}
        >
          {a.ctaLabel}
        </button>
      );
    }

    return (
      <a
        href={safeUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={cls}
      >
        <span>{a.ctaLabel}</span>
        <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      </a>
    );
  };

  return (
    <>
      {bannerAnn && (() => {
        const style = TYPE_STYLES[bannerAnn.type];
        const Icon = style.icon;
        return (
          <div
            role="status"
            aria-live="polite"
            className={`w-full border-b px-3 sm:px-4 py-2 ${style.banner}`}
          >
            <div className="max-w-5xl mx-auto flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-[12.5px] sm:text-[13px]">
              <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
                <Icon className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
                <div className="min-w-0">
                  <span className="font-bold me-1.5">{bannerAnn.title}:</span>
                  <span className="opacity-95">{bannerAnn.body}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 ms-auto">
                {renderCta(bannerAnn, 'banner')}
                {bannerAnn.isDismissible && (
                  <button
                    type="button"
                    onClick={() => handleDismiss(bannerAnn)}
                    aria-label="إغلاق الإعلان"
                    className="p-1.5 rounded-lg hover:bg-white/20 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {floatingAnn && (() => {
        const style = TYPE_STYLES[floatingAnn.type];
        const Icon = style.icon;
        return (
          <aside
            role="status"
            aria-live="polite"
            className={[
              'fixed start-3 sm:start-5 z-40 w-[min(340px,calc(100vw-1.5rem))]',
              'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-5',
              'rounded-2xl bg-[#FFFFFF] dark:bg-[#22191B]',
              'border border-[#DFD8BE] dark:border-[#3A262B] border-s-[4px]',
              style.cardBorder,
              'p-4 shadow-xl text-start space-y-2.5',
            ].join(' ')}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold ${style.badgeBg} ${style.badgeText}`}>
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {style.label}
                </span>
              </div>
              {floatingAnn.isDismissible && (
                <button
                  type="button"
                  onClick={() => handleDismiss(floatingAnn)}
                  aria-label="إغلاق البطاقة"
                  className="p-1 rounded-lg text-[#6E4F55] dark:text-[#D6C9C4] hover:bg-[#EDE8D0]/60 dark:hover:bg-[#3A262B]/60 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="space-y-1">
              <h4 className="text-[14px] font-bold text-[#36171D] dark:text-[#F8F6EF]">
                {floatingAnn.title}
              </h4>
              <p className="text-[12.5px] leading-relaxed text-[#5F4349] dark:text-[#D6C9C4] whitespace-pre-wrap break-words">
                {floatingAnn.body}
              </p>
            </div>
            {floatingAnn.ctaLabel && floatingAnn.ctaUrl && (
              <div className="pt-1">{renderCta(floatingAnn, 'card')}</div>
            )}
          </aside>
        );
      })()}

      {modalAnn && (() => {
        const style = TYPE_STYLES[modalAnn.type];
        const Icon = style.icon;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="hezma-ann-modal-title"
            className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          >
            <div
              className={[
                'w-full max-w-md rounded-3xl bg-[#F8F6EF] dark:bg-[#1F1719]',
                'border border-[#DFD8BE] dark:border-[#3A262B] shadow-2xl',
                'p-6 text-start space-y-4',
              ].join(' ')}
            >
              <div className="flex items-start justify-between gap-3">
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[12px] font-bold ${style.badgeBg} ${style.badgeText}`}>
                  <Icon className="w-4 h-4 shrink-0" />
                  {style.label}
                </span>
                {modalAnn.isDismissible && (
                  <button
                    type="button"
                    onClick={() => handleDismiss(modalAnn)}
                    aria-label="إغلاق الإعلان"
                    className="p-2 -m-1 rounded-xl text-[#6E4F55] dark:text-[#D6C9C4] hover:bg-[#EDE8D0]/60 dark:hover:bg-[#3A262B]/60 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="space-y-2 max-h-[55vh] overflow-y-auto hezma-scrollbar-subtle">
                <h3
                  id="hezma-ann-modal-title"
                  className="text-[19px] font-bold text-[#36171D] dark:text-[#F8F6EF] leading-snug"
                >
                  {modalAnn.title}
                </h3>
                <p className="text-[14px] leading-relaxed text-[#5F4349] dark:text-[#D6C9C4] whitespace-pre-wrap break-words">
                  {modalAnn.body}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                {modalAnn.isDismissible && (
                  <button
                    type="button"
                    onClick={() => handleDismiss(modalAnn)}
                    className="min-h-[40px] px-4 rounded-xl border border-[#DFD8BE] dark:border-[#3A262B] text-[13px] font-semibold text-[#5F4349] dark:text-[#D6C9C4] hover:bg-[#EDE8D0]/50 dark:hover:bg-[#2A1F22] transition-colors"
                  >
                    تمام
                  </button>
                )}
                {renderCta(modalAnn, 'card')}
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
};
