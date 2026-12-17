import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Flag, Heart, MessageCircle, Share2, ShieldCheck } from 'lucide-react';
import { formatRelativeArabic } from '../shared/arabic.ts';
import type { PublicMessage, PublicReply } from '../types.ts';
import {
  isMessageLikedLocally,
  isReplyLikedLocally,
  setMessageLikedLocally,
  setReplyLikedLocally,
  type ThemeMode,
} from '../utils/localPrefs.ts';
import { TurnstileWidget } from './TurnstileWidget.tsx';
import { useToast } from './Toast.tsx';

interface SingleMessageViewProps {
  shortCode: string;
  onBack: () => void;
  onShare: (msg: PublicMessage) => void;
  onReport: (target: { type: 'message' | 'reply'; id: string; label: string }) => void;
  turnstileSiteKey: string | null;
  maxReplyLength: number;
  theme: ThemeMode;
}

export function SingleMessageView({
  shortCode,
  onBack,
  onShare,
  onReport,
  turnstileSiteKey,
  maxReplyLength,
  theme,
}: SingleMessageViewProps) {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [message, setMessage] = useState<PublicMessage | null>(null);
  const [replies, setReplies] = useState<PublicReply[]>([]);
  const [likedMsg, setLikedMsg] = useState(false);
  const [likedReplies, setLikedReplies] = useState<Record<string, boolean>>({});

  // Reply form state
  const [replyBody, setReplyBody] = useState('');
  const [website, setWebsite] = useState('');
  const [startedAt, setStartedAt] = useState<number>(() => Date.now());
  const [turnstileToken, setTurnstileToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const loadMessage = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    try {
      const res = await fetch(`/api/messages/${encodeURIComponent(shortCode)}`);
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      const json = await res.json();
      if (!res.ok || !json.message) {
        setNotFound(true);
        return;
      }
      setMessage(json.message);
      setReplies(json.replies ?? []);
      setLikedMsg(isMessageLikedLocally(json.message.id));
      const replyLikeMap: Record<string, boolean> = {};
      for (const r of json.replies ?? []) {
        replyLikeMap[r.id] = isReplyLikedLocally(r.id);
      }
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

  const handleToggleMessageLike = async () => {
    if (!message) return;
    const prevLiked = likedMsg;
    const nextLiked = !prevLiked;
    setLikedMsg(nextLiked);
    setMessage((m) =>
      m ? { ...m, likesCount: Math.max(0, m.likesCount + (nextLiked ? 1 : -1)) } : m,
    );
    setMessageLikedLocally(message.id, nextLiked);

    try {
      const res = await fetch('/api/likes/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType: 'message', targetId: message.id }),
      });
      if (res.ok) {
        const json = await res.json();
        setLikedMsg(json.liked);
        setMessage((m) => (m ? { ...m, likesCount: json.likesCount } : m));
        setMessageLikedLocally(message.id, json.liked);
      }
    } catch {
      setLikedMsg(prevLiked);
    }
  };

  const handleToggleReplyLike = async (replyId: string) => {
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
      const res = await fetch('/api/likes/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType: 'reply', targetId: replyId }),
      });
      if (res.ok) {
        const json = await res.json();
        setLikedReplies((prev) => ({ ...prev, [replyId]: json.liked }));
        setReplies((prev) =>
          prev.map((r) => (r.id === replyId ? { ...r, likesCount: json.likesCount } : r)),
        );
        setReplyLikedLocally(replyId, json.liked);
      }
    } catch {
      setLikedReplies((prev) => ({ ...prev, [replyId]: prevLiked }));
    }
  };

  const handleReplySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setReplyError(null);
    const trimmed = replyBody.trim();
    if (trimmed.length < 2 || trimmed.length > maxReplyLength) {
      setReplyError(`الرد يجب أن يكون بين حرفين و${maxReplyLength} حرفاً`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/messages/${encodeURIComponent(shortCode)}/replies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: trimmed,
          website,
          startedAt,
          turnstileToken,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setReplyError(json.error || 'تعذر نشر الرد');
        return;
      }

      setReplyBody('');
      setStartedAt(Date.now());
      if (json.pendingReview) {
        showToast('تم استلام ردك وهو بانتظار المراجعة');
      } else if (json.reply) {
        setReplies((prev) => [...prev, json.reply]);
        setMessage((m) => (m ? { ...m, repliesCount: m.repliesCount + 1 } : m));
        showToast('تمت إضافة ردك المجهول');
      }
    } catch {
      setReplyError('تعذر الاتصال بالخادم');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10 space-y-5">
        <div className="h-6 w-28 rounded-lg bg-[#EAE4E0]/60 dark:bg-[#2D2125] animate-pulse" />
        <div className="h-64 rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#181214] animate-pulse" />
      </div>
    );
  }

  if (notFound || !message) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <p className="text-4xl font-bold text-[#791C2E] dark:text-[#E37589] tabular-nums">404</p>
        <h1 className="text-2xl font-bold text-[#1A1416] dark:text-[#F5F1ED]">
          لم يتم العثور على الرسالة
        </h1>
        <p className="text-sm text-[#6B5E62] dark:text-[#A9989E]">
          قد يكون الرابط غير صحيح أو تم إخفاء الرسالة من قبل الإدارة.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-6 rounded-xl bg-[#791C2E] dark:bg-[#B5334C] text-white text-sm font-semibold cursor-pointer"
        >
          العودة إلى الرئيسية
        </button>
      </div>
    );
  }

  const isDarkCard = message.cardStyle === 'dark';

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 sm:py-12 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-[#6B5E62] dark:text-[#A9989E] hover:text-[#791C2E] dark:hover:text-[#F5F1ED] cursor-pointer"
      >
        <ArrowRight className="w-4 h-4" />
        <span>العودة إلى الرسائل</span>
      </button>

      {/* Focused Single Letter Card */}
      <article
        className={`rounded-2xl border p-6 sm:p-9 space-y-6 ${
          isDarkCard
            ? 'bg-[#1A1416] text-[#F5F1ED] border-[#2D2125]'
            : message.cardStyle === 'classic'
              ? 'bg-[#FAF9F6] dark:bg-[#1F1619] border-[#E5DDD6] dark:border-[#35262B]'
              : 'bg-white dark:bg-[#181214] border-[#EAE4E0] dark:border-[#2D2125]'
        }`}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className={`text-xs font-medium mb-1 ${isDarkCard ? 'text-[#A9989E]' : 'text-[#6B5E62] dark:text-[#A9989E]'}`}>
              رسالة مجهولة إلى
            </p>
            <h1
              dir="auto"
              className={`text-2xl sm:text-3xl font-bold ${
                isDarkCard ? 'text-[#E37589]' : 'text-[#791C2E] dark:text-[#E37589]'
              }`}
            >
              {message.recipientName}
            </h1>
          </div>
          <div className="text-end">
            <span
              dir="ltr"
              className={`text-xs font-mono tabular-nums ${isDarkCard ? 'text-[#A9989E]' : 'text-[#6B5E62] dark:text-[#A9989E]'}`}
            >
              hezma.sa/{message.shortCode}
            </span>
          </div>
        </div>

        <p
          dir="auto"
          className="text-lg sm:text-xl leading-[1.85] whitespace-pre-line break-words"
        >
          {message.body}
        </p>

        <div
          className={`pt-5 border-t ${
            isDarkCard ? 'border-[#2D2125]' : 'border-[#EAE4E0] dark:border-[#2D2125]'
          } flex flex-wrap items-center justify-between gap-3`}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleMessageLike}
              aria-pressed={likedMsg}
              className={`min-h-[42px] px-3.5 rounded-xl flex items-center gap-2 text-sm font-semibold tabular-nums cursor-pointer transition-colors ${
                likedMsg
                  ? 'bg-[#F5ECEE] dark:bg-[#2C151B] text-[#791C2E] dark:text-[#E37589]'
                  : isDarkCard
                    ? 'bg-[#241A1D] text-[#F5F1ED] hover:bg-[#2D2125]'
                    : 'bg-[#FAF9F6] dark:bg-[#241A1D] hover:bg-[#F5ECEE] dark:hover:bg-[#2C151B]'
              }`}
            >
              <Heart className={`w-4 h-4 ${likedMsg ? 'fill-current' : ''}`} />
              <span>{message.likesCount}</span>
            </button>

            <button
              type="button"
              onClick={() => onShare(message)}
              className={`min-h-[42px] px-4 rounded-xl flex items-center gap-2 text-sm font-semibold cursor-pointer ${
                isDarkCard
                  ? 'bg-[#B5334C] text-white hover:bg-[#9E2A40]'
                  : 'bg-[#791C2E] text-white hover:bg-[#5E1523] dark:bg-[#B5334C] dark:hover:bg-[#9E2A40]'
              }`}
            >
              <Share2 className="w-4 h-4" />
              <span>مشاركة / بطاقة القصة</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onReport({
                  type: 'message',
                  id: message.id,
                  label: `الرسالة #${message.shortCode}`,
                })
              }
              aria-label="إبلاغ عن هذه الرسالة"
              className={`min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border ${
                isDarkCard
                  ? 'border-[#2D2125] text-[#A9989E] hover:text-red-400'
                  : 'border-[#EAE4E0] dark:border-[#2D2125] text-[#6B5E62] dark:text-[#A9989E] hover:text-red-600'
              } cursor-pointer`}
            >
              <Flag className="w-4 h-4" />
            </button>
          </div>

          <time
            dateTime={message.createdAt}
            className={`text-xs ${isDarkCard ? 'text-[#A9989E]' : 'text-[#6B5E62] dark:text-[#A9989E]'}`}
          >
            {formatRelativeArabic(message.createdAt)}
          </time>
        </div>
      </article>

      {/* Anonymous Replies Thread */}
      <section aria-labelledby="replies-heading" className="space-y-5">
        <div className="flex items-center justify-between">
          <h2
            id="replies-heading"
            className="text-lg font-bold text-[#1A1416] dark:text-[#F5F1ED] flex items-center gap-2"
          >
            <MessageCircle className="w-5 h-5 text-[#791C2E] dark:text-[#E37589]" />
            <span>الردود المجهولة</span>
            <span className="text-sm font-normal text-[#6B5E62] dark:text-[#A9989E] tabular-nums">
              ({replies.length})
            </span>
          </h2>
        </div>

        {/* Reply Form */}
        <form
          onSubmit={handleReplySubmit}
          className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#181214] p-5 space-y-3.5"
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
            <label
              htmlFor="reply-body"
              className="text-sm font-semibold text-[#1A1416] dark:text-[#F5F1ED]"
            >
              أضف رداً مجهولاً
            </label>
            <span className="text-xs tabular-nums text-[#6B5E62] dark:text-[#A9989E]">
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
            placeholder="اكتب تعليقاً لطيفاً أو رداً مجهولاً..."
            className="w-full p-3.5 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#120D0F] text-sm leading-relaxed focus:outline-none focus:border-[#791C2E]"
          />

          <TurnstileWidget siteKey={turnstileSiteKey} onToken={setTurnstileToken} theme={theme} />

          {replyError && (
            <p role="alert" className="text-xs text-red-700 dark:text-red-300">
              {replyError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#6B5E62] dark:text-[#A9989E] inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#791C2E] dark:text-[#E37589]" />
              بدون تسجيل أو كشف هوية
            </span>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] px-5 rounded-xl bg-[#791C2E] hover:bg-[#5E1523] dark:bg-[#B5334C] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'جارٍ الإرسال...' : 'إرسال الرد'}
            </button>
          </div>
        </form>

        {/* Replies List */}
        {replies.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#EAE4E0] dark:border-[#2D2125] p-8 text-center text-sm text-[#6B5E62] dark:text-[#A9989E]">
            لا توجد ردود بعد. كن أول من يترك أثراً طيباً.
          </div>
        ) : (
          <div className="space-y-3">
            {replies.map((reply) => {
              const rLiked = Boolean(likedReplies[reply.id]);
              return (
                <div
                  key={reply.id}
                  className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] p-4 sm:p-5 space-y-3"
                >
                  <p dir="auto" className="text-sm sm:text-[15px] leading-relaxed whitespace-pre-line">
                    {reply.body}
                  </p>
                  <div className="flex items-center justify-between text-xs text-[#6B5E62] dark:text-[#A9989E]">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleReplyLike(reply.id)}
                        aria-pressed={rLiked}
                        className={`min-h-[36px] px-2.5 rounded-lg flex items-center gap-1.5 tabular-nums cursor-pointer ${
                          rLiked
                            ? 'bg-[#F5ECEE] dark:bg-[#2C151B] text-[#791C2E] dark:text-[#E37589]'
                            : 'hover:bg-[#FAF9F6] dark:hover:bg-[#241A1D]'
                        }`}
                      >
                        <Heart className={`w-3.5 h-3.5 ${rLiked ? 'fill-current' : ''}`} />
                        <span>{reply.likesCount}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onReport({ type: 'reply', id: reply.id, label: 'هذا الرد' })
                        }
                        aria-label="إبلاغ عن هذا الرد"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:text-red-600 cursor-pointer"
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
