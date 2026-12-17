const LIKED_MESSAGES_KEY = 'hezma-liked-messages';
const LIKED_REPLIES_KEY = 'hezma-liked-replies';
const RECENT_SEARCHES_KEY = 'hezma-recent-searches';
const THEME_KEY = 'hezma-theme';

export type ThemeMode = 'light' | 'dark';

export function getSavedTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  const saved = window.localStorage.getItem(THEME_KEY);
  if (saved === 'dark' || saved === 'light') return saved;
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function applyTheme(mode: ThemeMode): void {
  if (typeof window === 'undefined') return;
  if (mode === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
  try {
    window.localStorage.setItem(THEME_KEY, mode);
  } catch {
    // Ignore storage quota errors
  }
}

function readStringSet(key: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function writeStringSet(key: string, set: Set<string>): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(Array.from(set).slice(-200)));
  } catch {
    // Ignore storage errors
  }
}

export function isMessageLikedLocally(id: string): boolean {
  return readStringSet(LIKED_MESSAGES_KEY).has(id);
}

export function setMessageLikedLocally(id: string, liked: boolean): void {
  const set = readStringSet(LIKED_MESSAGES_KEY);
  if (liked) set.add(id);
  else set.delete(id);
  writeStringSet(LIKED_MESSAGES_KEY, set);
}

export function isReplyLikedLocally(id: string): boolean {
  return readStringSet(LIKED_REPLIES_KEY).has(id);
}

export function setReplyLikedLocally(id: string, liked: boolean): void {
  const set = readStringSet(LIKED_REPLIES_KEY);
  if (liked) set.add(id);
  else set.delete(id);
  writeStringSet(LIKED_REPLIES_KEY, set);
}

export function getRecentSearches(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function addRecentSearch(query: string): string[] {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < 2) return getRecentSearches();
  const current = getRecentSearches().filter((q) => q !== trimmed);
  const next = [trimmed, ...current].slice(0, 6);
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

export function clearRecentSearches(): void {
  try {
    window.localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // Ignore
  }
}
