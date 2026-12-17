import { useCallback, useEffect, useRef, useState } from 'react';
import { History, PenLine, Search, Shield, Trash2, X } from 'lucide-react';
import type { PublicMessage } from '../types.ts';
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
  isMessageLikedLocally,
  setMessageLikedLocally,
} from '../utils/localPrefs.ts';
import { MessageCard } from './MessageCard.tsx';

interface HomeFeedViewProps {
  onOpenCompose: () => void;
  onOpenMessage: (shortCode: string) => void;
  onShare: (msg: PublicMessage) => void;
  onReport: (msg: PublicMessage) => void;
  showTrendingNames: boolean;
  searchFocusTrigger: number;
  refreshTrigger: number;
}

export function HomeFeedView({
  onOpenCompose,
  onOpenMessage,
  onShare,
  onReport,
  showTrendingNames,
  searchFocusTrigger,
  refreshTrigger,
}: HomeFeedViewProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sort, setSort] = useState<'latest' | 'popular'>('latest');
  const [messages, setMessages] = useState<PublicMessage[]>([]);
  const [trendingNames, setTrendingNames] = useState<Array<{ name: string; count: number }>>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => getRecentSearches());
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});

  // Keyboard shortcuts: `/` to focus search, `Esc` to clear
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

  // Debounced search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
      if (query.trim().length >= 2) {
        setRecentSearches(addRecentSearch(query.trim()));
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const fetchMessages = useCallback(
    async (offset = 0, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({
          sort,
          limit: '18',
          offset: String(offset),
        });
        if (debouncedQuery) {
          params.set('q', debouncedQuery);
        }
        const res = await fetch(`/api/messages?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) {
          setError(json.error || 'تعذر تحميل الرسائل');
          return;
        }
        const incoming: PublicMessage[] = json.messages ?? [];
        setMessages((prev) => (append ? [...prev, ...incoming] : incoming));
        setHasMore(Boolean(json.hasMore));
        if (!append && Array.isArray(json.trendingNames)) {
          setTrendingNames(json.trendingNames);
        }

        const nextLiked: Record<string, boolean> = {};
        for (const m of incoming) {
          nextLiked[m.id] = isMessageLikedLocally(m.id);
        }
        setLikedMap((prev) => (append ? { ...prev, ...nextLiked } : nextLiked));
      } catch {
        setError('حدث خطأ في الاتصال بالخادم');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [sort, debouncedQuery],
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
    setMessageLikedLocally(msg.id, nextLiked);

    try {
      const res = await fetch('/api/likes/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType: 'message', targetId: msg.id }),
      });
      if (res.ok) {
        const json = await res.json();
        setLikedMap((prev) => ({ ...prev, [msg.id]: json.liked }));
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, likesCount: json.likesCount } : m)),
        );
        setMessageLikedLocally(msg.id, json.liked);
      }
    } catch {
      setLikedMap((prev) => ({ ...prev, [msg.id]: prevLiked }));
    }
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-14 pb-12 space-y-10">
      {/* Hero & Strict Name-Only Search */}
      <section className="max-w-3xl mx-auto text-center space-y-6">
        <div className="space-y-3">
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#1A1416] dark:text-[#F5F1ED] leading-[1.25] [text-wrap:balance]">
            كلماتٌ صادقة بانتظار أصحابها
          </h1>
          <p className="text-base sm:text-lg text-[#6B5E62] dark:text-[#A9989E] max-w-2xl mx-auto leading-relaxed">
            اكتب رسالة مجهولة موجهة باسم من تحب، أو ابحث عن اسمك لتكتشف إن كان أحدهم قد ترك لك أثراً هنا.
          </p>
        </div>

        {/* Name-Only Search Bar */}
        <div className="space-y-3">
          <div className="relative">
            <label htmlFor="name-search-input" className="sr-only">
              ابحث عن اسمك
            </label>
            <Search
              className="w-5 h-5 text-[#6B5E62] dark:text-[#A9989E] absolute start-4 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              id="name-search-input"
              type="search"
              dir="auto"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن اسمك لترى إن كانت لك رسالة..."
              className={`w-full min-h-[54px] ps-12 ${query ? 'pe-12' : 'pe-4 sm:pe-14'} rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#181214] text-[#1A1416] dark:text-[#F5F1ED] placeholder:text-[#8E7F84] text-sm sm:text-base shadow-sm focus:bg-white dark:focus:bg-[#1E1619] focus:border-[#791C2E] dark:focus:border-[#B5334C] focus:outline-none transition-colors`}
            />
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setDebouncedQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label="مسح البحث"
                className="absolute end-3 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#6B5E62] hover:bg-[#EAE4E0]/50 dark:hover:bg-[#2D2125] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <kbd
                className="hidden sm:inline-flex items-center justify-center px-2 py-0.5 text-xs font-mono text-[#6B5E62] dark:text-[#A9989E] border border-[#EAE4E0] dark:border-[#2D2125] rounded-md absolute end-4 top-1/2 -translate-y-1/2 pointer-events-none"
              >
                /
              </kbd>
            )}
          </div>

          <div className="flex items-center justify-center gap-2 text-xs text-[#6B5E62] dark:text-[#A9989E]">
            <Shield className="w-3.5 h-3.5 text-[#791C2E] dark:text-[#E37589]" />
            <span>يطابق البحث أسماء المستلمين فقط ولا يبحث داخل محتوى الرسائل</span>
          </div>

          {/* Local Recent Searches */}
          {recentSearches.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-xs">
              <span className="inline-flex items-center gap-1 text-[#6B5E62] dark:text-[#A9989E]">
                <History className="w-3.5 h-3.5" />
                <span>بحثت مؤخراً:</span>
              </span>
              {recentSearches.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setQuery(term)}
                  className="px-2.5 py-1 rounded-lg border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] hover:border-[#791C2E] text-[#1A1416] dark:text-[#F5F1ED] cursor-pointer transition-colors"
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
                aria-label="مسح سجل البحث المحلي"
                className="p-1 text-[#6B5E62] hover:text-red-600 cursor-pointer"
                title="مسح السجل"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Filter Toolbar & Optional Trending Names */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#EAE4E0] dark:border-[#2D2125]">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#FAF9F6] dark:bg-[#181214] border border-[#EAE4E0] dark:border-[#2D2125] self-start">
            <button
              type="button"
              onClick={() => setSort('latest')}
              className={`min-h-[38px] px-4 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                sort === 'latest'
                  ? 'bg-white dark:bg-[#2C151B] text-[#791C2E] dark:text-[#F5F1ED] shadow-sm'
                  : 'text-[#6B5E62] dark:text-[#A9989E] hover:text-[#1A1416] dark:hover:text-white'
              }`}
            >
              الأحدث
            </button>
            <button
              type="button"
              onClick={() => setSort('popular')}
              className={`min-h-[38px] px-4 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                sort === 'popular'
                  ? 'bg-white dark:bg-[#2C151B] text-[#791C2E] dark:text-[#F5F1ED] shadow-sm'
                  : 'text-[#6B5E62] dark:text-[#A9989E] hover:text-[#1A1416] dark:hover:text-white'
              }`}
            >
              الأكثر تفاعلاً
            </button>
          </div>

          {showTrendingNames && trendingNames.length > 0 && !debouncedQuery && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[#6B5E62] dark:text-[#A9989E] font-medium">
                الأسماء الأكثر ذكراً اليوم:
              </span>
              {trendingNames.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => setQuery(t.name)}
                  className="px-2.5 py-1 rounded-lg bg-[#F5ECEE] dark:bg-[#2C151B] text-[#791C2E] dark:text-[#E37589] font-semibold hover:opacity-85 transition-opacity cursor-pointer"
                >
                  {t.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Feed States */}
        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-[#2C151B] p-6 text-center text-sm text-red-800 dark:text-red-200"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-56 rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#181214] animate-pulse"
              />
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div className="rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#181214] p-10 sm:p-14 text-center space-y-4 max-w-xl mx-auto">
            <h2 className="text-xl font-bold text-[#1A1416] dark:text-[#F5F1ED]">
              {debouncedQuery
                ? `لا توجد رسائل باسم «${debouncedQuery}» حتى الآن`
                : 'لا توجد رسائل منشورة بعد'}
            </h2>
            <p className="text-sm text-[#6B5E62] dark:text-[#A9989E]">
              {debouncedQuery
                ? 'جرّب البحث باسم آخر، أو بادر بكتابة أول رسالة جميلة لهذا الاسم.'
                : 'كن أول من يترك رسالة مجهولة دافئة في حزمة.'}
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenCompose}
                className="min-h-[44px] px-5 rounded-xl bg-[#791C2E] hover:bg-[#5E1523] dark:bg-[#B5334C] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <PenLine className="w-4 h-4" />
                <span>أرسل رسالة مجهولة</span>
              </button>
              {debouncedQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setDebouncedQuery('');
                  }}
                  className="min-h-[44px] px-5 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] text-sm font-semibold cursor-pointer"
                >
                  عرض جميع الرسائل
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {messages.map((msg) => (
                <MessageCard
                  key={msg.id}
                  message={msg}
                  liked={Boolean(likedMap[msg.id])}
                  onToggleLike={handleToggleLike}
                  onOpenMessage={onOpenMessage}
                  onShare={onShare}
                  onReport={onReport}
                />
              ))}
            </div>

            {hasMore && (
              <div className="pt-6 text-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => fetchMessages(messages.length, true)}
                  className="min-h-[44px] px-7 rounded-xl border border-[#EAE4E0] dark:border-[#2D2125] bg-white dark:bg-[#181214] hover:bg-[#FAF9F6] dark:hover:bg-[#241A1D] text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {loadingMore ? 'جارٍ التحميل...' : 'عرض المزيد من الرسائل'}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
