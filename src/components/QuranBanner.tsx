import React from 'react';

interface QuranBannerProps {
  enabled: boolean;
  text: string;
}

export function QuranBanner({ enabled, text }: QuranBannerProps) {
  if (!enabled || !text.trim()) return null;

  return (
    <div
      role="note"
      aria-label="تذكير"
      className="safe-pt w-full bg-[#791C2E] dark:bg-[#2A151A] text-[#F8F6EF] dark:text-[#EDE8D0] border-b border-[#5E1523] dark:border-[#C42348]/45"
    >
      <div className="max-w-5xl mx-auto px-3 sm:px-5 h-9 flex items-center justify-center">
        <p className="text-[12.5px] sm:text-sm font-medium tracking-wide text-center truncate leading-none">
          {text}
        </p>
      </div>
    </div>
  );
}
