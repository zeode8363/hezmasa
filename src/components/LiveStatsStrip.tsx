import React from 'react';
import { MessageSquareText } from 'lucide-react';

interface LiveStatsStripProps {
  onlineCount: number;
  totalMessages: number;
  className?: string;
}

export const LiveStatsStrip: React.FC<LiveStatsStripProps> = ({
  onlineCount,
  totalMessages,
  className = '',
}) => {
  const safeOnline = Math.max(1, Math.floor(onlineCount || 1));
  const safeTotal = Math.max(0, Math.floor(totalMessages || 0));

  return (
    <div
      className={[
        'inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-2',
        'px-4 py-2 rounded-2xl',
        'bg-[#FFFFFF]/85 dark:bg-[#22191B]/90',
        'border border-[#E6DFC5] dark:border-[#3A262B]',
        'text-[12.5px] text-[#36171D] dark:text-[#F8F6EF]',
        'shadow-[0_1px_2px_rgba(54,23,29,0.04)]',
        className,
      ].join(' ')}
      aria-label="إحصائيات حِزْمَة المباشرة"
    >
      <div className="inline-flex items-center gap-2">
        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-70 motion-reduce:hidden" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-600 dark:bg-emerald-400" />
        </span>
        <span className="text-[#6E4F55] dark:text-[#D6C9C4]">متواجدين الحين:</span>
        <strong className="font-bold tabular-nums text-[#791C2E] dark:text-[#F8F6EF]">
          {safeOnline.toLocaleString('en-US')}
        </strong>
      </div>

      <span className="h-3.5 w-px bg-[#DFD8BE] dark:bg-[#3A262B]" aria-hidden="true" />

      <div className="inline-flex items-center gap-1.5">
        <MessageSquareText className="w-3.5 h-3.5 text-[#791C2E] dark:text-[#F4B8C4]" strokeWidth={1.8} aria-hidden="true" />
        <span className="text-[#6E4F55] dark:text-[#D6C9C4]">رسالة واصلة:</span>
        <strong className="font-bold tabular-nums text-[#36171D] dark:text-[#F8F6EF]">
          {safeTotal.toLocaleString('en-US')}
        </strong>
      </div>
    </div>
  );
};
