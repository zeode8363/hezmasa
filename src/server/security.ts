import crypto from 'node:crypto';
import { z } from 'zod';
import {
  CARD_STYLES,
  RESERVED_SLUGS,
  SAFE_SHORTCODE_ALPHABET,
  convertEasternDigits,
  normalizeForModeration,
  normalizeName,
} from '../shared/arabic.ts';
import {
  sanitizeTextInput,
  detectPiiDoxxing,
  checkBlockedWords,
  type BlockedWordRule,
} from '../shared/safety.ts';

export { sanitizeTextInput, detectPiiDoxxing, checkBlockedWords, type BlockedWordRule };

let ephemeralSecret: string | null = null;

export function getHashSecret(): string {
  const configured = process.env['HASH_SECRET'];
  if (configured && configured.trim().length >= 16) {
    return configured.trim();
  }
  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralSecret;
}

export function getDailySalt(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function createDailyHmacHash(
  ip: string,
  userAgent: string,
  secret = getHashSecret(),
  date = new Date(),
): string {
  const daySalt = getDailySalt(date);
  return crypto
    .createHmac('sha256', secret)
    .update(`${ip}|${userAgent}|${daySalt}`)
    .digest('hex');
}

export function generateShortCode(
  length = 6,
  randomBytesFn: (size: number) => Buffer = crypto.randomBytes,
): string {
  const alphabetLen = SAFE_SHORTCODE_ALPHABET.length;
  const maxValidByte = Math.floor(256 / alphabetLen) * alphabetLen;

  for (let attempt = 0; attempt < 20; attempt++) {
    let result = '';
    while (result.length < length) {
      const buf = randomBytesFn(length * 2);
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

export class SlidingWindowRateLimiter {
  private readonly store = new Map<string, number[]>();

  public check(key: string, maxRequests: number, windowMs: number, now = Date.now()): {
    allowed: boolean;
    remaining: number;
    retryAfterSeconds: number;
  } {
    const cutoff = now - windowMs;
    const timestamps = (this.store.get(key) ?? []).filter((ts) => ts > cutoff);

    if (timestamps.length >= maxRequests) {
      const oldest = timestamps[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      this.store.set(key, timestamps);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    timestamps.push(now);
    this.store.set(key, timestamps);

    // Occasional cleanup to keep memory bounded
    if (this.store.size > 5000) {
      for (const [k, list] of this.store.entries()) {
        if (list.length === 0 || (list[list.length - 1] ?? 0) <= cutoff) {
          this.store.delete(k);
        }
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - timestamps.length),
      retryAfterSeconds: 0,
    };
  }
}

export async function verifyTurnstileToken(
  token: string | undefined,
  remoteIp?: string,
): Promise<boolean> {
  const secret = process.env['TURNSTILE_SECRET_KEY'];
  if (!secret || !secret.trim()) {
    // Turnstile not configured in preview/dev environment
    return true;
  }
  if (!token || !token.trim()) {
    return false;
  }
  try {
    const form = new URLSearchParams();
    form.set('secret', secret.trim());
    form.set('response', token.trim());
    if (remoteIp) form.set('remoteip', remoteIp);

    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
    });
    if (!response.ok) return false;
    const data = (await response.json()) as { success?: boolean };
    return Boolean(data.success);
  } catch {
    return false;
  }
}

// --- RFC 6238 TOTP Implementation (Zero external dependencies) ---
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function generateTotpCode(secret: string, counter: number): string {
  const key = base32Decode(secret);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(
  secret: string,
  code: string,
  windowSteps = 1,
  nowMs = Date.now(),
): boolean {
  const sanitizedCode = convertEasternDigits(code).replace(/\s+/g, '');
  if (!/^\d{6}$/.test(sanitizedCode)) return false;
  const currentCounter = Math.floor(nowMs / 1000 / 30);

  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const expected = generateTotpCode(secret, currentCounter + delta);
    if (
      expected.length === sanitizedCode.length &&
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sanitizedCode))
    ) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(email: string, secret: string): string {
  const label = encodeURIComponent(`Hezma Admin:${email}`);
  const issuer = encodeURIComponent('Hezma');
  return `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

export function encryptSecret(plaintext: string): string {
  const key = crypto.createHash('sha256').update(getHashSecret()).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload: string): string {
  const [ivHex, tagHex, dataHex] = payload.split(':');
  if (!ivHex || !tagHex || !dataHex) throw new Error('Invalid encrypted secret format');
  const key = crypto.createHash('sha256').update(getHashSecret()).digest();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

// --- Zod Validation Schemas ---
export const createMessageSchema = z.object({
  recipientName: z
    .string()
    .transform((v) => sanitizeTextInput(v, 0))
    .refine((v) => v.length >= 2 && v.length <= 50, {
      message: 'اسم المستلم يجب أن يكون بين حرفين و50 حرفاً',
    })
    .refine((v) => normalizeName(v).length >= 2, {
      message: 'يرجى إدخال اسم مستلم صالح',
    }),
  body: z
    .string()
    .transform((v) => sanitizeTextInput(v, 2))
    .refine((v) => v.length >= 5 && v.length <= 600, {
      message: 'نص الرسالة يجب أن يكون بين 5 و600 حرف',
    }),
  cardStyle: z.enum(CARD_STYLES).default('default'),
  turnstileToken: z.string().optional(),
  website: z.string().optional(), // Honeypot
  startedAt: z.number().optional(),
});

export const createReplySchema = z.object({
  body: z
    .string()
    .transform((v) => sanitizeTextInput(v, 2))
    .refine((v) => v.length >= 2 && v.length <= 400, {
      message: 'الرد يجب أن يكون بين حرفين و400 حرف',
    }),
  turnstileToken: z.string().optional(),
  website: z.string().optional(), // Honeypot
  startedAt: z.number().optional(),
});

export const createReportSchema = z.object({
  targetType: z.enum(['message', 'reply']),
  targetId: z.string().uuid(),
  reason: z.enum(['abuse', 'inappropriate', 'pii', 'spam', 'other']),
  note: z
    .string()
    .optional()
    .transform((v) => (v ? sanitizeTextInput(v, 1).slice(0, 240) : null)),
  turnstileToken: z.string().optional(),
});
