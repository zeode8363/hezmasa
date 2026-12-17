import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SlidingWindowRateLimiter,
  checkBlockedWords,
  createDailyHmacHash,
  detectPiiDoxxing,
  generateShortCode,
  generateTotpCode,
  generateTotpSecret,
  sanitizeTextInput,
  verifyTotpCode,
} from './security';
import { isValidShortCode } from '../shared/arabic';

test('createDailyHmacHash rotates daily and stays deterministic within same UTC day', () => {
  const day1 = new Date('2026-12-17T08:00:00Z');
  const day1Later = new Date('2026-12-17T22:00:00Z');
  const day2 = new Date('2026-12-18T08:00:00Z');

  const h1 = createDailyHmacHash('192.0.2.1', 'Mozilla/5.0', 'test-secret-key-1234', day1);
  const h1b = createDailyHmacHash('192.0.2.1', 'Mozilla/5.0', 'test-secret-key-1234', day1Later);
  const h2 = createDailyHmacHash('192.0.2.1', 'Mozilla/5.0', 'test-secret-key-1234', day2);

  assert.equal(h1, h1b);
  assert.notEqual(h1, h2);
  assert.equal(h1.length, 64);
});

test('generateShortCode produces valid unambiguous 6-character codes', () => {
  for (let i = 0; i < 30; i++) {
    const code = generateShortCode(6);
    assert.equal(code.length, 6);
    assert.equal(isValidShortCode(code), true);
  }
});

test('detectPiiDoxxing detects Saudi phones, emails, IBANs, IDs, and links', () => {
  assert.equal(detectPiiDoxxing('تواصل معي على 0551234567').flagged, true);
  assert.equal(detectPiiDoxxing('رقمي ٠٥٥١٢٣٤٥٦٧').flagged, true);
  assert.equal(detectPiiDoxxing('راسلني test@hezma.sa').flagged, true);
  assert.equal(detectPiiDoxxing('SA0380000000608010167519').flagged, true);
  assert.equal(detectPiiDoxxing('هويتي 1098765432').flagged, true);
  assert.equal(detectPiiDoxxing('ادخل https://evil.example').flagged, true);
  assert.equal(detectPiiDoxxing('أتمنى لك يوماً جميلاً يا صديقي').flagged, false);
});

test('checkBlockedWords catches normalized evasion attempts', () => {
  const rules = [{ term: 'شتيمة', normalizedTerm: 'شتيمه', matchType: 'contains' }];
  assert.equal(checkBlockedWords('هذا نص شَتِـــيمَة مرفوض', rules).blocked, true);
  assert.equal(checkBlockedWords('كلمة طيبة ورسالة جميلة', rules).blocked, false);
});

test('SlidingWindowRateLimiter enforces limits and recovers after window', () => {
  const limiter = new SlidingWindowRateLimiter();
  const t0 = 1_000_000;
  assert.equal(limiter.check('msg:abc', 2, 60_000, t0).allowed, true);
  assert.equal(limiter.check('msg:abc', 2, 60_000, t0 + 100).allowed, true);
  assert.equal(limiter.check('msg:abc', 2, 60_000, t0 + 200).allowed, false);
  assert.equal(limiter.check('msg:abc', 2, 60_000, t0 + 61_000).allowed, true);
});

test('TOTP secret generation and verification round-trip cleanly', () => {
  const secret = generateTotpSecret();
  const now = Date.now();
  const code = generateTotpCode(secret, Math.floor(now / 1000 / 30));
  assert.equal(verifyTotpCode(secret, code, 1, now), true);
  assert.equal(verifyTotpCode(secret, '000000', 0, now + 90_000), false);
});

test('sanitizeTextInput strips zero-width chars and limits newlines', () => {
  const dirty = 'مرحباً\u200B\n\n\n\n\nأحمد';
  assert.equal(sanitizeTextInput(dirty, 2), 'مرحباً\n\nأحمد');
});
