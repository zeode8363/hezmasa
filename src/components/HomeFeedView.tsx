import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  History,
  PenLine,
  Pin,
  Search,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import {
  fetchPinnedMessages,
  fetchPublicMessages,
  fetchPublicStatsStrip,
  toggleMessageReaction,
  togglePublicLike,
} from '../lib/firestore-service.ts';
import { MOOD_TAGS, type ReactionKey } from '../shared/arabic.ts';
import type { PublicMessage, PublicStatsStrip } from '../types.ts';
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
  getSavedMessageIds,
  hasUserReactedLocally,
  isMessageLikedLocally,
  isMessageSavedLocally,
  setMessageLikedLocally,
  setUserReactedLocally,
  toggleMessageSavedLocally,
  triggerHaptic,
} from '../utils/localPrefs.ts';
import { BrandLoader } from './BrandLoader.tsx';
import { LiveStatsStrip } from './LiveStatsStrip.tsx';
import { MessageCard } from './MessageCard.tsx';
import { QuranVerseCard } from './QuranVerseCard.tsx';
import { useToast } from './Toast.tsx';

interface HomeFeedViewProps {
  onOpenCompose: (prefillName?: string) => void;
  onOpenMessage: (shortCode: string) => void;
  onOpenBoard: (recipientName: string) => void;
  onShare: (msg: PublicMessage) => void;
  onReport: (msg: PublicMessage) => void;
  showTrendingNames: boolean;
  showLiveStats?: boolean;
  showQuranCard?: boolean;
  quranText?: string;
  onlineCount?: number;
  reactionsEnabled: boolean;
  savedOnly?: boolean;
  searchFocusTrigger: number;
  refreshTrigger: number;
  onSavedCountChange?: (count: number) => void;
}

export function HomeFeedView({
  onOpenCompose,
  onOpenMessage,
  onOpenBoard,
  onShare,
  onReport,
  showTrendingNames,
  showLiveStats = true,
  showQuranCard = true,
  quranText,
  onlineCount = 1,
  reactionsEnabled,
  savedOnly = false,
  searchFocusTrigger,
  refreshTrigger,
  onSavedCountChange,
}: HomeFeedViewProps) {
  const { showToast } = useToast();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sort, setSort] = useState<'latest' | 'popular'>('latest');
  const [moodFilter, setMoodFilter] = useState<string>('all');
  const [messages, setMessages] = useState<PublicMessage[]>([]);
  const [pinnedMessages, setPinnedMessages] = useState<PublicMessage[]>([]);
  const [trendingNames, setTrendingNames] = useState<Array<{ name: string; count: number }>>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [stats, setStats] = useState<PublicStatsStrip | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => getRecentSearches());
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [savedMap, setSavedMap] = useState<Record<string, boolean>>({});
  const [reactionsMap, setReactionsMap] = useState<Record<string, Partial<Record<ReactionKey, boolean>>>>({});
  const [copiedBoard, setCopiedBoard] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (e.key === '/' && activeTag !== 'input' && activeTag !== 'textarea') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setQuery('');
        setDebouncedQuery('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (searchFocusTrigger > 0) {
      searchInputRef.current?.focus();
      searchInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [searchFocusTrigger]);

  useEffect(() => {
    if (!savedOnly) {
      fetchPublicStatsStrip().then(setStats).catch(() => {});
      fetchPinnedMessages().then(setPinnedMessages).catch(() => {});
    }
  }, [savedOnly, refreshTrigger]);

  useEffect(() => {
    if (query.trim() !== debouncedQuery) setIsSearching(true);
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
      setIsSearching(false);
      if (query.trim().length >= 2) {
        setRecentSearches(addRecentSearch(query.trim()));
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, debouncedQuery]);

  const fetchMessages = useCallback(
    async (offset = 0, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const savedIds = savedOnly ? getSavedMessageIds() : undefined;
        if (savedOnly && savedIds && savedIds.length === 0) {
          setMessages([]);
          setHasMore(false);
          setSuggestions([]);
          setLoading(false);
          setLoadingMore(false);
          return;
        }

        const res = await fetchPublicMessages({
          sort,
          queryText: debouncedQuery,
          moodTag: moodFilter,
          savedIds,
          offset,
          pageSize: 18,
          showTrendingNames: showTrendingNames && !savedOnly,
        });
        const incoming = res.messages;
        setMessages((prev) => (append ? [...prev, ...incoming] : incoming));
        setHasMore(res.hasMore);
        if (!append) {
          setTrendingNames(res.trendingNames);
          setSuggestions(res.suggestions);
        }

        const allLoaded = append ? [...messages, ...incoming] : incoming;
        const nextLiked: Record<string, boolean> = {};
        const nextSaved: Record<string, boolean> = {};
        const nextReacts: Record<string, Partial<Record<ReactionKey, boolean>>> = {};
        for (const m of [...incoming, ...pinnedMessages]) {
          nextLiked[m.id] = isMessageLikedLocally(m.id);
          nextSaved[m.id] = isMessageSavedLocally(m.id);
          nextReacts[m.id] = {
            love: hasUserReactedLocally(m.id, 'love'),
            rose: hasUserReactedLocally(m.id, 'rose'),
            sparkle: hasUserReactedLocally(m.id, 'sparkle'),
            dua: hasUserReactedLocally(m.id, 'dua'),
          };
        }
        void allLoaded;
        setLikedMap((prev) => (append ? { ...prev, ...nextLiked } : nextLiked));
        setSavedMap((prev) => (append ? { ...prev, ...nextSaved } : nextSaved));
        setReactionsMap((prev) => (append ? { ...prev, ...nextReacts } : nextReacts));
      } catch (err) {
        console.error('Failed to fetch messages from Firestore:', err);
        setError('ما قدرنا نحمّل الرسايل الحين، جرّب تحدّث الصفحة.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [sort, debouncedQuery, moodFilter, showTrendingNames, savedOnly],
  );

  useEffect(() => {
    fetchMessages(0, false);
  }, [fetchMessages, refreshTrigger]);

  const handleToggleLike = async (msg: PublicMessage) => {
    const prevLiked = Boolean(likedMap[msg.id]);
    const nextLiked = !prevLiked;

    setLikedMap((prev) => ({ ...prev, [msg.id]: nextLiked }));
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msg.id
          ? { ...m, likesCount: Math.max(0, m.likesCount + (nextLiked ? 1 : -1)) }
          : m,
      ),
    );
    setPinnedMessages((prev) =>
      prev.map((m) =>
        m.id === msg.id
          ? { ...m, likesCount: Math.max(0, m.likesCount + (nextLiked ? 1 : -1)) }
          : m,
      ),
    );
    setMessageLikedLocally(msg.id, nextLiked);

    try {
      const result = await togglePublicLike('message', msg.id);
      setLikedMap((prev) => ({ ...prev, [msg.id]: result.liked }));
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, likesCount: result.likesCount } : m)),
      );
      setPinnedMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, likesCount: result.likesCount } : m)),
      );
      setMessageLikedLocally(msg.id, result.liked);
    } catch {
      setLikedMap((prev) => ({ ...prev, [msg.id]: prevLiked }));
      setMessageLikedLocally(msg.id, prevLiked);
    }
  };

  const handleToggleReaction = async (msg: PublicMessage, key: ReactionKey) => {
    const prevActive = Boolean(reactionsMap[msg.id]?.[key]);
    const nextActive = !prevActive;

    setReactionsMap((prev) => ({
      ...prev,
      [msg.id]: { ...prev[msg.id], [key]: nextActive },
    }));
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msg.id) return m;
        const curr = Number(m.reactions?.[key] ?? 0);
        return {
          ...m,
          reactions: { ...m.reactions, [key]: Math.max(0, curr + (nextActive ? 1 : -1)) },
        };
      }),
    );
    setPinnedMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msg.id) return m;
        const curr = Number(m.reactions?.[key] ?? 0);
        return {
          ...m,
          reactions: { ...m.reactions, [key]: Math.max(0, curr + (nextActive ? 1 : -1)) },
        };
      }),
    );
    setUserReactedLocally(msg.id, key, nextActive);

    try {
      const result = await toggleMessageReaction(msg.id, key);
      setReactionsMap((prev) => ({
        ...prev,
        [msg.id]: { ...prev[msg.id], [key]: result.active },
      }));
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, reactions: result.reactions } : m)),
      );
      setPinnedMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, reactions: result.reactions } : m)),
      );
      setUserReactedLocally(msg.id, key, result.active);
    } catch {
      setReactionsMap((prev) => ({
        ...prev,
        [msg.id]: { ...prev[msg.id], [key]: prevActive },
      }));
      setUserReactedLocally(msg.id, key, prevActive);
    }
  };

  const handleToggleSave = (msg: PublicMessage) => {
    const nextSaved = toggleMessageSavedLocally(msg.id);
    setSavedMap((prev) => ({ ...prev, [msg.id]: nextSaved }));
    if (savedOnly && !nextSaved) {
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    }
    onSavedCountChange?.(getSavedMessageIds().length);
    showToast(nextSaved ? 'حفظناها لك في الرسايل المحفوظة' : 'شلناها من المحفوظات');
  };

  const handleCopyBoardLink = async (name: string) => {
    const boardUrl = `${window.location.origin}/to/${encodeURIComponent(name)}`;
    try {
      await navigator.clipboard.writeText(boardUrl);
      triggerHaptic(10);
      setCopiedBoard(true);
      showToast('انسخنا لك رابط صفحتك');
      setTimeout(() => setCopiedBoard(false), 2000);
    } catch {
      showToast('ما ضبط النسخ، انسخه يدوي', 'error');
    }
  };

  return (
    <main className="max-w-6xl mx-auto px-3 sm:px-6 pt-6 sm:pt-12 pb-12 space-y-8">
      {/* Hero & Search */}
      <section className="max-w-3xl mx-auto text-center space-y-5">
        {savedOnly ? (
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-4xl font-bold text-[#791C2E] dark:text-[#F8F6EF] inline-flex items-center gap-2">
              <Bookmark className="w-6 h-6 text-[#C42348]" />
              <span>الرسايل المحفوظة</span>
            </h1>
            <p className="text-sm text-[#6E4F55] dark:text-[#D6C9C4]">
              محفوظة على جهازك بس، بدون حسابات ولا أحد يدري عنها.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#791C2E] dark:text-[#F8F6EF] leading-[1.25] [text-wrap:balance]">
              يمكن في أحد كتب لك كلام.. وما قاله لك بوجهك
            </h1>
            <p className="text-sm sm:text-lg text-[#6E4F55] dark:text-[#D6C9C4] max-w-2xl mx-auto leading-relaxed">
              دوّر على اسمك وشوف إذا لك رسالة مجهولة تنتظرك، أو أرسل كلمة بخاطرك لأي شخص بدون ما يعرف مين أنت.
            </p>
          </div>
        )}

        {/* Strict Name-Only Search Bar */}
        {!savedOnly && (
          <div className="space-y-3">
            <div className="relative">
              <label htmlFor="name-search-input" className="sr-only">
                دوّر اسمك
              </label>
              <Search
                className="w-5 h-5 text-[#6E4F55] dark:text-[#D6C9C4] absolute start-4 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                id="name-search-input"
                type="search"
                dir="auto"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="اكتب اسمك وشوف إذا لك رسالة..."
                className={`w-full min-h-[54px] ps-12 ${query || isSearching ? 'pe-14' : 'pe-4 sm:pe-14'} rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] text-[#36171D] dark:text-[#F8F6EF] placeholder:text-[#8E7076] text-base shadow-sm focus:border-[#C42348] focus:outline-none transition-colors`}
              />
              {isSearching ? (
                <div className="absolute end-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5" title="جاري البحث... لحظة بس">
                  <BrandLoader size="xs" inline />
                </div>
              ) : query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setDebouncedQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="امسح البحث"
                  className="absolute end-2 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#6E4F55] hover:bg-[#EDE8D0]/60 dark:hover:bg-[#2A151A] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : (
                <kbd className="hidden sm:inline-flex items-center justify-center px-2 py-0.5 text-xs font-mono text-[#6E4F55] dark:text-[#D6C9C4] border border-[#E4DBC3] dark:border-[#3A262B] rounded-md absolute end-4 top-1/2 -translate-y-1/2 pointer-events-none">
                  /
                </kbd>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-[#6E4F55] dark:text-[#D6C9C4]">
              <span className="inline-flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[#C42348]" />
                {isSearching ? 'جاري البحث... لحظة بس' : 'البحث بالاسم فقط — ما يبحث داخل كلام الرسايل.'}
              </span>
            </div>

            {/* Dignified Quranic Reminder Card paired tightly with Search */}
            {showQuranCard && (
              <div className="max-w-xl mx-auto pt-1">
                <QuranVerseCard text={quranText} compact />
              </div>
            )}

            {/* Subtle Live Online Visitors & Total Messages Counter */}
            {showLiveStats && (
              <div className="pt-1 flex justify-center">
                <LiveStatsStrip
                  onlineCount={onlineCount}
                  totalMessages={stats?.totalMessages ?? 0}
                />
              </div>
            )}

            {recentSearches.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 text-xs">
                <span className="inline-flex items-center gap-1 text-[#6E4F55] dark:text-[#D6C9C4]">
                  <History className="w-3.5 h-3.5" />
                  <span>آخر الأسماء اللي بحثت عنها:</span>
                </span>
                {recentSearches.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setQuery(term)}
                    className="px-2.5 py-1 rounded-lg border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] hover:border-[#C42348] text-[#36171D] dark:text-[#F8F6EF] cursor-pointer transition-colors"
                  >
                    {term}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    clearRecentSearches();
                    setRecentSearches([]);
                  }}
                  aria-label="مسح الكل"
                  title="مسح الكل"
                  className="inline-flex items-center gap-1 px-2 py-1 text-[#6E4F55] hover:text-[#C42348] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>مسح الكل</span>
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Toolbar: Sort, Mood Filter Tabs & Trending Names */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 pb-4 border-b border-[#E4DBC3] dark:border-[#3A262B]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EDE8D0]/65 dark:bg-[#22191B] border border-[#E4DBC3] dark:border-[#3A262B] self-start">
              <button
                type="button"
                onClick={() => setSort('latest')}
                className={`min-h-[38px] px-4 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  sort === 'latest'
                    ? 'bg-white dark:bg-[#2A151A] text-[#791C2E] dark:text-[#F8F6EF] shadow-sm'
                    : 'text-[#6E4F55] dark:text-[#D6C9C4]'
                }`}
              >
                الأحدث
              </button>
              <button
                type="button"
                onClick={() => setSort('popular')}
                className={`min-h-[38px] px-4 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  sort === 'popular'
                    ? 'bg-white dark:bg-[#2A151A] text-[#791C2E] dark:text-[#F8F6EF] shadow-sm'
                    : 'text-[#6E4F55] dark:text-[#D6C9C4]'
                }`}
              >
                الأكثر تفاعلاً
              </button>
            </div>

            {showTrendingNames && trendingNames.length > 0 && !debouncedQuery && !savedOnly && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-[#6E4F55] dark:text-[#D6C9C4] font-medium">
                  أسماء عليها كلام اليوم:
                </span>
                {trendingNames.map((t) => (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => onOpenBoard(t.name)}
                    className="px-2.5 py-1 rounded-lg bg-[#EDE8D0] dark:bg-[#2A151A] text-[#791C2E] dark:text-[#EDE8D0] font-bold hover:border-[#C42348] border border-transparent cursor-pointer transition-colors"
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Mood Filter Tabs */}
          {!savedOnly && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              <button
                type="button"
                onClick={() => setMoodFilter('all')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap border cursor-pointer transition-colors ${
                  moodFilter === 'all'
                    ? 'bg-[#791C2E] text-white border-[#791C2E]'
                    : 'bg-white dark:bg-[#22191B] border-[#E4DBC3] dark:border-[#3A262B] text-[#6E4F55] dark:text-[#D6C9C4]'
                }`}
              >
                الكل
              </button>
              {MOOD_TAGS.map((tag) => (
                <button
                  key={tag.value}
                  type="button"
                  onClick={() => setMoodFilter(tag.value)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap border cursor-pointer transition-colors ${
                    moodFilter === tag.value
                      ? 'bg-[#791C2E] text-white border-[#791C2E]'
                      : 'bg-white dark:bg-[#22191B] border-[#E4DBC3] dark:border-[#3A262B] text-[#6E4F55] dark:text-[#D6C9C4] hover:border-[#C42348]'
                  }`}
                >
                  {tag.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Feed States */}
        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-[#2A151A] p-6 text-center text-sm text-red-800 dark:text-red-200"
          >
            {error}
          </div>
        )}

        {loading ? (
          <BrandLoader size="lg" label="لحظة.. نحمّل لك الرسايل" />
        ) : messages.length === 0 ? (
          <div className="rounded-3xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-8 sm:p-12 text-center space-y-4 max-w-xl mx-auto shadow-sm">
            <h2 className="text-xl font-bold text-[#791C2E] dark:text-[#F8F6EF]">
              {savedOnly
                ? 'ما حفظت أي رسايل للحين'
                : debouncedQuery
                  ? 'ما لقينا لك رسايل للحين'
                  : 'ما فيه رسايل هنا للحين'}
            </h2>
            <p className="text-sm text-[#6E4F55] dark:text-[#D6C9C4] leading-relaxed">
              {savedOnly
                ? 'اضغط على علامة الحفظ بأي رسالة وتلقاها هنا بأي وقت ترجع فيه.'
                : debouncedQuery
                  ? 'شكلك هادي أو محد تجرأ يكتب لك! شارك رابط صفحتك مع أصحابك وخلهّم يرسلون لك على راحتهم.'
                  : 'كن أول واحد يكتب كلمة حلوة ومجهولة في حِزْمَة.'}
            </p>

            {/* Smart Fuzzy Suggestions */}
            {suggestions.length > 0 && (
              <div className="pt-1 space-y-2">
                <p className="text-xs font-bold text-[#6E4F55] dark:text-[#D6C9C4]">يمكن تقصد أحد هالأسماء؟</p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setQuery(s)}
                      className="px-3 py-1.5 rounded-xl bg-[#EDE8D0] dark:bg-[#2A151A] text-[#791C2E] dark:text-[#EDE8D0] text-xs font-bold cursor-pointer hover:opacity-85"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => onOpenCompose(debouncedQuery || undefined)}
                className="min-h-[44px] px-5 rounded-xl bg-[#C42348] hover:bg-[#A61C3B] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <PenLine className="w-4 h-4" />
                <span>{debouncedQuery ? 'اكتب رسالة لغيرك' : 'أرسل رسالة'}</span>
              </button>

              {debouncedQuery && (
                <>
                  <button
                    type="button"
                    onClick={() => handleCopyBoardLink(debouncedQuery)}
                    className="min-h-[44px] px-4 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-[#EDE8D0]/60 dark:bg-[#2A151A] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedBoard ? <Check className="w-4 h-4 text-[#C42348]" /> : <Copy className="w-4 h-4" />}
                    <span>انسخ رابط صفحتي</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setDebouncedQuery('');
                    }}
                    className="min-h-[44px] px-4 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] text-xs sm:text-sm font-semibold cursor-pointer"
                  >
                    عرض الكل
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Dedicated Pinned Messages Section (deduplicated from main feed below) */}
            {!savedOnly && !debouncedQuery && moodFilter === 'all' && pinnedMessages.length > 0 && (
              <div className="space-y-3 pb-4 border-b border-[#E4DBC3]/80 dark:border-[#3A262B]/80">
                <div className="flex items-center gap-2 text-sm font-bold text-[#791C2E] dark:text-[#F4B8C4]">
                  <Pin className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>رسايل مثبتة</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                  {pinnedMessages.map((msg) => (
                    <MessageCard
                      key={`pin-${msg.id}`}
                      message={msg}
                      liked={Boolean(likedMap[msg.id])}
                      saved={Boolean(savedMap[msg.id])}
                      reactionsEnabled={reactionsEnabled}
                      activeReactions={reactionsMap[msg.id]}
                      onToggleLike={handleToggleLike}
                      onToggleSave={handleToggleSave}
                      onToggleReaction={handleToggleReaction}
                      onOpenMessage={onOpenMessage}
                      onOpenBoard={onOpenBoard}
                      onShare={onShare}
                      onReport={onReport}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {(() => {
                const pinnedIdSet =
                  !savedOnly && !debouncedQuery && moodFilter === 'all'
                    ? new Set(pinnedMessages.map((p) => p.id))
                    : new Set<string>();
                return messages
                  .filter((msg) => !pinnedIdSet.has(msg.id))
                  .map((msg) => (
                    <MessageCard
                      key={msg.id}
                      message={msg}
                      liked={Boolean(likedMap[msg.id])}
                      saved={Boolean(savedMap[msg.id])}
                      reactionsEnabled={reactionsEnabled}
                      activeReactions={reactionsMap[msg.id]}
                      onToggleLike={handleToggleLike}
                      onToggleSave={handleToggleSave}
                      onToggleReaction={handleToggleReaction}
                      onOpenMessage={onOpenMessage}
                      onOpenBoard={onOpenBoard}
                      onShare={onShare}
                      onReport={onReport}
                    />
                  ));
              })()}
            </div>

            {hasMore ? (
              <div className="pt-6 text-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => fetchMessages(messages.length, true)}
                  className="min-h-[44px] px-7 rounded-xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] hover:border-[#C42348] text-sm font-bold cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2"
                >
                  {loadingMore ? (
                    <BrandLoader inline size="xs" label="نجيب لك باقي الرسايل..." />
                  ) : (
                    'عرض رسايل أكثر'
                  )}
                </button>
              </div>
            ) : messages.length >= 6 ? (
              <p className="pt-6 text-center text-xs font-medium text-[#6E4F55] dark:text-[#D6C9C4]">
                وصلت لآخر شي.. ما قصّرت!
              </p>
            ) : null}
          </>
        )}
      </section>
    </main>
  );
}
