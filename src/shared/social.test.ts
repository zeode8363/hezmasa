import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildXShareUrl,
  estimateXWeightedLength,
  extractXHandle,
  normalizeSafeCtaUrl,
  normalizeSafeEmail,
  normalizeSocialLink,
  normalizeSupportAccountHref,
} from './social.ts';

describe('social & X-mention utilities', () => {
  it('extractXHandle handles @handle, plain handle, and https://x.com URLs safely', () => {
    assert.equal(extractXHandle('@Hezma_SA'), 'Hezma_SA');
    assert.equal(extractXHandle('hezma_sa'), 'hezma_sa');
    assert.equal(extractXHandle('https://x.com/hezma_sa'), 'hezma_sa');
    assert.equal(extractXHandle('https://twitter.com/hezma_sa?s=20'), 'hezma_sa');
    assert.equal(extractXHandle(''), null);
    assert.equal(extractXHandle('javascript:alert(1)'), null);
    assert.equal(extractXHandle('http://x.com/hezma_sa'), null);
    assert.equal(extractXHandle('https://evil.example.com/hezma_sa'), null);
    assert.equal(extractXHandle('this_handle_is_way_too_long_for_x'), null);
  });

  it('normalizeSocialLink validates official HTTPS domains and blocks unsafe schemes', () => {
    assert.deepEqual(normalizeSocialLink('x', '@hezma_sa'), {
      platform: 'x',
      label: 'إكس (X)',
      handle: '@hezma_sa',
      url: 'https://x.com/hezma_sa',
    });
    assert.equal(normalizeSocialLink('instagram', 'https://instagram.com/hezma.sa')?.url, 'https://instagram.com/hezma.sa');
    assert.equal(normalizeSocialLink('tiktok', '@hezma')?.url, 'https://tiktok.com/@hezma');
    assert.equal(normalizeSocialLink('youtube', 'hezma')?.url, 'https://youtube.com/@hezma');
    assert.equal(normalizeSocialLink('snapchat', 'hezma_sa')?.url, 'https://www.snapchat.com/add/hezma_sa');
    assert.equal(normalizeSocialLink('instagram', 'https://phishing.example/hezma'), null);
    assert.equal(normalizeSocialLink('tiktok', 'http://tiktok.com/@hezma'), null);
    assert.equal(normalizeSocialLink('x', '   '), null);
  });

  it('normalizeSafeEmail validates email syntax cleanly', () => {
    assert.equal(normalizeSafeEmail(' Support@Hezma.SA '), 'support@hezma.sa');
    assert.equal(normalizeSafeEmail('not-an-email'), null);
    assert.equal(normalizeSafeEmail(''), null);
  });

  it('normalizeSafeCtaUrl permits only internal / paths or https:// URLs', () => {
    assert.equal(normalizeSafeCtaUrl('/about'), '/about');
    assert.equal(normalizeSafeCtaUrl('https://hezma.sa/terms'), 'https://hezma.sa/terms');
    assert.equal(normalizeSafeCtaUrl('//evil.com'), null);
    assert.equal(normalizeSafeCtaUrl('javascript:alert(1)'), null);
    assert.equal(normalizeSafeCtaUrl('http://insecure.example'), null);
  });

  it('normalizeSupportAccountHref builds safe links for all support types', () => {
    assert.equal(
      normalizeSupportAccountHref({ id: '1', label: 'Mail', type: 'email', value: 'help@hezma.sa' }),
      'mailto:help@hezma.sa',
    );
    assert.equal(
      normalizeSupportAccountHref({ id: '2', label: 'X', type: 'x', value: '@hezma_help' }),
      'https://x.com/hezma_help',
    );
    assert.equal(
      normalizeSupportAccountHref({ id: '3', label: 'WA', type: 'whatsapp', value: '+966 50 123 4567' }),
      'https://wa.me/966501234567',
    );
    assert.equal(
      normalizeSupportAccountHref({ id: '4', label: 'TG', type: 'telegram', value: '@hezma_tg' }),
      'https://t.me/hezma_tg',
    );
    assert.equal(
      normalizeSupportAccountHref({ id: '5', label: 'Bad', type: 'link', value: 'http://bad.com' }),
      null,
    );
  });

  it('buildXShareUrl embeds @mention when socialX is set, omits cleanly when empty, never duplicates URL, and respects 280 weighted chars', () => {
    const shareUrl = 'https://hezma.sa/a7K9p';

    const withMention = buildXShareUrl({
      socialX: '@hezma_sa',
      recipientName: 'سارة',
      url: shareUrl,
    });
    const decodedWith = decodeURIComponent(withMention.split('text=')[1] ?? '');
    assert.ok(decodedWith.includes('@hezma_sa'));
    assert.equal(decodedWith.split(shareUrl).length - 1, 1);
    assert.ok(estimateXWeightedLength(decodedWith) <= 280);

    const withoutMention = buildXShareUrl({
      socialX: '',
      recipientName: 'سارة',
      url: shareUrl,
    });
    const decodedWithout = decodeURIComponent(withoutMention.split('text=')[1] ?? '');
    assert.ok(!decodedWithout.includes('@'));
    assert.equal(decodedWithout.split(shareUrl).length - 1, 1);

    const veryLong = buildXShareUrl({
      socialX: 'hezma_sa',
      url: shareUrl,
      customText: `كلمة طويلة جداً ${'أ'.repeat(400)} ${shareUrl}`,
    });
    const decodedLong = decodeURIComponent(veryLong.split('text=')[1] ?? '');
    assert.ok(decodedLong.includes('@hezma_sa'));
    assert.equal(decodedLong.split(shareUrl).length - 1, 1);
    assert.ok(estimateXWeightedLength(decodedLong) <= 280);
  });
});
