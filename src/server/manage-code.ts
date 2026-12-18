import crypto from 'node:crypto';
import {
  MANAGE_CODE_ALPHABET,
  isValidManageCodeFormat,
  normalizeManageCodeInput,
} from '../shared/arabic.ts';

function resolveManageCodeSecret(): string {
  const explicit = process.env.MANAGE_CODE_SECRET?.trim();
  if (explicit) return explicit;
  const fallback = process.env.HASH_SECRET?.trim();
  if (fallback) return fallback;
  return 'hezma-dev-manage-code-secret-change-in-production';
}

export function generateManageCode(): string {
  const alphabetLen = MANAGE_CODE_ALPHABET.length;
  const maxValidByte = Math.floor(256 / alphabetLen) * alphabetLen;
  let chars = '';

  while (chars.length < 12) {
    const bytes = crypto.randomBytes(24);
    for (let i = 0; i < bytes.length && chars.length < 12; i++) {
      const b = bytes[i];
      if (b < maxValidByte) {
        chars += MANAGE_CODE_ALPHABET[b % alphabetLen];
      }
    }
  }
  return `HZM-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export function normalizeManageCode(raw: string): string {
  return normalizeManageCodeInput(raw);
}

export function isManageCodeValid(raw: string): boolean {
  return isValidManageCodeFormat(raw);
}

export function hashManageCode(rawCode: string, secret = resolveManageCodeSecret()): string {
  const normalized = normalizeManageCode(rawCode);
  return crypto.createHmac('sha256', secret).update(normalized).digest('hex');
}

export function verifyManageCodeHash(
  rawCode: string,
  expectedHexHash: string,
  secret = resolveManageCodeSecret(),
): boolean {
  if (!isManageCodeValid(rawCode) || !/^[a-f0-9]{64}$/i.test(expectedHexHash)) {
    return false;
  }
  const actual = Buffer.from(hashManageCode(rawCode, secret), 'hex');
  const expected = Buffer.from(expectedHexHash.toLowerCase(), 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}
