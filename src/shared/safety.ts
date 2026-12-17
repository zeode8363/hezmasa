import {
  RESERVED_SLUGS,
  SAFE_SHORTCODE_ALPHABET,
  convertEasternDigits,
  normalizeForModeration,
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

export function detectPiiDoxxing(text: string): { flagged: boolean; reasons: string[] } {
  const normalizedDigits = convertEasternDigits(text);
  const compactDigits = normalizedDigits.replace(/[\s\-().]/g, '');
  const reasons: string[] = [];

  if (/(?:\+?966|00966|0)5\d{8}\b/.test(compactDigits) || /\+\d{8,15}\b/.test(compactDigits)) {
    reasons.push('رقم هاتف');
  }
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(normalizedDigits)) {
    reasons.push('بريد إلكتروني');
  }
  if (/\bSA\d{2}[A-Z0-9]{18,22}\b/i.test(compactDigits)) {
    reasons.push('رقم آيبان بنكي');
  }
  if (/\b[12]\d{9}\b/.test(compactDigits)) {
    reasons.push('رقم هوية أو إقامة');
  }
  if (/(?:https?:\/\/|www\.|javascript:|data:)/i.test(normalizedDigits)) {
    reasons.push('روابط خارجية');
  }

  return { flagged: reasons.length > 0, reasons };
}

export interface BlockedWordRule {
  term: string;
  normalizedTerm: string;
  matchType: string;
}

export function checkBlockedWords(
  text: string,
  rules: BlockedWordRule[],
): { blocked: boolean; matchedTerm?: string } {
  const normalizedText = normalizeForModeration(text);
  const tokens = normalizedText.split(/\s+/).filter(Boolean);

  for (const rule of rules) {
    const target = rule.normalizedTerm || normalizeForModeration(rule.term);
    if (!target) continue;

    if (rule.matchType === 'exact') {
      if (tokens.includes(target)) {
        return { blocked: true, matchedTerm: rule.term };
      }
    } else if (rule.matchType === 'regex') {
      try {
        const re = new RegExp(rule.term, 'iu');
        if (re.test(text) || re.test(normalizedText)) {
          return { blocked: true, matchedTerm: rule.term };
        }
      } catch {
        // Ignore invalid regex
      }
    } else {
      if (normalizedText.includes(target)) {
        return { blocked: true, matchedTerm: rule.term };
      }
    }
  }
  return { blocked: false };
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
