import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatRelativeArabic,
  isValidShortCode,
  normalizeForModeration,
  normalizeName,
} from './arabic';

test('normalizeName unifies Arabic variants, strips tashkeel and tatweel', () => {
  assert.equal(normalizeName('أَحْمَـــدْ'), 'احمد');
  assert.equal(normalizeName('سارة'), normalizeName('ساره'));
  assert.equal(normalizeName('علي  المحمّدي'), 'علي المحمدي');
  assert.equal(normalizeName('مُنى'), 'مني');
  assert.equal(normalizeName('  Sara   Ali '), 'sara ali');
});

test('normalizeForModeration catches leetspeak and letter stretching', () => {
  assert.equal(normalizeForModeration('سسسسسسلام'), 'سسلام');
  assert.equal(normalizeForModeration('h3ll0'), 'hello');
});

test('isValidShortCode rejects ambiguous chars and reserved routes', () => {
  assert.equal(isValidShortCode('a7K9pZ'), true);
  assert.equal(isValidShortCode('a0K9pZ'), false); // 0 forbidden
  assert.equal(isValidShortCode('aOK9pZ'), false); // O forbidden
  assert.equal(isValidShortCode('aIK9pZ'), false); // I forbidden
  assert.equal(isValidShortCode('alK9pZ'), false); // l forbidden
  assert.equal(isValidShortCode('a1K9pZ'), false); // 1 forbidden
  assert.equal(isValidShortCode('admin'), false);
  assert.equal(isValidShortCode('search'), false);
});

test('formatRelativeArabic returns natural Saudi Arabic timestamps', () => {
  const now = new Date('2026-12-17T12:00:00Z');
  assert.equal(formatRelativeArabic('2026-12-17T11:59:45Z', now), 'الحين');
  assert.equal(formatRelativeArabic('2026-12-17T11:55:00Z', now), 'قبل 5 دقايق');
  assert.equal(formatRelativeArabic('2026-12-17T11:45:00Z', now), 'قبل 15 دقيقة');
  assert.equal(formatRelativeArabic('2026-12-17T10:00:00Z', now), 'قبل ساعتين');
  assert.equal(formatRelativeArabic('2026-12-16T12:00:00Z', now), 'أمس');
  assert.equal(formatRelativeArabic('2026-12-14T12:00:00Z', now), 'قبل 3 أيام');
  assert.match(formatRelativeArabic('2026-12-01T12:00:00Z', now), /ديسمبر/);
});
