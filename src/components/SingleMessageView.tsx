import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Bookmark,
  Clock,
  Flag,
  Heart,
  Mail,
  MessageCircle,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import {
  createPublicReply,
  fetchSingleMessageByCode,
  toggleMessageReaction,
  togglePublicLike,
} from '../lib/firestore-service.ts';
import {
  REACTION_TYPES,
  formatRelativeArabic,
  getMoodLabel,
  type ReactionKey,
} from '../shared/arabic.ts';
import type { PublicMessage, PublicReply } from '../types.ts';
import {
  getReadingFontScale,
  hasUserReactedLocally,
  isMessageLikedLocally,
  isMessageSavedLocally,
  isReplyLikedLocally,
  setMessageLikedLocally,
  setReadingFontScale,
  setReplyLikedLocally,
  setUserReactedLocally,
  toggleMessageSavedLocally,
  triggerHaptic,
  type FontScale,
  type ThemeMode,
} from '../utils/localPrefs.ts';
import { BrandLoader } from './BrandLoader.tsx';
import { TurnstileWidget } from './TurnstileWidget.tsx';
import { useToast } from './Toast.tsx';

interface SingleMessageViewProps {
  shortCode: string;
  onBack: () => void;
  onShare: (msg: PublicMessage) => void;
  onReport: (target: { type: 'message' | 'reply'; id: string; label: string }) => void;
  turnstileSiteKey: string | null;
  maxReplyLength: number;
  repliesEnabled?: boolean;
  reactionsEnabled?: boolean;
  theme: ThemeMode;
  onSavedCountChange?: (count: number) => void;
}

export function SingleMessageView({
  shortCode,
  onBack,
  onShare,
  onReport,
  turnstileSiteKey,
  maxReplyLength,
  repliesEnabled = true,
  reactionsEnabled = true,
  theme,
}: SingleMessageViewProps) {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [lockedUntil, setLockedUntil] = useState<string | null>(null);
  const [message, setMessage] = useState<PublicMessage | null>(null);
  const [replies, setReplies] = useState<PublicReply[]>([]);
  const [likedMsg, setLikedMsg] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [activeReactions, setActiveReactions] = useState<Partial<Record<ReactionKey, boolean>>>({});
  const [likedReplies, setLikedReplies] = useState<Record<string, boolean>>({});
  const [envelopeOpen, setEnvelopeOpen] = useState(false);
  const [fontScale, setFontScale] = useState<FontScale>(() => getReadingFontScale());

  // Reply form
  const [replyBody, setReplyBody] = useState('');
  const [website, setWebsite] = useState('');
  const [startedAt, setStartedAt] = useState<number>(() => Date.now());
  const [turnstileToken, setTurnstileToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const loadMessage = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    setLockedUntil(null);
    setEnvelopeOpen(false);
    try {
      const data = await fetchSingleMessageByCode(shortCode);
      if (data.lockedUntil) {
        setLockedUntil(data.lockedUntil);
        return;
      }
      if (!data.message) {
        setNotFound(true);
        return;
      }
      setMessage(data.message);
      setReplies(data.replies);
      setLikedMsg(isMessageLikedLocally(data.message.id));
      setSavedMsg(isMessageSavedLocally(data.message.id));
      setActiveReactions({
        love: hasUserReactedLocally(data.message.id, 'love'),
        rose: hasUserReactedLocally(data.message.id, 'rose'),
        sparkle: hasUserReactedLocally(data.message.id, 'sparkle'),
        dua: hasUserReactedLocally(data.message.id, 'dua'),
      });
      const replyLikeMap: Record<string, boolean> = {};
      for (const r of data.replies) replyLikeMap[r.id] = isReplyLikedLocally(r.id);
      setLikedReplies(replyLikeMap);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [shortCode]);

  useEffect(() => {
    setStartedAt(Date.now());
    loadMessage();
  }, [loadMessage]);

  const changeFontScale = (next: FontScale) => {
    setFontScale(next);
    setReadingFontScale(next);
  };

  const handleToggleMessageLike = async () => {
    if (!message) return;
    triggerHaptic(10);
    const prevLiked = likedMsg;
    const nextLiked = !prevLiked;
    setLikedMsg(nextLiked);
    setMessage((m) =>
      m ? { ...m, likesCount: Math.max(0, m.likesCount + (nextLiked ? 1 : -1)) } : m,
    );
    setMessageLikedLocally(message.id, nextLiked);
    try {
      const result = await togglePublicLike('message', message.id);
      setLikedMsg(result.liked);
      setMessage((m) => (m ? { ...m, likesCount: result.likesCount } : m));
      setMessageLikedLocally(message.id, result.liked);
    } catch {
      setLikedMsg(prevLiked);
      setMessageLikedLocally(message.id, prevLiked);
    }
  };

  const handleToggleReaction = async (key: ReactionKey) => {
    if (!message) return;
    triggerHaptic(8);
    const prevActive = Boolean(activeReactions[key]);
    const nextActive = !prevActive;
    setActiveReactions((prev) => ({ ...prev, [key]: nextActive }));
    setMessage((m) => {
      if (!m) return m;
      const curr = Number(m.reactions?.[key] ?? 0);
      return {
        ...m,
        reactions: { ...m.reactions, [key]: Math.max(0, curr + (nextActive ? 1 : -1)) },
      };
    });
    setUserReactedLocally(message.id, key, nextActive);
    try {
      const res = await toggleMessageReaction(message.id, key);
      setActiveReactions((prev) => ({ ...prev, [key]: res.active }));
      setMessage((m) => (m ? { ...m, reactions: res.reactions } : m));
      setUserReactedLocally(message.id, key, res.active);
    } catch {
      setActiveReactions((prev) => ({ ...prev, [key]: prevActive }));
      setUserReactedLocally(message.id, key, prevActive);
    }
  };

  const handleToggleReplyLike = async (replyId: string) => {
    triggerHaptic(8);
    const prevLiked = Boolean(likedReplies[replyId]);
    const nextLiked = !prevLiked;
    setLikedReplies((prev) => ({ ...prev, [replyId]: nextLiked }));
    setReplies((prev) =>
      prev.map((r) =>
        r.id === replyId ? { ...r, likesCount: Math.max(0, r.likesCount + (nextLiked ? 1 : -1)) } : r,
      ),
    );
    setReplyLikedLocally(replyId, nextLiked);
    try {
      const result = await togglePublicLike('reply', replyId);
      setLikedReplies((prev) => ({ ...prev, [replyId]: result.liked }));
      setReplies((prev) =>
        prev.map((r) => (r.id === replyId ? { ...r, likesCount: result.likesCount } : r)),
      );
      setReplyLikedLocally(replyId, result.liked);
    } catch {
      setLikedReplies((prev) => ({ ...prev, [replyId]: prevLiked }));
      setReplyLikedLocally(replyId, prevLiked);
    }
  };

  const handleReplySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setReplyError(null);
    const trimmed = replyBody.trim();
    if (trimmed.length < 2 || trimmed.length > maxReplyLength) {
      setReplyError(`الرد لازم يكون بين حرفين و${maxReplyLength} حرف`);
      return;
    }
    setSubmitting(true);
    try {
      const result = await createPublicReply({
        shortCode,
        body: trimmed,
        website,
        startedAt,
        turnstileToken,
      });
      setReplyBody('');
      setStartedAt(Date.now());
      if (result.pendingReview) {
        showToast('وصل ردك وبيمر على المراجعة قبل ما ينشر');
      } else {
        setReplies((prev) => [...prev, result.reply]);
        setMessage((m) => (m ? { ...m, repliesCount: m.repliesCount + 1 } : m));
        showToast('نزل ردك!');
      }
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : 'ما قدرنا نرسل الرد الحين، جرّب مرة ثانية');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16">
        <BrandLoader size="lg" label="لحظة.. نفتح لك الرسالة" />
      </div>
    );
  }

  if (lockedUntil) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#EDE8D0] dark:bg-[#2A151A] flex items-center justify-center text-[#791C2E] dark:text-[#EDE8D0]">
          <Clock className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-bold text-[#791C2E] dark:text-[#F8F6EF]">
          هالرسالة مجدولة.. ما جاء وقتها بعد!
        </h1>
        <p className="text-sm text-[#6E4F55] dark:text-[#D6C9C4]">
          بتفتح تلقائي بتاريخ:{' '}
          <strong className="text-[#36171D] dark:text-[#F8F6EF]">
            {new Date(lockedUntil).toLocaleString('ar-SA')}
          </strong>
        </p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-6 rounded-xl bg-[#C42348] text-white text-sm font-bold cursor-pointer"
        >
          ارجع للرئيسية
        </button>
      </div>
    );
  }

  if (notFound || !message) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <p className="text-4xl font-bold text-[#791C2E] dark:text-[#C42348] tabular-nums">404</p>
        <h1 className="text-2xl font-bold text-[#36171D] dark:text-[#F8F6EF]">
          هالرسالة مو موجودة!
        </h1>
        <p className="text-sm text-[#6E4F55] dark:text-[#D6C9C4]">
          يمكن الرابط غلط أو انحذفت الرسالة.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-6 rounded-xl bg-[#C42348] text-white text-sm font-bold cursor-pointer"
        >
          ارجع للرئيسية
        </button>
      </div>
    );
  }

  const isDarkCard = message.cardStyle === 'dark';
  const moodLabel = getMoodLabel(message.moodTag);
  const bodySizeClass =
    fontScale === 'sm'
      ? 'text-base sm:text-[17px]'
      : fontScale === 'lg'
        ? 'text-xl sm:text-2xl'
        : 'text-lg sm:text-[20px]';

  return (
    <div className="max-w-2xl mx-auto px-3 sm:px-4 py-6 sm:py-10 space-y-7">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-bold text-[#6E4F55] dark:text-[#D6C9C4] hover:text-[#C42348] cursor-pointer min-h-[40px]"
        >
          <ArrowRight className="w-4 h-4" />
          <span>رجوع للرسايل</span>
        </button>

        {/* A- / A+ Reading Size Controls */}
        <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B]">
          {(['sm', 'md', 'lg'] as FontScale[]).map((s, idx) => (
            <button
              key={s}
              type="button"
              onClick={() => changeFontScale(s)}
              title={`حجم الخط ${s === 'sm' ? 'صغير' : s === 'md' ? 'وسط' : 'كبير'}`}
              aria-label={`حجم الخط ${s === 'sm' ? 'صغير' : s === 'md' ? 'وسط' : 'كبير'}`}
              className={`min-w-[34px] min-h-[30px] rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                fontScale === s
                  ? 'bg-[#791C2E] text-white'
                  : 'text-[#6E4F55] dark:text-[#D6C9C4]'
              }`}
            >
              {s === 'sm' ? 'A-' : s === 'md' ? 'A' : 'A+'}
            </button>
          ))}
        </div>
      </div>

      {/* Sealed Envelope Tap-to-Open Reveal */}
      {!envelopeOpen ? (
        <button
          type="button"
          onClick={() => {
            triggerHaptic(15);
            setEnvelopeOpen(true);
          }}
          className="w-full rounded-3xl border-2 border-[#791C2E]/40 dark:border-[#C42348]/50 bg-[#EDE8D0] dark:bg-[#2A151A] p-8 sm:p-12 text-center space-y-5 shadow-lg cursor-pointer hover:border-[#C42348] transition-all group"
        >
          <div className="w-20 h-20 mx-auto rounded-2xl bg-[#791C2E] text-[#F8F6EF] flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
            <Mail className="w-10 h-10" />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#6E4F55] dark:text-[#D6C9C4]">
              لك رسالة مجهولة.. اضغط عليها وافتحها
            </p>
            <h1 dir="auto" className="text-2xl sm:text-3xl font-bold text-[#791C2E] dark:text-[#EDE8D0]">
              {message.recipientName}
            </h1>
            {moodLabel && (
              <p className="text-xs font-medium text-[#6E4F55] dark:text-[#D6C9C4]">{moodLabel}</p>
            )}
          </div>
          <span className="inline-flex items-center justify-center min-h-[46px] px-7 rounded-2xl bg-[#C42348] text-white text-sm font-bold shadow-md">
            افتح الرسالة
          </span>
        </button>
      ) : (
        <article
          className={`rounded-3xl border p-6 sm:p-9 space-y-6 shadow-md animate-hezma-fade-up ${
            isDarkCard
              ? 'bg-[#2A151A] text-[#F8F6EF] border-[#791C2E]/50'
              : message.cardStyle === 'classic'
                ? 'bg-[#EDE8D0]/80 dark:bg-[#261B1E] border-[#DFD5B5] dark:border-[#3A262B]'
                : 'bg-white dark:bg-[#22191B] border-[#E4DBC3] dark:border-[#3A262B]'
          }`}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className={`text-xs font-medium mb-1 ${isDarkCard ? 'text-[#EDE8D0]/75' : 'text-[#6E4F55] dark:text-[#D6C9C4]'}`}>
                إلى:{moodLabel ? ` · ${moodLabel}` : ''}
              </p>
              <h1
                dir="auto"
                className={`text-2xl sm:text-3xl font-bold ${isDarkCard ? 'text-[#EDE8D0]' : 'text-[#791C2E] dark:text-[#F8F6EF]'}`}
              >
                {message.recipientName}
              </h1>
            </div>
            <span
              dir="ltr"
              className={`text-xs font-mono tabular-nums ${isDarkCard ? 'text-[#EDE8D0]/75' : 'text-[#6E4F55] dark:text-[#D6C9C4]'}`}
            >
              hezma.sa/{message.shortCode}
            </span>
          </div>

          <p dir="auto" className={`${bodySizeClass} leading-[1.9] whitespace-pre-line break-words`}>
            {message.body}
          </p>
          {message.editedAt && (
            <span className={`block text-xs ${isDarkCard ? 'text-[#EDE8D0]/75' : 'text-[#6E4F55] dark:text-[#D6C9C4]'}`}>
              (معدّلة)
            </span>
          )}

          {reactionsEnabled && (
            <div className="flex flex-wrap items-center gap-2">
              {REACTION_TYPES.map((r) => {
                const count = Number(message.reactions?.[r.key] ?? 0);
                const active = Boolean(activeReactions[r.key]);
                return (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => handleToggleReaction(r.key)}
                    aria-pressed={active}
                    className={`min-h-[38px] px-3 rounded-xl border text-sm inline-flex items-center gap-1.5 tabular-nums cursor-pointer transition-transform active:scale-95 ${
                      active
                        ? 'border-[#C42348] bg-[#C42348]/15 font-bold'
                        : 'border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF]/70 dark:bg-[#181213]'
                    }`}
                  >
                    <span>{r.emoji}</span>
                    {count > 0 && <span>{count}</span>}
                  </button>
                );
              })}
            </div>
          )}

          <div className="pt-5 border-t border-[#E4DBC3] dark:border-[#3A262B] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleMessageLike}
                aria-pressed={likedMsg}
                className={`min-h-[42px] px-3.5 rounded-xl flex items-center gap-2 text-sm font-bold tabular-nums cursor-pointer ${
                  likedMsg
                    ? 'bg-[#C42348]/15 text-[#C42348]'
                    : 'bg-[#F8F6EF] dark:bg-[#181213] text-[#36171D] dark:text-[#F8F6EF]'
                }`}
              >
                <Heart className={`w-4 h-4 ${likedMsg ? 'fill-current' : ''}`} />
                <span>{message.likesCount}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = toggleMessageSavedLocally(message.id);
                  setSavedMsg(next);
                  triggerHaptic(8);
                  showToast(next ? 'حفظناها لك في المحفوظات' : 'شلناها من المحفوظات');
                }}
                aria-pressed={savedMsg}
                aria-label={savedMsg ? 'شيل من المحفوظات' : 'حفظ'}
                className={`min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center border border-[#E4DBC3] dark:border-[#3A262B] cursor-pointer ${
                  savedMsg ? 'text-[#C42348]' : 'text-[#6E4F55] dark:text-[#D6C9C4]'
                }`}
              >
                <Bookmark className={`w-4 h-4 ${savedMsg ? 'fill-current' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => onShare(message)}
                className="min-h-[42px] px-4 rounded-xl bg-[#C42348] hover:bg-[#A61C3B] text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>شارك البطاقة</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onReport({ type: 'message', id: message.id, label: `الرسالة #${message.shortCode}` })
                }
                aria-label="بلّغ عن هالرسالة"
                className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-[#6E4F55] dark:text-[#D6C9C4] hover:text-[#C42348] cursor-pointer"
              >
                <Flag className="w-4 h-4" />
              </button>
            </div>

            <time dateTime={message.createdAt} className="text-xs text-[#6E4F55] dark:text-[#D6C9C4]">
              {formatRelativeArabic(message.createdAt)}
            </time>
          </div>
        </article>
      )}

      {/* Replies */}
      <section aria-labelledby="replies-heading" className="space-y-4">
        <h2
          id="replies-heading"
          className="text-lg font-bold text-[#791C2E] dark:text-[#F8F6EF] flex items-center gap-2"
        >
          <MessageCircle className="w-5 h-5 text-[#C42348]" />
          <span>الردود</span>
          <span className="text-sm font-normal text-[#6E4F55] dark:text-[#D6C9C4] tabular-nums">
            ({replies.length})
          </span>
        </h2>

        {repliesEnabled && (
          <form
            onSubmit={handleReplySubmit}
            className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-4 sm:p-5 space-y-3"
          >
            <div className="sr-only" aria-hidden="true">
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-between">
              <label htmlFor="reply-body" className="text-sm font-bold">
                اكتب ردك بمجهولية
              </label>
              <span className="text-xs tabular-nums text-[#6E4F55] dark:text-[#D6C9C4]">
                {replyBody.length} / {maxReplyLength}
              </span>
            </div>
            <textarea
              id="reply-body"
              rows={3}
              minLength={2}
              maxLength={maxReplyLength}
              dir="auto"
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              placeholder="اكتب ردك أو تعليقك بكل لطف..."
              className="w-full p-3.5 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#F8F6EF] dark:bg-[#181213] text-base sm:text-sm focus:outline-none focus:border-[#C42348]"
            />

            <TurnstileWidget siteKey={turnstileSiteKey} onToken={setTurnstileToken} theme={theme} />

            {replyError && (
              <p role="alert" className="text-xs text-red-700 dark:text-red-300">
                {replyError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#6E4F55] dark:text-[#D6C9C4] inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#C42348]" />
                بدون تسجيل ولا ينعرف مين أنت
              </span>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[42px] px-5 rounded-xl bg-[#C42348] hover:bg-[#A61C3B] text-white text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'جاري الإرسال...' : 'رد'}
              </button>
            </div>
          </form>
        )}

        {replies.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E4DBC3] dark:border-[#3A262B] p-8 text-center text-sm text-[#6E4F55] dark:text-[#D6C9C4]">
            ما فيه ردود للحين.. عندك تعليق؟ اكتب أول رد!
          </div>
        ) : (
          <div className="space-y-3">
            {replies.map((reply) => {
              const rLiked = Boolean(likedReplies[reply.id]);
              return (
                <div
                  key={reply.id}
                  className="rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-4 sm:p-5 space-y-3"
                >
                  <p dir="auto" className="text-sm sm:text-[15px] leading-relaxed whitespace-pre-line">
                    {reply.body}
                  </p>
                  <div className="flex items-center justify-between text-xs text-[#6E4F55] dark:text-[#D6C9C4]">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleReplyLike(reply.id)}
                        aria-pressed={rLiked}
                        className={`min-h-[36px] px-2.5 rounded-lg flex items-center gap-1.5 tabular-nums cursor-pointer ${
                          rLiked ? 'bg-[#C42348]/15 text-[#C42348]' : 'hover:bg-[#F8F6EF] dark:hover:bg-[#181213]'
                        }`}
                      >
                        <Heart className={`w-3.5 h-3.5 ${rLiked ? 'fill-current' : ''}`} />
                        <span>{reply.likesCount}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onReport({ type: 'reply', id: reply.id, label: 'هالرد' })}
                        aria-label="بلّغ عن هالرد"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:text-[#C42348] cursor-pointer"
                      >
                        <Flag className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <time dateTime={reply.createdAt}>{formatRelativeArabic(reply.createdAt)}</time>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
