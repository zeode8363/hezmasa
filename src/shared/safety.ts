import {
  MANAGE_CODE_ALPHABET,
  RESERVED_SLUGS,
  SAFE_SHORTCODE_ALPHABET,
  collapseObfuscatedText,
  convertEasternDigits,
  normalizeForModeration,
  type ModerationCategory,
} from './arabic.ts';

const CONTROL_STRIP_REGEX =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

export function sanitizeTextInput(input: string, maxConsecutiveNewlines = 2): string {
  let cleaned = input.replace(CONTROL_STRIP_REGEX, '');
  cleaned = cleaned.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const newlineCap = '\n'.repeat(maxConsecutiveNewlines);
  cleaned = cleaned.replace(new RegExp(`\\n{${maxConsecutiveNewlines + 1},}`, 'g'), newlineCap);
  cleaned = cleaned.replace(/[ \t]{2,}/g, ' ');
  return cleaned.trim();
}

export function detectPiiDoxxing(
  text: string,
  options?: { blockSocialHandles?: boolean },
): { flagged: boolean; reasons: string[] } {
  const normalizedDigits = convertEasternDigits(text);
  const compactDigits = normalizedDigits.replace(/[\s\-().]/g, '');
  const reasons: string[] = [];

  if (/(?:\+?966|00966|0)5\d{8}\b/.test(compactDigits) || /\+\d{8,15}\b/.test(compactDigits)) {
    reasons.push('رقم جوال');
  }
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(normalizedDigits)) {
    reasons.push('إيميل');
  }
  if (/\bSA\d{2}[A-Z0-9]{18,22}\b/i.test(compactDigits)) {
    reasons.push('رقم آيبان');
  }
  if (/\b[12]\d{9}\b/.test(compactDigits)) {
    reasons.push('رقم هوية أو إقامة');
  }
  if (/(?:https?:\/\/|www\.|javascript:|data:|bit\.ly\/|t\.me\/|wa\.me\/)/i.test(normalizedDigits)) {
    reasons.push('روابط خارجية');
  }
  if (
    options?.blockSocialHandles &&
    /(?:^|\s)@[a-zA-Z0-9_]{3,30}\b/.test(normalizedDigits)
  ) {
    reasons.push('يوزر حساب');
  }

  return { flagged: reasons.length > 0, reasons };
}

export type ModerationSeverity = 'block' | 'review' | 'warn';

export interface BlockedWordRule {
  term: string;
  normalizedTerm: string;
  matchType: string;
  category?: ModerationCategory | string;
  severity?: ModerationSeverity | string;
  active?: boolean;
}

/**
 * ReDoS-safe regex checker: rejects nested quantifiers, backreferences, and overly long patterns.
 */
export function isSafeRegex(pattern: string): boolean {
  if (!pattern || pattern.length > 100) return false;
  // Reject backreferences (\1, \2...) and lookbehinds that can amplify backtracking
  if (/\\[1-9]/.test(pattern)) return false;
  // Reject nested quantifiers such as (a+)+, (a*)*, (a+)*, (.+)+, (.*){2,}
  if (/\([^)]*[+*][^)]*\)[+*{]/.test(pattern)) return false;
  // Reject repeated alternation groups such as (a|aa)+
  if (/\([^)]*\|[^)]*\)[+*{]/.test(pattern)) return false;
  // Reject repeated adjacent wildcards like .*.* or .+.+
  if (/(\.\*){2,}|(\.\+){2,}/.test(pattern)) return false;
  try {
    new RegExp(pattern, 'iu');
    return true;
  } catch {
    return false;
  }
}

/**
 * Categorized starter moderation rules covering severe Arabic defamation (قذف),
 * profanity, explicit content, and blackmail/threats.
 */
export const DEFAULT_MODERATION_RULES: BlockedWordRule[] = [
  // Threats & blackmail
  { term: 'بقتلك', normalizedTerm: 'بقتلك', matchType: 'contains', category: 'threats_blackmail', severity: 'block', active: true },
  { term: 'اقتلك', normalizedTerm: 'اقتلك', matchType: 'contains', category: 'threats_blackmail', severity: 'block', active: true },
  { term: 'بفضحك', normalizedTerm: 'بفضحك', matchType: 'contains', category: 'threats_blackmail', severity: 'block', active: true },
  { term: 'ابتزاز', normalizedTerm: 'ابتزاز', matchType: 'exact', category: 'threats_blackmail', severity: 'review', active: true },
  { term: 'بنشر صورك', normalizedTerm: 'بنشر صورك', matchType: 'contains', category: 'threats_blackmail', severity: 'block', active: true },
  { term: 'بذبحك', normalizedTerm: 'بذبحك', matchType: 'contains', category: 'threats_blackmail', severity: 'block', active: true },
  { term: 'kill you', normalizedTerm: 'kill you', matchType: 'contains', category: 'threats_blackmail', severity: 'block', active: true },
  // Defamation & severe insults
  { term: 'شرموط', normalizedTerm: 'شرموط', matchType: 'contains', category: 'defamation', severity: 'block', active: true },
  { term: 'قحبه', normalizedTerm: 'قحبه', matchType: 'contains', category: 'defamation', severity: 'block', active: true },
  { term: 'زاني', normalizedTerm: 'زاني', matchType: 'exact', category: 'defamation', severity: 'block', active: true },
  { term: 'زانيه', normalizedTerm: 'زانيه', matchType: 'exact', category: 'defamation', severity: 'block', active: true },
  { term: 'ديوث', normalizedTerm: 'ديوث', matchType: 'contains', category: 'defamation', severity: 'block', active: true },
  { term: 'ابن حرام', normalizedTerm: 'ابن حرام', matchType: 'contains', category: 'defamation', severity: 'block', active: true },
  { term: 'يا كلب', normalizedTerm: 'يا كلب', matchType: 'contains', category: 'profanity_severe', severity: 'block', active: true },
  { term: 'يلعنك', normalizedTerm: 'يلعنك', matchType: 'contains', category: 'profanity_severe', severity: 'block', active: true },
  { term: 'لعنه الله', normalizedTerm: 'لعنه الله', matchType: 'contains', category: 'profanity_severe', severity: 'block', active: true },
  { term: 'حيوان', normalizedTerm: 'حيوان', matchType: 'exact', category: 'borderline_review', severity: 'review', active: true },
  { term: 'غبي', normalizedTerm: 'غبي', matchType: 'exact', category: 'borderline_review', severity: 'review', active: true },
  { term: 'حمار', normalizedTerm: 'حمار', matchType: 'exact', category: 'profanity_severe', severity: 'block', active: true },
  // Sexual explicit / Arabizi
  { term: 'كس ام', normalizedTerm: 'كس ام', matchType: 'contains', category: 'sexual_explicit', severity: 'block', active: true },
  { term: 'نيك', normalizedTerm: 'نيك', matchType: 'exact', category: 'sexual_explicit', severity: 'block', active: true },
  { term: 'طيز', normalizedTerm: 'طيز', matchType: 'contains', category: 'sexual_explicit', severity: 'block', active: true },
  { term: 'زب', normalizedTerm: 'زب', matchType: 'exact', category: 'sexual_explicit', severity: 'block', active: true },
  { term: 'kos omk', normalizedTerm: 'kos omk', matchType: 'contains', category: 'sexual_explicit', severity: 'block', active: true },
  { term: 'sharmoota', normalizedTerm: 'sharmoota', matchType: 'contains', category: 'defamation', severity: 'block', active: true },
  { term: 'fuck you', normalizedTerm: 'fuck you', matchType: 'contains', category: 'profanity_severe', severity: 'block', active: true },
  { term: 'bitch', normalizedTerm: 'bitch', matchType: 'exact', category: 'profanity_severe', severity: 'block', active: true },
  // Borderline defamation review terms
  { term: 'نصاب', normalizedTerm: 'نصاب', matchType: 'exact', category: 'borderline_review', severity: 'review', active: true },
  { term: 'حرامي', normalizedTerm: 'حرامي', matchType: 'exact', category: 'borderline_review', severity: 'review', active: true },
  { term: 'كذاب', normalizedTerm: 'كذاب', matchType: 'exact', category: 'borderline_review', severity: 'review', active: true },
  { term: 'مخادع', normalizedTerm: 'مخادع', matchType: 'exact', category: 'borderline_review', severity: 'review', active: true },
];

export interface SafetyEvaluationResult {
  action: 'allow' | 'review' | 'block';
  category?: string;
  severity?: ModerationSeverity;
  matchedTerm?: string;
  publicMessage?: string;
}

const GENERIC_BLOCK_MESSAGE =
  'هالرسالة فيها كلام مخالف لإرشادات حِزْمَة، ما نقدر ننشرها للأسف.';
const GENERIC_REVIEW_MESSAGE =
  'وصلت رسالتك وبتمر على المراجعة اليدوية قبل ما تنشر، عشان يظل الجو رايق ومحترم للجميع.';

export function evaluateContentSafety(
  text: string,
  customRules: BlockedWordRule[],
  options?: { includeDefaults?: boolean; blockSocialHandles?: boolean },
): SafetyEvaluationResult {
  const pii = detectPiiDoxxing(text, { blockSocialHandles: options?.blockSocialHandles });
  if (pii.flagged) {
    return {
      action: 'block',
      category: 'pii_doxxing',
      severity: 'block',
      matchedTerm: pii.reasons[0],
      publicMessage: `عشان خصوصية الجميع، شيل (${pii.reasons.join('، ')}) قبل ما ترسل الرسالة.`,
    };
  }

  const normalizedText = normalizeForModeration(text);
  const collapsedText = collapseObfuscatedText(text);
  const normalizedNoSpaces = normalizedText.replace(/\s+/g, '');
  const collapsedNoSpaces = collapsedText.replace(/\s+/g, '');

  const normTokens = new Set(normalizedText.split(/\s+/).filter(Boolean));
  const collapsedTokens = new Set(collapsedText.split(/\s+/).filter(Boolean));

  const rules = options?.includeDefaults === false
    ? customRules
    : [...DEFAULT_MODERATION_RULES, ...customRules];

  let reviewMatch: SafetyEvaluationResult | null = null;

  for (const rule of rules) {
    if (rule.active === false) continue;
    const targetRaw = rule.normalizedTerm || normalizeForModeration(rule.term);
    const target = normalizeForModeration(targetRaw);
    const targetCollapsed = collapseObfuscatedText(targetRaw);
    if (!target) continue;

    let matched = false;
    if (rule.matchType === 'exact') {
      matched =
        normTokens.has(target) ||
        (targetCollapsed.length >= 2 && collapsedTokens.has(targetCollapsed));
    } else if (rule.matchType === 'regex') {
      if (isSafeRegex(rule.term)) {
        try {
          const re = new RegExp(rule.term, 'iu');
          matched = re.test(text) || re.test(normalizedText) || re.test(collapsedText);
        } catch {
          matched = false;
        }
      }
    } else {
      const targetCompact = target.replace(/\s+/g, '');
      matched =
        normalizedText.includes(target) ||
        (targetCompact.length >= 4 && normalizedNoSpaces.includes(targetCompact)) ||
        (targetCollapsed.length >= 3 && collapsedText.includes(targetCollapsed)) ||
        (targetCompact.length >= 4 && collapsedNoSpaces.includes(targetCollapsed.replace(/\s+/g, '')));
    }

    if (matched) {
      const sev = (rule.severity === 'review' || rule.severity === 'warn'
        ? rule.severity
        : 'block') as ModerationSeverity;

      if (sev === 'block') {
        return {
          action: 'block',
          category: rule.category || 'profanity_severe',
          severity: 'block',
          matchedTerm: rule.term,
          publicMessage: GENERIC_BLOCK_MESSAGE,
        };
      }
      if (!reviewMatch) {
        reviewMatch = {
          action: 'review',
          category: rule.category || 'borderline_review',
          severity: sev,
          matchedTerm: rule.term,
          publicMessage: GENERIC_REVIEW_MESSAGE,
        };
      }
    }
  }

  return reviewMatch ?? { action: 'allow' };
}

// Legacy helper kept for backward compatibility
export function checkBlockedWords(
  text: string,
  rules: BlockedWordRule[],
): { blocked: boolean; matchedTerm?: string } {
  const result = evaluateContentSafety(text, rules, { includeDefaults: false });
  return {
    blocked: result.action === 'block',
    matchedTerm: result.matchedTerm,
  };
}

export function generateShortCodeBrowser(length = 6): string {
  const alphabetLen = SAFE_SHORTCODE_ALPHABET.length;
  const maxValidByte = Math.floor(256 / alphabetLen) * alphabetLen;
  const cryptoObj = globalThis.crypto;

  for (let attempt = 0; attempt < 20; attempt++) {
    let result = '';
    while (result.length < length) {
      const buf = new Uint8Array(length * 2);
      cryptoObj.getRandomValues(buf);
      for (let i = 0; i < buf.length && result.length < length; i++) {
        const byte = buf[i];
        if (byte < maxValidByte) {
          result += SAFE_SHORTCODE_ALPHABET[byte % alphabetLen];
        }
      }
    }
    if (!RESERVED_SLUGS.has(result.toLowerCase())) {
      return result;
    }
  }
  throw new Error('Failed to generate valid short code');
}

export function generateManageCodeBrowser(): string {
  const alphabetLen = MANAGE_CODE_ALPHABET.length;
  const maxValidByte = Math.floor(256 / alphabetLen) * alphabetLen;
  const cryptoObj = globalThis.crypto;
  let chars = '';

  while (chars.length < 12) {
    const buf = new Uint8Array(24);
    cryptoObj.getRandomValues(buf);
    for (let i = 0; i < buf.length && chars.length < 12; i++) {
      const b = buf[i];
      if (b < maxValidByte) {
        chars += MANAGE_CODE_ALPHABET[b % alphabetLen];
      }
    }
  }
  return `HZM-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export async function sha256HexBrowser(input: string): Promise<string> {
  const enc = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
