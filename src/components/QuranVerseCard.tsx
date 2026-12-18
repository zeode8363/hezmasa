import React from 'react';
import { BookOpen } from 'lucide-react';

interface QuranVerseCardProps {
  text?: string;
  compact?: boolean;
  className?: string;
}

const DEFAULT_VERSE = '﴿مَا يَلْفِظُ مِن قَوْلٍ إِلَّا لَدَيْهِ رَقِيبٌ عَتِيدٌ﴾';

export const QuranVerseCard: React.FC<QuranVerseCardProps> = ({
  text,
  compact = false,
  className = '',
}) => {
  const verseText = text?.trim() || DEFAULT_VERSE;
  const showsDefaultSurah = !text?.trim() || verseText.includes('مَا يَلْفِظُ');

  return (
    <aside
      aria-label="تذكير قرآني"
      className={[
        'rounded-2xl bg-[#EDE8D0]/80 dark:bg-[#24191B]',
        'border border-[#DFD8BE] dark:border-[#3A262B]',
        'border-s-[3px] border-s-[#791C2E] dark:border-s-[#C42348]',
        compact ? 'px-3.5 py-2.5' : 'px-4 py-3 sm:px-5 sm:py-3.5',
        'flex items-center gap-3 text-start transition-colors',
        className,
      ].join(' ')}
    >
      <div
        className="w-8 h-8 rounded-xl bg-[#791C2E]/10 dark:bg-[#C42348]/20 text-[#791C2E] dark:text-[#F4B8C4] flex items-center justify-center shrink-0"
        aria-hidden="true"
      >
        <BookOpen className="w-4 h-4" strokeWidth={1.8} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium text-[#6E4F55] dark:text-[#D6C9C4] mb-0.5">
          قبل لا تكتب أو ترسل، تذكّر:
        </p>
        <p className="text-[13.5px] sm:text-[14.5px] font-semibold leading-relaxed text-[#36171D] dark:text-[#F8F6EF]">
          {verseText}
        </p>
        {showsDefaultSurah && (
          <p className="text-[11px] font-medium text-[#6E4F55] dark:text-[#D6C9C4] mt-0.5">
            سورة ق: ١٨
          </p>
        )}
      </div>
    </aside>
  );
};
