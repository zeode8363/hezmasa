import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  detectPiiDoxxing,
  evaluateContentSafety,
  isSafeRegex,
  type BlockedWordRule,
} from './safety.ts';
import { fuzzyNameSuggestions, normalizeForModeration } from './arabic.ts';

describe('content safety & anti-evasion moderation engine', () => {
  it('blocks standard profanity and defamation', () => {
    const res = evaluateContentSafety('أنت شخص شرموط جداً', []);
    assert.equal(res.action, 'block');
    assert.equal(res.category, 'defamation');
  });

  it('catches spaced-letter, tatweel, and diacritics obfuscation', () => {
    const res = evaluateContentSafety('يـا كــــلـــب', []);
    assert.equal(res.action, 'block');
  });

  it('catches Arabizi / Franco profanity phrases', () => {
    const res = evaluateContentSafety('kos omk ya 3ars', []);
    assert.equal(res.action, 'block');
    assert.equal(res.category, 'sexual_explicit');
  });

  it('routes borderline accusation terms to manual review', () => {
    const res = evaluateContentSafety('بصراحة هذا الشخص نصاب', []);
    assert.equal(res.action, 'review');
    assert.equal(res.category, 'borderline_review');
  });

  it('allows kind respectful Arabic messages', () => {
    const res = evaluateContentSafety('شكراً لوقتك ولطفك دائماً، أتمنى لك يوماً سعيداً ومليئاً بالخير.', []);
    assert.equal(res.action, 'allow');
  });

  it('detects phone numbers, emails, URLs, and optional social handles', () => {
    assert.equal(detectPiiDoxxing('تواصل معي على 0551234567').flagged, true);
    assert.equal(detectPiiDoxxing('راسلني test@example.com').flagged, true);
    assert.equal(detectPiiDoxxing('زور https://example.com').flagged, true);

    assert.equal(
      detectPiiDoxxing('حسابه @bad_user_123', { blockSocialHandles: false }).flagged,
      false,
    );
    assert.equal(
      detectPiiDoxxing('حسابه @bad_user_123', { blockSocialHandles: true }).flagged,
      true,
    );
  });

  it('guards against ReDoS regex patterns', () => {
    assert.equal(isSafeRegex('(a+)+$'), false);
    assert.equal(isSafeRegex('(a|aa)+$'), false);
    assert.equal(isSafeRegex('^(bad|worse)\\s+word$'), true);
    assert.equal(isSafeRegex('[invalid'), false);
  });

  it('honors custom admin regex/contains rules', () => {
    const custom: BlockedWordRule[] = [
      {
        term: 'ممنوع_خاص',
        normalizedTerm: normalizeForModeration('ممنوع_خاص'),
        matchType: 'contains',
        category: 'threats_blackmail',
        severity: 'block',
        active: true,
      },
      {
        term: 'ملاحظه_مراجعه',
        normalizedTerm: normalizeForModeration('ملاحظه_مراجعه'),
        matchType: 'contains',
        category: 'borderline_review',
        severity: 'review',
        active: true,
      },
    ];

    assert.equal(evaluateContentSafety('نص يحتوي ممنوع_خاص هنا', custom).action, 'block');
    assert.equal(evaluateContentSafety('نص يحتوي ملاحظة مراجعة هنا', custom).action, 'review');
  });

  it('suggests fuzzy Arabic recipient names cleanly', () => {
    const suggestions = fuzzyNameSuggestions('احمدد', ['أحمد', 'سارة', 'محمد', 'خالد']);
    assert.ok(suggestions.includes('أحمد'));
  });
});
