import React, { useEffect, useState } from 'react';
import { ShieldCheck, Check } from 'lucide-react';
import { HezmaLogo } from './HezmaLogo.tsx';
import { triggerHaptic } from '../utils/localPrefs.ts';

interface TermsGateModalProps {
  version: number;
  quranText: string;
  onAccept: () => void;
  onOpenLegal: (path: '/privacy' | '/terms') => void;
}

export function TermsGateModal({
  quranText,
  onAccept,
  onOpenLegal,
}: TermsGateModalProps) {
  const [checked, setChecked] = useState(false);

  // Lock body scroll and intentionally ignore Esc key
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  const handleConfirm = () => {
    if (!checked) return;
    triggerHaptic(15);
    onAccept();
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-[#181213]/75 backdrop-blur-safari p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="terms-gate-title"
    >
      <div
        className="w-full max-w-lg max-h-[94dvh] overflow-y-auto overscroll-contain-y hezma-scrollbar-subtle rounded-t-3xl sm:rounded-3xl bg-[#FFFFFF] dark:bg-[#22191B] border border-[#EDE8D0] dark:border-[#3A262B] shadow-2xl p-6 sm:p-8 pb-[max(1.75rem,env(safe-area-inset-bottom))] sm:pb-8 animate-hezma-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col items-center text-center mb-5">
          <HezmaLogo size="md" className="mb-3" />
          <h1
            id="terms-gate-title"
            className="text-xl sm:text-2xl font-bold text-[#791C2E] dark:text-[#F8F6EF]"
          >
            حياك الله في حِزْمَة
          </h1>
          <p className="text-sm text-[#6E4F55] dark:text-[#D6C9C4] mt-1 leading-relaxed">
            المكان هنا للرسايل اللطيفة والكلام اللي بالخاطر بس بهوية مجهولة، وعشان يظل الجو رايق ومحترم للجميع، نذكّرك بقوله تعالى:
          </p>
        </div>

        <div className="rounded-2xl bg-[#EDE8D0]/70 dark:bg-[#2A151A] border border-[#DFD5B5] dark:border-[#C42348]/40 px-4 py-3.5 text-center mb-5">
          <p className="text-base sm:text-[17px] font-bold text-[#36171D] dark:text-[#EDE8D0] leading-relaxed">
            {quranText || '﴿مَا يَلْفِظُ مِن قَوْلٍ إِلَّا لَدَيْهِ رَقِيبٌ عَتِيدٌ﴾'}
          </p>
          <p className="text-xs text-[#6E4F55] dark:text-[#D6C9C4] mt-1">سورة ق: ١٨</p>
        </div>

        <ul className="space-y-2.5 text-sm text-[#36171D] dark:text-[#F8F6EF]/90 mb-5 pe-1">
          <li className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#791C2E] dark:text-[#C42348] shrink-0 mt-1" />
            <span>ممنوع السب والشتم أو القذف والتشهير بأي شخص أو جهة.</span>
          </li>
          <li className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#791C2E] dark:text-[#C42348] shrink-0 mt-1" />
            <span>ممنوع التهديد والابتزاز والتنمر أو أي كلام خادش للحياء.</span>
          </li>
          <li className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#791C2E] dark:text-[#C42348] shrink-0 mt-1" />
            <span>لا تنشر معلومات شخصية زي أرقام الجوالات، الإيميلات، الهويات، أو الروابط.</span>
          </li>
          <li className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#791C2E] dark:text-[#C42348] shrink-0 mt-1" />
            <span>الرسايل تمر على فلترة آلية ومراجعة، والمسؤولية القانونية والأخلاقية على كاتبها.</span>
          </li>
        </ul>

        <div className="flex items-center justify-center gap-4 text-xs text-[#6E4F55] dark:text-[#D6C9C4] mb-5">
          <button
            type="button"
            onClick={() => onOpenLegal('/terms')}
            className="underline hover:text-[#C42348] transition-colors cursor-pointer min-h-[36px] px-1"
          >
            شروط الاستخدام
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onOpenLegal('/privacy')}
            className="underline hover:text-[#C42348] transition-colors cursor-pointer min-h-[36px] px-1"
          >
            سياسة الخصوصية
          </button>
        </div>

        <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#F8F6EF] dark:bg-[#181213] border border-[#E4DBC3] dark:border-[#3A262B] cursor-pointer mb-4 select-none min-h-[48px]">
          <span className="relative flex items-center justify-center w-5 h-5 mt-0.5 shrink-0">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="peer sr-only"
            />
            <span className="pointer-events-none w-5 h-5 rounded-md border-2 border-[#791C2E]/60 dark:border-[#D6C9C4]/50 bg-white dark:bg-[#22191B] peer-checked:bg-[#C42348] peer-checked:border-[#C42348] transition-colors flex items-center justify-center">
              {checked && <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />}
            </span>
          </span>
          <span className="text-sm font-medium text-[#36171D] dark:text-[#F8F6EF] leading-snug">
            قريت الشروط وموافق ألتزم فيها
          </span>
        </label>

        <button
          type="button"
          disabled={!checked}
          onClick={handleConfirm}
          className="w-full min-h-[48px] rounded-2xl font-bold text-white bg-[#C42348] hover:bg-[#A61C3B] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer shadow-md"
        >
          تم، أدخل حِزْمَة
        </button>
      </div>
    </div>
  );
}
