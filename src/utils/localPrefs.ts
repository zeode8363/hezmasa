import type { ReactionKey } from '../shared/arabic.ts';

const LIKED_MESSAGES_KEY = 'hezma-liked-messages';
const LIKED_REPLIES_KEY = 'hezma-liked-replies';
const SAVED_MESSAGES_KEY = 'hezma-saved-messages';
const RECENT_SEARCHES_KEY = 'hezma-recent-searches';
const THEME_KEY = 'hezma-theme';
const TERMS_KEY = 'hezma-terms-accepted';
const FONT_SCALE_KEY = 'hezma-font-scale';
const REACTIONS_KEY = 'hezma-user-reactions';
const STRIKES_KEY = 'hezma-moderation-strikes';
const ACTOR_ID_KEY = 'hezma-actor-id';
const REPORTED_TARGETS_KEY = 'hezma-reported-targets';

export type ThemeMode = 'light' | 'dark';
export type FontScale = 'sm' | 'md' | 'lg';

export function triggerHaptic(ms = 10): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore unsupported browsers
  }
}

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

export function isTermsAccepted(currentVersion: number): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(TERMS_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { version?: number; acceptedAt?: string };
    return typeof parsed.version === 'number' && parsed.version >= currentVersion;
  } catch {
    return false;
  }
}

export function markTermsAccepted(version: number): void {
  try {
    window.localStorage.setItem(
      TERMS_KEY,
      JSON.stringify({ version, acceptedAt: new Date().toISOString() }),
    );
  } catch {
    // Ignore storage errors
  }
}

export function getReadingFontScale(): FontScale {
  try {
    const raw = window.localStorage.getItem(FONT_SCALE_KEY);
    if (raw === 'sm' || raw === 'md' || raw === 'lg') return raw;
  } catch {
    // Ignore
  }
  return 'md';
}

export function setReadingFontScale(scale: FontScale): void {
  try {
    window.localStorage.setItem(FONT_SCALE_KEY, scale);
  } catch {
    // Ignore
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
    window.localStorage.setItem(key, JSON.stringify(Array.from(set).slice(-250)));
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

export function isMessageSavedLocally(id: string): boolean {
  return readStringSet(SAVED_MESSAGES_KEY).has(id);
}

export function getSavedMessageIds(): string[] {
  return Array.from(readStringSet(SAVED_MESSAGES_KEY)).reverse();
}

export function toggleMessageSavedLocally(id: string): boolean {
  const set = readStringSet(SAVED_MESSAGES_KEY);
  let nextSaved = false;
  if (set.has(id)) {
    set.delete(id);
    nextSaved = false;
  } else {
    set.add(id);
    nextSaved = true;
  }
  writeStringSet(SAVED_MESSAGES_KEY, set);
  return nextSaved;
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

export function hasUserReactedLocally(messageId: string, key: ReactionKey): boolean {
  return readStringSet(REACTIONS_KEY).has(`${messageId}:${key}`);
}

export function setUserReactedLocally(messageId: string, key: ReactionKey, active: boolean): void {
  const set = readStringSet(REACTIONS_KEY);
  const token = `${messageId}:${key}`;
  if (active) set.add(token);
  else set.delete(token);
  writeStringSet(REACTIONS_KEY, set);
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

export function recordModerationStrike(): { count: number; cooldownUntil: number } {
  const now = Date.now();
  const hourAgo = now - 60 * 60_000;
  try {
    const raw = window.localStorage.getItem(STRIKES_KEY);
    const parsed = raw ? (JSON.parse(raw) as { times?: number[]; cooldownUntil?: number }) : {};
    const times = (Array.isArray(parsed.times) ? parsed.times : []).filter((t) => t > hourAgo);
    times.push(now);
    const cooldownUntil = times.length >= 3 ? now + 30 * 60_000 : parsed.cooldownUntil ?? 0;
    window.localStorage.setItem(STRIKES_KEY, JSON.stringify({ times, cooldownUntil }));
    return { count: times.length, cooldownUntil };
  } catch {
    return { count: 1, cooldownUntil: 0 };
  }
}

export function getModerationCooldownRemaining(): number {
  try {
    const raw = window.localStorage.getItem(STRIKES_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { cooldownUntil?: number };
    if (typeof parsed.cooldownUntil === 'number' && parsed.cooldownUntil > Date.now()) {
      return Math.ceil((parsed.cooldownUntil - Date.now()) / 1000);
    }
  } catch {
    // Ignore
  }
  return 0;
}

export function getOrCreateClientActorId(): string {
  try {
    const existing = window.localStorage.getItem(ACTOR_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{12,64}$/.test(existing)) {
      return existing;
    }
  } catch {
    // Ignore
  }
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(20);
  globalThis.crypto.getRandomValues(bytes);
  let generated = 'hz_';
  for (const b of bytes) {
    generated += alphabet[b % alphabet.length];
  }
  try {
    window.localStorage.setItem(ACTOR_ID_KEY, generated);
  } catch {
    // Ignore
  }
  return generated;
}

export function isTargetReportedLocally(targetType: string, targetId: string): boolean {
  return readStringSet(REPORTED_TARGETS_KEY).has(`${targetType}_${targetId}`);
}

export function markTargetReportedLocally(targetType: string, targetId: string): void {
  const set = readStringSet(REPORTED_TARGETS_KEY);
  set.add(`${targetType}_${targetId}`);
  writeStringSet(REPORTED_TARGETS_KEY, set);
}

const DISMISSED_ANNOUNCEMENTS_KEY = 'hezma-dismissed-announcements';

function announcementDismissToken(id: string, updatedAt: string): string {
  return `${id}::${updatedAt}`;
}

export function isAnnouncementDismissed(id: string, updatedAt: string): boolean {
  return readStringSet(DISMISSED_ANNOUNCEMENTS_KEY).has(announcementDismissToken(id, updatedAt));
}

export function dismissAnnouncement(id: string, updatedAt: string): void {
  const set = readStringSet(DISMISSED_ANNOUNCEMENTS_KEY);
  set.add(announcementDismissToken(id, updatedAt));
  writeStringSet(DISMISSED_ANNOUNCEMENTS_KEY, set);
}
