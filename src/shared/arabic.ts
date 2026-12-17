export const SAFE_SHORTCODE_ALPHABET =
  '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';

export const RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'send',
  'about',
  'terms',
  'privacy',
  'guidelines',
  'search',
  'robots.txt',
  'sitemap.xml',
  'manifest.webmanifest',
  'favicon.ico',
  'health',
  'og',
  'static',
  'assets',
  'login',
  'logout',
  'auth',
  'settings',
  'dashboard',
  'report',
  'reports',
  '404',
  '500',
]);

const ARABIC_DIACRITICS_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const ZERO_WIDTH_AND_CONTROL_REGEX =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

export function convertEasternDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function normalizeName(input: string): string {
  if (!input) return '';
  let out = convertEasternDigits(input);
  out = out.replace(ZERO_WIDTH_AND_CONTROL_REGEX, '');
  out = out.replace(ARABIC_DIACRITICS_REGEX, '');
  out = out.replace(/\u0640/g, ''); // tatweel
  out = out
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
  out = out.toLowerCase().trim().replace(/\s+/g, ' ');
  return out;
}

export function normalizeForModeration(input: string): string {
  let out = normalizeName(input);
  out = out
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's');
  // Collapse 3+ repeated characters to 2 so elongated words still match
  out = out.replace(/(.)\1{2,}/g, '$1$1');
  return out;
}

export function isValidShortCode(code: string): boolean {
  if (!code || code.length < 5 || code.length > 10) return false;
  if (RESERVED_SLUGS.has(code.toLowerCase())) return false;
  for (const ch of code) {
    if (!SAFE_SHORTCODE_ALPHABET.includes(ch)) return false;
  }
  return true;
}

export function formatRelativeArabic(dateInput: string | Date, now = new Date()): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const diffSeconds = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));

  if (diffSeconds < 45) return 'الآن';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    if (diffMinutes === 1) return 'منذ دقيقة';
    if (diffMinutes === 2) return 'منذ دقيقتين';
    if (diffMinutes <= 10) return `منذ ${diffMinutes} دقائق`;
    return `منذ ${diffMinutes} دقيقة`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    if (diffHours === 1) return 'منذ ساعة';
    if (diffHours === 2) return 'منذ ساعتين';
    if (diffHours <= 10) return `منذ ${diffHours} ساعات`;
    return `منذ ${diffHours} ساعة`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) {
    if (diffDays === 1) return 'منذ يوم';
    if (diffDays === 2) return 'منذ يومين';
    if (diffDays <= 10) return `منذ ${diffDays} أيام`;
    return `منذ ${diffDays} يوماً`;
  }
  return new Intl.DateTimeFormat('ar-SA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export const CARD_STYLES = ['default', 'classic', 'dark'] as const;
export type CardStyle = (typeof CARD_STYLES)[number];

export const REPORT_REASONS = [
  { value: 'abuse', label: 'إساءة أو تنمر' },
  { value: 'inappropriate', label: 'محتوى غير لائق' },
  { value: 'pii', label: 'نشر بيانات شخصية' },
  { value: 'spam', label: 'إعلان أو سبام' },
  { value: 'other', label: 'أخرى' },
] as const;

export function buildNameSearchTokens(recipientName: string, maxTokens = 25): string[] {
  const normalized = normalizeName(recipientName);
  if (!normalized) return [];

  const seen = new Set<string>();
  const add = (val: string) => {
    const trimmed = val.trim();
    if (trimmed.length >= 2 && trimmed.length <= 60 && seen.size < maxTokens) {
      seen.add(trimmed);
    }
  };

  add(normalized);
  const words = normalized.split(/\s+/).filter(Boolean);
  for (const w of words) {
    add(w);
  }
  for (const w of words) {
    for (let len = 2; len <= Math.min(w.length, 10); len++) {
      add(w.slice(0, len));
    }
  }
  for (let len = 2; len <= Math.min(normalized.length, 14); len++) {
    add(normalized.slice(0, len));
  }

  if (seen.size === 0) {
    seen.add(normalized.slice(0, 60));
  }
  return Array.from(seen).slice(0, maxTokens);
}

