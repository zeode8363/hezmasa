import assert from 'node:assert/strict';
import test from 'node:test';
import { FEATURES_REGISTRY, ROUTE_TO_FEATURE_COVERAGE } from '../config/features-registry.ts';
import { RESERVED_SLUGS, isValidShortCode } from '../shared/arabic.ts';
import type { SiteFeatureRecord, SystemFeatureDefinition } from '../types.ts';
import {
  computeFeaturesSyncDiff,
  groupFeaturesByMonth,
  isFeatureNew,
  isSafeInternalFeatureHref,
  mergeFeaturesWithRegistry,
  registryEntryToRecord,
  resolveFeatureDynamicCopy,
  resolveFeatureEffectiveStatus,
} from './features-sync.ts';

test('RESERVED_SLUGS blocks features, updates, and changelog from short codes', () => {
  for (const slug of ['features', 'updates', 'changelog']) {
    assert.equal(RESERVED_SLUGS.has(slug), true, `Expected ${slug} in RESERVED_SLUGS`);
    assert.equal(isValidShortCode(slug), false, `Expected ${slug} rejected as short code`);
  }
});

test('FEATURES_REGISTRY has 32 unique, safe, valid entries with zero leaked secrets', () => {
  assert.equal(FEATURES_REGISTRY.length, 32);
  const slugs = new Set<string>();
  const forbidden = [
    'admin_route_slug',
    'admin_allowlist_emails',
    'manage_code_secret',
    'hash_secret',
    'admin_audit_logs',
    'moderation_rules',
    'brute-force',
  ];

  for (const entry of FEATURES_REGISTRY) {
    assert.equal(slugs.has(entry.slug), false, `Duplicate slug: ${entry.slug}`);
    slugs.add(entry.slug);
    assert.match(entry.addedAt, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(entry.titleAr.trim().length > 2);
    assert.ok(entry.descriptionAr.trim().length > 5);
    assert.equal(isSafeInternalFeatureHref(entry.ctaHref), true, `Unsafe ctaHref on ${entry.slug}`);

    const text = `${entry.slug} ${entry.titleAr} ${entry.descriptionAr}`.toLowerCase();
    for (const bad of forbidden) {
      assert.equal(text.includes(bad), false, `Leaked "${bad}" in ${entry.slug}`);
    }
  }

  for (const [route, slug] of Object.entries(ROUTE_TO_FEATURE_COVERAGE)) {
    assert.equal(slugs.has(slug), true, `Route ${route} maps to unknown slug ${slug}`);
  }
});

test('Quranic verse remains verbatim in quran-reminder-gate feature', () => {
  const quranFeature = FEATURES_REGISTRY.find((f) => f.slug === 'quran-reminder-gate');
  assert.ok(quranFeature);
  assert.ok(
    quranFeature.descriptionAr.includes('﴿مَا يَلْفِظُ مِن قَوْلٍ إِلَّا لَدَيْهِ رَقِيبٌ عَتِيدٌ﴾'),
  );
});

test('isFeatureNew honors 30-day rolling window and expires cleanly', () => {
  const refNow = Date.parse('2026-12-18T12:00:00Z');
  assert.equal(isFeatureNew('2026-12-18', refNow), true);
  assert.equal(isFeatureNew('2026-11-19', refNow), true); // 29.5 days ago
  assert.equal(isFeatureNew('2026-11-10', refNow), false); // 38.5 days ago
  assert.equal(isFeatureNew('2027-02-01', refNow), false); // far future
  assert.equal(isFeatureNew('invalid-date', refNow), false);
});

test('isSafeInternalFeatureHref allows internal paths and blocks external/unsafe URLs', () => {
  assert.equal(isSafeInternalFeatureHref('/'), true);
  assert.equal(isSafeInternalFeatureHref('/send'), true);
  assert.equal(isSafeInternalFeatureHref('/#search'), true);
  assert.equal(isSafeInternalFeatureHref('/to/سارة'), true);
  assert.equal(isSafeInternalFeatureHref(''), true);
  assert.equal(isSafeInternalFeatureHref(null), true);

  assert.equal(isSafeInternalFeatureHref('//evil.com'), false);
  assert.equal(isSafeInternalFeatureHref('https://evil.com'), false);
  assert.equal(isSafeInternalFeatureHref('javascript:alert(1)'), false);
  assert.equal(isSafeInternalFeatureHref('data:text/html,hi'), false);
  assert.equal(isSafeInternalFeatureHref('/bad path'), false);
  assert.equal(isSafeInternalFeatureHref('/bad\\path'), false);
});

test('resolveFeatureEffectiveStatus reflects live siteConfig toggles', () => {
  const submissions = { status: 'live' as const, settingKey: 'submissions_enabled' };
  assert.equal(resolveFeatureEffectiveStatus(submissions, { submissionsEnabled: true }), 'live');
  assert.equal(resolveFeatureEffectiveStatus(submissions, { submissionsEnabled: false }), 'paused');
  assert.equal(
    resolveFeatureEffectiveStatus(submissions, { submissionsEnabled: true, maintenanceMode: true }),
    'paused',
  );

  const beta = { status: 'beta' as const, settingKey: 'reactions_enabled' };
  assert.equal(resolveFeatureEffectiveStatus(beta, { reactionsEnabled: false }), 'beta');

  const soon = { status: 'coming_soon' as const, settingKey: null };
  assert.equal(resolveFeatureEffectiveStatus(soon, { maintenanceMode: true }), 'coming_soon');
});

test('resolveFeatureDynamicCopy injects X handle dynamically with no dangling @', () => {
  const entry = {
    slug: 'viral-share-templates',
    descriptionAr: 'نص افتراضي',
  };
  const withHandle = resolveFeatureDynamicCopy(entry, { socialX: 'https://x.com/hezma_sa' });
  assert.ok(withHandle.includes('@hezma_sa'));

  const withoutHandle = resolveFeatureDynamicCopy(entry, { socialX: '' });
  assert.equal(withoutHandle.includes('@'), false);
});

test('computeFeaturesSyncDiff never overwrites customized system or custom entries', () => {
  const defA: SystemFeatureDefinition = {
    slug: 'feat-a',
    titleAr: 'العنوان الجديد',
    descriptionAr: 'الوصف الجديد المحدث',
    category: 'messaging',
    iconName: 'Sparkles',
    addedAt: '2026-12-18',
    status: 'live',
    sortOrder: 10,
  };
  const defB: SystemFeatureDefinition = { ...defA, slug: 'feat-b', sortOrder: 20 };
  const defC: SystemFeatureDefinition = { ...defA, slug: 'feat-c', sortOrder: 30 };

  const existing: SiteFeatureRecord[] = [
    { ...registryEntryToRecord(defA), titleAr: 'عنوان قديم', isCustomized: false },
    { ...registryEntryToRecord(defB), titleAr: 'عنوان مخصص من الأدمن', isCustomized: true },
    {
      ...registryEntryToRecord(defC),
      source: 'custom',
      titleAr: 'ميزة من الإدارة',
      isCustomized: true,
    },
  ];

  const diff = computeFeaturesSyncDiff([defA, defB, defC, { ...defA, slug: 'feat-new' }], existing);
  assert.equal(diff.toCreate.length, 1);
  assert.equal(diff.toCreate[0]?.slug, 'feat-new');
  assert.equal(diff.toUpdate.length, 1);
  assert.equal(diff.toUpdate[0]?.slug, 'feat-a');
  assert.deepEqual(diff.skippedCustomized.sort(), ['feat-b', 'feat-c']);
});

test('mergeFeaturesWithRegistry adds new code items while honoring hidden DB records', () => {
  const hiddenEntry: SiteFeatureRecord = {
    ...registryEntryToRecord(FEATURES_REGISTRY[0]!),
    isVisible: false,
    isCustomized: true,
  };
  const customEntry: SiteFeatureRecord = {
    id: 'my-custom',
    slug: 'my-custom',
    titleAr: 'ميزة خاصة',
    descriptionAr: 'وصف خاص ومرتب للميزة',
    category: 'experience',
    iconName: 'Star',
    addedAt: '2026-12-18',
    status: 'live',
    isFeatured: false,
    sortOrder: 5,
    source: 'custom',
    isCustomized: true,
    isVisible: true,
  };

  const mergedPublic = mergeFeaturesWithRegistry([hiddenEntry, customEntry], FEATURES_REGISTRY, {
    includeHidden: false,
  });
  assert.equal(
    mergedPublic.some((f) => f.slug === hiddenEntry.slug),
    false,
    'Hidden DB feature must stay hidden publicly',
  );
  assert.equal(
    mergedPublic.some((f) => f.slug === 'my-custom'),
    true,
    'Custom visible feature must appear publicly',
  );
  assert.equal(mergedPublic.length, FEATURES_REGISTRY.length);
});

test('groupFeaturesByMonth groups newest months first', () => {
  const sample: SiteFeatureRecord[] = [
    { ...registryEntryToRecord(FEATURES_REGISTRY[0]!), slug: 'old', addedAt: '2026-09-10' },
    { ...registryEntryToRecord(FEATURES_REGISTRY[1]!), slug: 'new-1', addedAt: '2026-12-18' },
    { ...registryEntryToRecord(FEATURES_REGISTRY[2]!), slug: 'new-2', addedAt: '2026-12-06' },
  ];
  const groups = groupFeaturesByMonth(sample);
  assert.equal(groups.length, 2);
  assert.equal(groups[0]?.monthKey, '2026-12');
  assert.equal(groups[0]?.items.length, 2);
  assert.equal(groups[0]?.items[0]?.slug, 'new-1');
  assert.equal(groups[1]?.monthKey, '2026-09');
});
