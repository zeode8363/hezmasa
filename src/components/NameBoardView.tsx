import { useEffect, useState } from 'react';
import { ArrowRight, Check, Copy, PenLine, Share2 } from 'lucide-react';
import { fetchPublicMessages, toggleMessageReaction, togglePublicLike } from '../lib/firestore-service.ts';
import type { ReactionKey } from '../shared/arabic.ts';
import { NAME_BOARD_SHARE_TEMPLATES, buildXShareUrl } from '../shared/shareCopy.ts';
import type { PublicMessage } from '../types.ts';
import {
  hasUserReactedLocally,
  isMessageLikedLocally,
  isMessageSavedLocally,
  setMessageLikedLocally,
  setUserReactedLocally,
  toggleMessageSavedLocally,
  triggerHaptic,
} from '../utils/localPrefs.ts';
import { BrandLoader } from './BrandLoader.tsx';
import { MessageCard } from './MessageCard.tsx';
import { useToast } from './Toast.tsx';

interface NameBoardViewProps {
  recipientName: string;
  reactionsEnabled: boolean;
  socialX?: string;
  onBack: () => void;
  onOpenCompose: (prefillName: string) => void;
  onOpenMessage: (shortCode: string) => void;
  onShare: (msg: PublicMessage) => void;
  onReport: (msg: PublicMessage) => void;
  refreshTrigger: number;
}

export function NameBoardView({
  recipientName,
  reactionsEnabled,
  socialX,
  onBack,
  onOpenCompose,
  onOpenMessage,
  onShare,
  onReport,
  refreshTrigger,
}: NameBoardViewProps) {
  const { showToast } = useToast();
  const [messages, setMessages] = useState<PublicMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [savedMap, setSavedMap] = useState<Record<string, boolean>>({});
  const [reactionsMap, setReactionsMap] = useState<Record<string, Partial<Record<ReactionKey, boolean>>>>({});

  const boardUrl = `${window.location.origin}/to/${encodeURIComponent(recipientName)}`;
  const shareText = NAME_BOARD_SHARE_TEMPLATES[0].getText({ recipientName, url: boardUrl });

  useEffect(() => {
    setLoading(true);
    fetchPublicMessages({
      sort: 'latest',
      queryText: recipientName,
      exactBoardName: true,
      pageSize: 50,
    })
      .then((res) => {
        setMessages(res.messages);
        const lm: Record<string, boolean> = {};
        const sm: Record<string, boolean> = {};
        const rm: Record<string, Partial<Record<ReactionKey, boolean>>> = {};
        for (const m of res.messages) {
          lm[m.id] = isMessageLikedLocally(m.id);
          sm[m.id] = isMessageSavedLocally(m.id);
          rm[m.id] = {
            love: hasUserReactedLocally(m.id, 'love'),
            rose: hasUserReactedLocally(m.id, 'rose'),
            sparkle: hasUserReactedLocally(m.id, 'sparkle'),
            dua: hasUserReactedLocally(m.id, 'dua'),
          };
        }
        setLikedMap(lm);
        setSavedMap(sm);
        setReactionsMap(rm);
      })
      .finally(() => setLoading(false));
  }, [recipientName, refreshTrigger]);

  const handleCopyBoard = async () => {
    try {
      await navigator.clipboard.writeText(boardUrl);
      triggerHaptic(10);
      setCopied(true);
      showToast('انسخنا لك رابط صفحتك');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast('ما ضبط النسخ، انسخه يدوي', 'error');
    }
  };

  const handleToggleLike = async (msg: PublicMessage) => {
    const next = !likedMap[msg.id];
    setLikedMap((p) => ({ ...p, [msg.id]: next }));
    setMessages((p) =>
      p.map((m) => (m.id === msg.id ? { ...m, likesCount: Math.max(0, m.likesCount + (next ? 1 : -1)) } : m)),
    );
    setMessageLikedLocally(msg.id, next);
    try {
      const r = await togglePublicLike('message', msg.id);
      setLikedMap((p) => ({ ...p, [msg.id]: r.liked }));
      setMessages((p) => p.map((m) => (m.id === msg.id ? { ...m, likesCount: r.likesCount } : m)));
      setMessageLikedLocally(msg.id, r.liked);
    } catch {
      setLikedMap((p) => ({ ...p, [msg.id]: !next }));
    }
  };

  const handleToggleReaction = async (msg: PublicMessage, key: ReactionKey) => {
    const next = !reactionsMap[msg.id]?.[key];
    setReactionsMap((p) => ({ ...p, [msg.id]: { ...p[msg.id], [key]: next } }));
    setUserReactedLocally(msg.id, key, next);
    try {
      const res = await toggleMessageReaction(msg.id, key);
      setMessages((p) => p.map((m) => (m.id === msg.id ? { ...m, reactions: res.reactions } : m)));
      setReactionsMap((p) => ({ ...p, [msg.id]: { ...p[msg.id], [key]: res.active } }));
    } catch {
      // Revert silently
    }
  };

  return (
    <main className="max-w-6xl mx-auto px-3 sm:px-6 py-8 sm:py-12 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-bold text-[#6E4F55] dark:text-[#D6C9C4] hover:text-[#C42348] cursor-pointer"
      >
        <ArrowRight className="w-4 h-4" />
        <span>كل الرسايل</span>
      </button>

      <section className="rounded-3xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#EDE8D0]/65 dark:bg-[#2A151A] p-6 sm:p-10 text-center space-y-4">
        <p className="text-xs font-bold text-[#6E4F55] dark:text-[#D6C9C4]">عندك شي تقوله لـ «{recipientName}»؟</p>
        <h1 dir="auto" className="text-3xl sm:text-5xl font-bold text-[#791C2E] dark:text-[#F8F6EF]">
          {recipientName}
        </h1>
        <p className="text-sm text-[#6E4F55] dark:text-[#D6C9C4] tabular-nums">
          {messages.length} رسالة واصلة · حط هالرابط في البايو عشان تجيك رسايل أكثر
        </p>

        <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => onOpenCompose(recipientName)}
            className="min-h-[44px] px-5 rounded-xl bg-[#C42348] hover:bg-[#A61C3B] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <PenLine className="w-4 h-4" />
            <span>اكتب لـ {recipientName}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyBoard}
            className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-[#22191B] border border-[#E4DBC3] dark:border-[#3A262B] text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-[#C42348]" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'انتسخ!' : 'انسخ رابط الصفحة'}</span>
          </button>

          <a
            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-[#22191B] border border-[#E4DBC3] dark:border-[#3A262B] text-sm font-bold inline-flex items-center gap-1.5 hover:border-[#C42348]"
          >
            <Share2 className="w-4 h-4" />
            <span>واتساب</span>
          </a>

          <a
            href={buildXShareUrl({
              socialX,
              recipientName,
              url: boardUrl,
              customText: shareText,
            })}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-[#22191B] border border-[#E4DBC3] dark:border-[#3A262B] text-sm font-bold inline-flex items-center gap-1.5 hover:border-[#C42348]"
          >
            <span>شارك في X</span>
          </a>
        </div>
      </section>

      {loading ? (
        <BrandLoader size="lg" label="لحظة.. نحمّل لك الرسايل" />
      ) : messages.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#E4DBC3] dark:border-[#3A262B] p-10 text-center space-y-3">
          <p className="text-base font-bold text-[#36171D] dark:text-[#F8F6EF]">
            ما وصلت رسايل لـ «{recipientName}» للحين.. كن أول واحد يكتب له!
          </p>
          <p className="text-sm text-[#6E4F55] dark:text-[#D6C9C4]">
            شارك هالرابط مع أصحابك أو حطه في البايو عشان يرسلون لك على راحتهم.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {messages.map((msg) => (
            <MessageCard
              key={msg.id}
              message={msg}
              liked={Boolean(likedMap[msg.id])}
              saved={Boolean(savedMap[msg.id])}
              reactionsEnabled={reactionsEnabled}
              activeReactions={reactionsMap[msg.id]}
              onToggleLike={handleToggleLike}
              onToggleSave={(m) => {
                const next = toggleMessageSavedLocally(m.id);
                setSavedMap((p) => ({ ...p, [m.id]: next }));
                showToast(next ? 'حفظناها لك' : 'شلناها من المحفوظات');
              }}
              onToggleReaction={handleToggleReaction}
              onOpenMessage={onOpenMessage}
              onShare={onShare}
              onReport={onReport}
            />
          ))}
        </div>
      )}
    </main>
  );
}
