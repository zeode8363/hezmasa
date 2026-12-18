import { Bookmark, Flag, Heart, MessageCircle, Pin, Share2 } from 'lucide-react';
import {
  REACTION_TYPES,
  formatRelativeArabic,
  getMoodLabel,
  type ReactionKey,
} from '../shared/arabic.ts';
import type { PublicMessage } from '../types.ts';
import { triggerHaptic } from '../utils/localPrefs.ts';

interface MessageCardProps {
  message: PublicMessage;
  liked: boolean;
  saved?: boolean;
  reactionsEnabled?: boolean;
  activeReactions?: Partial<Record<ReactionKey, boolean>>;
  onToggleLike: (msg: PublicMessage) => void;
  onToggleSave?: (msg: PublicMessage) => void;
  onToggleReaction?: (msg: PublicMessage, key: ReactionKey) => void;
  onOpenMessage: (shortCode: string) => void;
  onOpenBoard?: (recipientName: string) => void;
  onShare: (msg: PublicMessage) => void;
  onReport: (msg: PublicMessage) => void;
}

export function MessageCard({
  message,
  liked,
  saved = false,
  reactionsEnabled = true,
  activeReactions = {},
  onToggleLike,
  onToggleSave,
  onToggleReaction,
  onOpenMessage,
  onOpenBoard,
  onShare,
  onReport,
}: MessageCardProps) {
  const isDarkCard = message.cardStyle === 'dark';
  const isClassicCard = message.cardStyle === 'classic';
  const moodLabel = getMoodLabel(message.moodTag);

  const cardSurfaceClass = isDarkCard
    ? 'bg-[#2A151A] dark:bg-[#26161A] text-[#F8F6EF] border-[#791C2E]/45 dark:border-[#C42348]/35'
    : isClassicCard
      ? 'bg-[#EDE8D0]/75 dark:bg-[#261B1E] text-[#36171D] dark:text-[#F8F6EF] border-[#DFD5B5] dark:border-[#3A262B]'
      : 'bg-[#FFFFFF] dark:bg-[#22191B] text-[#36171D] dark:text-[#F8F6EF] border-[#E4DBC3] dark:border-[#3A262B]';

  const mutedTextClass = isDarkCard
    ? 'text-[#EDE8D0]/75'
    : 'text-[#6E4F55] dark:text-[#D6C9C4]';

  const recipientColorClass = isDarkCard
    ? 'text-[#EDE8D0]'
    : 'text-[#791C2E] dark:text-[#F8F6EF]';

  const pinnedBorderClass = message.isPinned
    ? 'border-s-[3px] border-s-[#791C2E] dark:border-s-[#C42348] ring-1 ring-[#791C2E]/10 dark:ring-[#C42348]/15'
    : '';

  return (
    <article
      className={`group rounded-2xl border p-5 sm:p-6 transition-all duration-150 hover:border-[#C42348]/50 flex flex-col justify-between gap-4 shadow-[0_1px_2px_rgba(54,23,29,0.04)] ${cardSurfaceClass} ${pinnedBorderClass}`}
    >
      <div className="space-y-3">
        {/* Card Header: Unboxed Editorial Metadata */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className={`text-xs font-medium ${mutedTextClass} mb-0.5 flex flex-wrap items-center gap-1.5`}>
              <span>إلى:</span>
              {moodLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{moodLabel}</span>
                </>
              )}
              {message.isPinned && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EDE8D0] dark:bg-[#3A1E26] text-[#791C2E] dark:text-[#F4B8C4] font-bold text-[11px]">
                  <Pin className="w-3 h-3 shrink-0" />
                  <span>{message.pinLabel || 'مثبتة'}</span>
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenBoard
                  ? onOpenBoard(message.recipientName)
                  : onOpenMessage(message.shortCode)
              }
              className="text-start cursor-pointer group/title"
            >
              <h2
                dir="auto"
                className={`text-lg font-bold leading-snug group-hover/title:underline underline-offset-4 truncate ${recipientColorClass}`}
              >
                {message.recipientName}
              </h2>
            </button>
          </div>

          <a
            href={`/${message.shortCode}`}
            onClick={(e) => {
              e.preventDefault();
              onOpenMessage(message.shortCode);
            }}
            dir="ltr"
            className={`text-xs font-mono tabular-nums ${mutedTextClass} hover:text-[#C42348] shrink-0 pt-0.5`}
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
            className="text-[15.5px] leading-[1.82] whitespace-pre-line break-words line-clamp-6"
          >
            {message.body}
          </p>
          {message.editedAt && (
            <span className={`block text-[11px] mt-1.5 ${mutedTextClass}`}>(معدّلة)</span>
          )}
        </a>
      </div>

      {/* Minimalist Emoji Reactions Row */}
      {reactionsEnabled && onToggleReaction && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {REACTION_TYPES.map((r) => {
            const count = Number(message.reactions?.[r.key] ?? 0);
            const active = Boolean(activeReactions[r.key]);
            return (
              <button
                key={r.key}
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onToggleReaction(message, r.key);
                }}
                aria-label={`${r.label}`}
                aria-pressed={active}
                className={`min-h-[32px] px-2 rounded-lg text-xs inline-flex items-center gap-1 tabular-nums transition-transform active:scale-95 cursor-pointer border ${
                  active
                    ? 'border-[#C42348] bg-[#C42348]/12 text-[#791C2E] dark:text-[#F8F6EF] font-semibold'
                    : isDarkCard
                      ? 'border-[#F8F6EF]/15 bg-[#F8F6EF]/5 text-[#EDE8D0] hover:border-[#C42348]/60'
                      : 'border-transparent bg-[#F8F6EF] dark:bg-[#181213] text-[#6E4F55] dark:text-[#D6C9C4] hover:border-[#E4DBC3] dark:hover:border-[#3A262B]'
                }`}
              >
                <span aria-hidden="true">{r.emoji}</span>
                {count > 0 && <span>{count}</span>}
              </button>
            );
          })}
        </div>
      )}

      {/* Footer Actions */}
      <div
        className={`pt-3 border-t ${
          isDarkCard ? 'border-[#F8F6EF]/15' : 'border-[#E4DBC3] dark:border-[#3A262B]'
        } flex items-center justify-between gap-2`}
      >
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onToggleLike(message);
            }}
            aria-label={liked ? 'شيل اللايك' : 'لايك'}
            aria-pressed={liked}
            className={`min-h-[40px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium tabular-nums transition-transform active:scale-95 cursor-pointer ${
              liked
                ? 'text-[#C42348] bg-[#C42348]/12'
                : `${mutedTextClass} hover:bg-[#F8F6EF] dark:hover:bg-[#181213]`
            }`}
          >
            <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
            <span>{message.likesCount}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenMessage(message.shortCode)}
            aria-label="الردود"
            className={`min-h-[40px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium tabular-nums ${mutedTextClass} hover:bg-[#F8F6EF] dark:hover:bg-[#181213] transition-colors cursor-pointer`}
          >
            <MessageCircle className="w-4 h-4" />
            <span>{message.repliesCount}</span>
          </button>

          {onToggleSave && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onToggleSave(message);
              }}
              aria-label={saved ? 'شيل من المحفوظات' : 'حفظ'}
              aria-pressed={saved}
              className={`min-h-[40px] min-w-[38px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                saved
                  ? 'text-[#C42348]'
                  : `${mutedTextClass} hover:bg-[#F8F6EF] dark:hover:bg-[#181213]`
              }`}
            >
              <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
            </button>
          )}

          <button
            type="button"
            onClick={() => onShare(message)}
            aria-label="شارك"
            className={`min-h-[40px] min-w-[38px] flex items-center justify-center rounded-xl ${mutedTextClass} hover:bg-[#F8F6EF] dark:hover:bg-[#181213] transition-colors cursor-pointer`}
          >
            <Share2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onReport(message)}
            aria-label="بلّغ"
            className={`min-h-[40px] min-w-[38px] flex items-center justify-center rounded-xl ${mutedTextClass} hover:text-[#C42348] hover:bg-[#F8F6EF] dark:hover:bg-[#181213] transition-colors cursor-pointer`}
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
