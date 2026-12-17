import { Flag, Heart, MessageCircle, Pin, Share2 } from 'lucide-react';
import { formatRelativeArabic } from '../shared/arabic.ts';
import type { PublicMessage } from '../types.ts';

interface MessageCardProps {
  message: PublicMessage;
  liked: boolean;
  onToggleLike: (msg: PublicMessage) => void;
  onOpenMessage: (shortCode: string) => void;
  onShare: (msg: PublicMessage) => void;
  onReport: (msg: PublicMessage) => void;
}

export function MessageCard({
  message,
  liked,
  onToggleLike,
  onOpenMessage,
  onShare,
  onReport,
}: MessageCardProps) {
  const isDarkCard = message.cardStyle === 'dark';
  const isClassicCard = message.cardStyle === 'classic';

  const cardSurfaceClass = isDarkCard
    ? 'bg-[#1A1416] dark:bg-[#1F1216] text-[#F5F1ED] border-[#2D2125] dark:border-[#42232D]'
    : isClassicCard
      ? 'bg-[#FAF9F6] dark:bg-[#1F1619] text-[#1A1416] dark:text-[#F5F1ED] border-[#E5DDD6] dark:border-[#35262B]'
      : 'bg-white dark:bg-[#181214] text-[#1A1416] dark:text-[#F5F1ED] border-[#EAE4E0] dark:border-[#2D2125]';

  const mutedTextClass = isDarkCard
    ? 'text-[#A9989E]'
    : 'text-[#6B5E62] dark:text-[#A9989E]';

  const recipientColorClass = isDarkCard
    ? 'text-[#E37589]'
    : 'text-[#791C2E] dark:text-[#E37589]';

  return (
    <article
      className={`group rounded-2xl border p-5 sm:p-6 transition-all duration-150 hover:border-[#CBBEC2] dark:hover:border-[#49343B] flex flex-col justify-between gap-5 ${cardSurfaceClass}`}
    >
      <div className="space-y-3.5">
        {/* Card Header: Unboxed Editorial Recipient + Short Code */}
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => onOpenMessage(message.shortCode)}
            className="text-start group/title cursor-pointer"
          >
            <div className={`text-xs font-medium ${mutedTextClass} mb-0.5 flex items-center gap-1.5`}>
              <span>رسالة إلى</span>
              {message.isPinned && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Pin className="w-3 h-3" />
                    مثبتة
                  </span>
                </>
              )}
            </div>
            <h2
              dir="auto"
              className={`text-lg font-bold leading-snug group-hover/title:underline underline-offset-4 ${recipientColorClass}`}
            >
              {message.recipientName}
            </h2>
          </button>

          <a
            href={`/${message.shortCode}`}
            onClick={(e) => {
              e.preventDefault();
              onOpenMessage(message.shortCode);
            }}
            dir="ltr"
            className={`text-xs font-mono tabular-nums ${mutedTextClass} hover:text-[#791C2E] dark:hover:text-[#F5F1ED] shrink-0 pt-0.5`}
          >
            #{message.shortCode}
          </a>
        </div>

        {/* Message Body */}
        <a
          href={`/${message.shortCode}`}
          onClick={(e) => {
            e.preventDefault();
            onOpenMessage(message.shortCode);
          }}
          className="block"
        >
          <p
            dir="auto"
            className="text-[15.5px] leading-[1.8] whitespace-pre-line break-words line-clamp-6"
          >
            {message.body}
          </p>
        </a>
      </div>

      {/* Footer Actions + Relative Timestamp */}
      <div
        className={`pt-3.5 border-t ${
          isDarkCard ? 'border-[#2D2125]' : 'border-[#EAE4E0] dark:border-[#2D2125]'
        } flex items-center justify-between gap-2`}
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onToggleLike(message)}
            aria-label={liked ? `إلغاء الإعجاب برسالة ${message.recipientName}` : `إعجاب برسالة ${message.recipientName}`}
            aria-pressed={liked}
            className={`min-h-[40px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium tabular-nums transition-transform active:scale-95 cursor-pointer ${
              liked
                ? 'text-[#791C2E] dark:text-[#E37589] bg-[#F5ECEE] dark:bg-[#2C151B]'
                : `${mutedTextClass} hover:bg-[#FAF9F6] dark:hover:bg-[#241A1D]`
            }`}
          >
            <Heart className={`w-4 h-4 transition-transform ${liked ? 'fill-current scale-110' : ''}`} />
            <span>{message.likesCount}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenMessage(message.shortCode)}
            aria-label={`الردود على رسالة ${message.recipientName}`}
            className={`min-h-[40px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium tabular-nums ${mutedTextClass} hover:bg-[#FAF9F6] dark:hover:bg-[#241A1D] transition-colors cursor-pointer`}
          >
            <MessageCircle className="w-4 h-4" />
            <span>{message.repliesCount}</span>
          </button>

          <button
            type="button"
            onClick={() => onShare(message)}
            aria-label={`مشاركة رسالة ${message.recipientName}`}
            className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl ${mutedTextClass} hover:bg-[#FAF9F6] dark:hover:bg-[#241A1D] transition-colors cursor-pointer`}
          >
            <Share2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onReport(message)}
            aria-label={`إبلاغ عن رسالة ${message.recipientName}`}
            className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl ${mutedTextClass} hover:text-red-600 dark:hover:text-red-400 hover:bg-[#FAF9F6] dark:hover:bg-[#241A1D] transition-colors cursor-pointer`}
          >
            <Flag className="w-3.5 h-3.5" />
          </button>
        </div>

        <time
          dateTime={message.createdAt}
          className={`text-xs ${mutedTextClass} whitespace-nowrap`}
        >
          {formatRelativeArabic(message.createdAt)}
        </time>
      </div>
    </article>
  );
}
