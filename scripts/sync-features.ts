import { FEATURES_REGISTRY, FEATURE_CATEGORIES } from '../src/config/features-registry.ts';
import {
  isFeatureNew,
  isSafeInternalFeatureHref,
  registryEntryToRecord,
} from '../src/lib/features-sync.ts';
import { RESERVED_SLUGS } from '../src/shared/arabic.ts';

const FORBIDDEN_PUBLIC_TERMS = [
  'ADMIN_ROUTE_SLUG',
  'ADMIN_ALLOWLIST_EMAILS',
  'MANAGE_CODE_SECRET',
  'HASH_SECRET',
  'SUPABASE_SERVICE_ROLE_KEY',
  'FIREBASE_SERVICE_ACCOUNT',
  'admin_audit_logs',
  'moderation_rules',
  'security_events',
  'brute-force',
  'brute force',
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const validCategories = new Set(FEATURE_CATEGORIES.map((c) => c.value));

function main() {
  const isJson = process.argv.includes('--json');
  const errors: string[] = [];
  const seenSlugs = new Set<string>();

  for (const requiredReserved of ['features', 'updates', 'changelog']) {
    if (!RESERVED_SLUGS.has(requiredReserved)) {
      errors.push(`Missing reserved slug protection for "${requiredReserved}" in RESERVED_SLUGS.`);
    }
  }

  for (const entry of FEATURES_REGISTRY) {
    if (!SLUG_RE.test(entry.slug)) {
      errors.push(`Invalid slug format: "${entry.slug}". Expected kebab-case.`);
    }
    if (seenSlugs.has(entry.slug)) {
      errors.push(`Duplicate slug detected in FEATURES_REGISTRY: "${entry.slug}".`);
    }
    seenSlugs.add(entry.slug);

    if (!validCategories.has(entry.category)) {
      errors.push(`Invalid category "${entry.category}" on feature "${entry.slug}".`);
    }
    if (!ISO_DATE_RE.test(entry.addedAt) || Number.isNaN(Date.parse(`${entry.addedAt}T00:00:00Z`))) {
      errors.push(`Invalid addedAt ISO date "${entry.addedAt}" on feature "${entry.slug}".`);
    }
    if (!entry.titleAr.trim() || !entry.descriptionAr.trim()) {
      errors.push(`Empty Arabic copy on feature "${entry.slug}".`);
    }
    if (!entry.iconName.trim()) {
      errors.push(`Missing iconName on feature "${entry.slug}".`);
    }
    if (entry.ctaHref && !isSafeInternalFeatureHref(entry.ctaHref)) {
      errors.push(`Unsafe ctaHref "${entry.ctaHref}" on feature "${entry.slug}".`);
    }

    const haystack = `${entry.slug} ${entry.titleAr} ${entry.descriptionAr} ${entry.ctaLabelAr ?? ''} ${entry.ctaHref ?? ''}`.toLowerCase();
    for (const term of FORBIDDEN_PUBLIC_TERMS) {
      if (haystack.includes(term.toLowerCase())) {
        errors.push(`Forbidden internal/secret term "${term}" found in public feature "${entry.slug}".`);
      }
    }
  }

  if (errors.length > 0) {
    if (isJson) {
      console.log(JSON.stringify({ ok: false, errors }, null, 2));
    } else {
      console.error('❌ Features registry validation failed:');
      for (const err of errors) {
        console.error(`  - ${err}`);
      }
    }
    process.exit(1);
  }

  const normalized = FEATURES_REGISTRY.map((entry) => registryEntryToRecord(entry));
  const newCount = normalized.filter((f) => isFeatureNew(f.addedAt)).length;
  const featuredCount = normalized.filter((f) => f.isFeatured).length;
  const byCategory: Record<string, number> = {};
  for (const cat of FEATURE_CATEGORIES) {
    byCategory[cat.value] = normalized.filter((f) => f.category === cat.value).length;
  }

  if (isJson) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          mode: 'validate-and-preview',
          total: normalized.length,
          newLast30Days: newCount,
          featured: featuredCount,
          byCategory,
          note: 'Runtime merges FEATURES_REGISTRY non-destructively with Firestore site_features; admins can persist changes via one-click sync in the Admin Dashboard.',
        },
        null,
        2,
      ),
    );
    return;
  }

  console.log('✅ Features registry validated successfully.');
  console.log(`   Total features : ${normalized.length}`);
  console.log(`   New (<=30 days): ${newCount}`);
  console.log(`   Featured       : ${featuredCount}`);
  console.log(
    `   By category    : ${FEATURE_CATEGORIES.map((c) => `${c.value}=${byCategory[c.value]}`).join(', ')}`,
  );
  console.log(
    'ℹ️  Offline CI-safe dry run complete. Live site_features sync runs automatically via runtime merge and Admin one-click sync.',
  );
}

main();
