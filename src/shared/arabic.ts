export const SAFE_SHORTCODE_ALPHABET =
  '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';

export const MANAGE_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export const RESERVED_SLUGS = new Set([
  'admin',
  'ops-hezma',
  'api',
  'send',
  'to',
  'about',
  'terms',
  'privacy',
  'guidelines',
  'search',
  'saved',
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
  'features',
  'updates',
  'changelog',
  '404',
  '500',
]);

export const MOOD_TAGS = [
  { value: 'gratitude', label: 'شكراً لك' },
  { value: 'apology', label: 'أعتذر منك' },
  { value: 'congrats', label: 'مبروك' },
  { value: 'confession', label: 'اعتراف خفيف' },
  { value: 'memory', label: 'ذكريات' },
  { value: 'vent', label: 'فضفضة' },
  { value: 'advice', label: 'نصيحة' },
] as const;

export type MoodTag = (typeof MOOD_TAGS)[number]['value'];

export const MOOD_TAG_VALUES = MOOD_TAGS.map((m) => m.value);

export function getMoodLabel(tag?: string | null): string {
  if (!tag) return '';
  return MOOD_TAGS.find((m) => m.value === tag)?.label ?? '';
}

export const REACTION_TYPES = [
  { key: 'love', emoji: '🤍', label: 'حب' },
  { key: 'rose', emoji: '🌹', label: 'وردة' },
  { key: 'sparkle', emoji: '✨', label: 'مؤثرة' },
  { key: 'dua', emoji: '🤲', label: 'دعوة' },
] as const;

export type ReactionKey = (typeof REACTION_TYPES)[number]['key'];

export const CARD_STYLES = ['default', 'classic', 'dark'] as const;
export type CardStyle = (typeof CARD_STYLES)[number];

export const REPORT_REASONS = [
  { value: 'about_me', label: 'هالرسالة تخصني وأبي أحذفها الحين', urgent: true },
  { value: 'abuse', label: 'إساءة أو تنمر أو قذف', urgent: false },
  { value: 'inappropriate', label: 'كلام غير لائق أو خادش', urgent: false },
  { value: 'pii', label: 'فيها معلومات شخصية (رقم/حساب/هوية)', urgent: true },
  { value: 'spam', label: 'إعلان أو سبام', urgent: false },
  { value: 'other', label: 'سبب ثاني', urgent: false },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]['value'];

export const MODERATION_CATEGORIES = [
  { value: 'defamation', label: 'قذف وتشهير' },
  { value: 'profanity_severe', label: 'شتائم وألفاظ نابية' },
  { value: 'sexual_explicit', label: 'إيحاءات ومحتوى خادش' },
  { value: 'threats_blackmail', label: 'تهديد وابتزاز' },
  { value: 'pii_doxxing', label: 'بيانات شخصية وتشهير' },
  { value: 'borderline_review', label: 'عبارات للمراجعة' },
] as const;

export type ModerationCategory = (typeof MODERATION_CATEGORIES)[number]['value'];

const ARABIC_DIACRITICS_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const ZERO_WIDTH_AND_CONTROL_REGEX =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

// Common Cyrillic/Latin lookalikes used to bypass moderation filters
const HOMOGLYPH_MAP: Record<string, string> = {
  '\u0430': 'a', // Cyrillic а
  '\u0435': 'e', // Cyrillic е
  '\u043E': 'o', // Cyrillic о
  '\u0440': 'p', // Cyrillic р
  '\u0441': 'c', // Cyrillic с
  '\u0443': 'y', // Cyrillic у
  '\u0445': 'x', // Cyrillic х
  '\u0456': 'i', // Cyrillic і
  '\u0410': 'a',
  '\u0415': 'e',
  '\u041E': 'o',
  '\u0420': 'p',
  '\u0421': 'c',
  '\u0425': 'x',
  'ك': 'ك',
  'ڪ': 'ك',
  'ک': 'ك',
  'ی': 'ي',
  'ے': 'ي',
  'پ': 'ب',
  'چ': 'ج',
  'ژ': 'ز',
  'گ': 'ق',
  'ڤ': 'ف',
};

export function convertEasternDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function replaceHomoglyphs(input: string): string {
  let out = '';
  for (const ch of input) {
    out += HOMOGLYPH_MAP[ch] ?? ch;
  }
  return out;
}

export function normalizeName(input: string): string {
  if (!input) return '';
  let out = convertEasternDigits(input);
  out = out.replace(ZERO_WIDTH_AND_CONTROL_REGEX, '');
  out = out.replace(ARABIC_DIACRITICS_REGEX, '');
  out = out.replace(/\u0640/g, ''); // tatweel
  out = replaceHomoglyphs(out);
  out = out
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
  out = out.toLowerCase().trim().replace(/\s+/g, ' ');
  return out;
}

/**
 * Multi-layer anti-evasion normalizer for Arabic, English, and Arabizi/Franco-Arabic.
 * Strips zero-width/bidi controls, diacritics, tatweel, homoglyphs, punctuation separators,
 * spaced-letter obfuscation (e.g. "كـ لـ ب" or "a.b.c"), and repeated elongation.
 */
export function normalizeForModeration(input: string): string {
  if (!input) return '';
  let out = normalizeName(input);

  // Convert Arabizi/Franco digits when mixed with Arabic OR Latin letters
  const hasArabic = /[\u0600-\u06FF]/.test(out);
  if (hasArabic) {
    out = out
      .replace(/2/g, 'ء')
      .replace(/3/g, 'ع')
      .replace(/5/g, 'خ')
      .replace(/6/g, 'ط')
      .replace(/7/g, 'ح')
      .replace(/8/g, 'ق')
      .replace(/9/g, 'ق');
  } else {
    out = out
      .replace(/0/g, 'o')
      .replace(/1/g, 'i')
      .replace(/3/g, 'e')
      .replace(/4/g, 'a')
      .replace(/5/g, 's')
      .replace(/7/g, 't')
      .replace(/@/g, 'a')
      .replace(/\$/g, 's');
  }

  // Strip punctuation/symbols inserted between letters (e.g. "ق.ذ.ف" or "ش-ت-م")
  out = out.replace(/[._\-*•·/\\|~`^"'،؛:,!?()[\]{}<>+=]+/g, ' ');
  // Collapse 2+ repeated spaces
  out = out.replace(/\s+/g, ' ').trim();
  // Collapse 3+ repeated characters to 1-2? Collapse 2+ repeated identical letters to 1 for matching robustness
  // Keeping single char collapse inside a compact variant is handled by caller if needed.
  out = out.replace(/(.)\1{2,}/g, '$1$1');
  return out;
}

/**
 * Produces a heavily compacted string with single-letter spacing and punctuation removed
 * to catch spaced-out obfuscations like "ك ل ب" or "ش ت م".
 */
export function collapseObfuscatedText(input: string): string {
  const norm = normalizeForModeration(input);
  // Join sequences of 1-letter tokens separated by spaces
  const tokens = norm.split(/\s+/).filter(Boolean);
  const merged: string[] = [];
  let singleRun = '';

  for (const t of tokens) {
    if (t.length === 1) {
      singleRun += t;
    } else {
      if (singleRun.length >= 2) merged.push(singleRun);
      else if (singleRun) merged.push(singleRun);
      singleRun = '';
      merged.push(t);
    }
  }
  if (singleRun) merged.push(singleRun);

  return merged
    .join(' ')
    .replace(/(.)\1{1,}/g, '$1');
}

export function isValidShortCode(code: string): boolean {
  if (!code || code.length < 5 || code.length > 10) return false;
  if (RESERVED_SLUGS.has(code.toLowerCase())) return false;
  for (const ch of code) {
    if (!SAFE_SHORTCODE_ALPHABET.includes(ch)) return false;
  }
  return true;
}

export function normalizeManageCodeInput(raw: string): string {
  if (!raw) return '';
  const cleaned = convertEasternDigits(raw)
    .replace(ZERO_WIDTH_AND_CONTROL_REGEX, '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .trim();
  const compact = cleaned.replace(/-/g, '');
  if (compact.length === 15 && compact.startsWith('HZM')) {
    return `HZM-${compact.slice(3, 7)}-${compact.slice(7, 11)}-${compact.slice(11, 15)}`;
  }
  return cleaned;
}

export function isValidManageCodeFormat(raw: string): boolean {
  const norm = normalizeManageCodeInput(raw);
  return /^HZM-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/.test(
    norm,
  );
}

export function formatRelativeArabic(dateInput: string | Date, now = new Date()): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return '';
  const diffSeconds = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));

  if (diffSeconds < 60) return 'الحين';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    if (diffMinutes === 1) return 'قبل دقيقة';
    if (diffMinutes === 2) return 'قبل دقيقتين';
    if (diffMinutes <= 10) return `قبل ${diffMinutes} دقايق`;
    return `قبل ${diffMinutes} دقيقة`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    if (diffHours === 1) return 'قبل ساعة';
    if (diffHours === 2) return 'قبل ساعتين';
    if (diffHours <= 10) return `قبل ${diffHours} ساعات`;
    return `قبل ${diffHours} ساعة`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays <= 10) {
    if (diffDays === 1) return 'أمس';
    if (diffDays === 2) return 'قبل يومين';
    return `قبل ${diffDays} أيام`;
  }
  const includeYear = date.getFullYear() !== now.getFullYear();
  return new Intl.DateTimeFormat('ar-SA', {
    ...(includeYear ? { year: 'numeric' } : {}),
    month: 'long',
    day: 'numeric',
  }).format(date);
}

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

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

/**
 * Returns smart fuzzy recipient name suggestions strictly based on recipient names.
 * Never inspects message body text.
 */
export function fuzzyNameSuggestions(
  query: string,
  candidateNames: string[],
  limit = 4,
): string[] {
  const normQuery = normalizeName(query);
  if (normQuery.length < 2) return [];

  const uniqueByNorm = new Map<string, string>();
  for (const name of candidateNames) {
    const clean = name.trim();
    const norm = normalizeName(clean);
    if (!norm || norm === normQuery) continue;
    if (!uniqueByNorm.has(norm)) {
      uniqueByNorm.set(norm, clean);
    }
  }

  const scored: Array<{ name: string; score: number }> = [];
  for (const [norm, display] of uniqueByNorm.entries()) {
    const firstWord = norm.split(/\s+/)[0] || norm;
    const distFull = levenshteinDistance(normQuery, norm);
    const distFirst = levenshteinDistance(normQuery, firstWord);
    const bestDist = Math.min(distFull, distFirst);
    const maxLen = Math.max(normQuery.length, Math.min(norm.length, firstWord.length));
    const threshold = maxLen <= 4 ? 1 : maxLen <= 7 ? 2 : 3;

    const startsClose = norm.startsWith(normQuery.slice(0, Math.min(2, normQuery.length)));
    if (bestDist <= threshold || norm.includes(normQuery) || (startsClose && bestDist <= threshold + 1)) {
      scored.push({ name: display, score: bestDist + (norm.includes(normQuery) ? -0.5 : 0) });
    }
  }

  return scored
    .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name, 'ar'))
    .slice(0, limit)
    .map((item) => item.name);
}
