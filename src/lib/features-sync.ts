import { FEATURES_REGISTRY } from '../config/features-registry.ts';
import { extractXHandle } from '../shared/social.ts';
import type {
  FeatureStatus,
  SiteFeatureRecord,
  SitePublicConfig,
  SystemFeatureDefinition,
} from '../types.ts';

export const NEW_FEATURE_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export type EffectiveFeatureStatus = Exclude<FeatureStatus, 'hidden'> | 'paused';

/**
 * Returns true if the feature's `addedAt` ISO date is within the last 30 days.
 * Automatically expires after 30 days with zero manual cleanup.
 */
export function isFeatureNew(addedAt: string, nowMs = Date.now()): boolean {
  if (!addedAt) return false;
  const parsed = Date.parse(addedAt.length === 10 ? `${addedAt}T00:00:00Z` : addedAt);
  if (Number.isNaN(parsed)) return false;
  const diffDays = (nowMs - parsed) / DAY_MS;
  return diffDays >= -1 && diffDays <= NEW_FEATURE_WINDOW_DAYS;
}

/**
 * Validates that an admin-configured feature CTA link is strictly a safe relative internal path.
 * Blocks javascript:, data:, protocol-relative //, and external redirects.
 */
export function isSafeInternalFeatureHref(raw?: string | null): boolean {
  if (!raw) return true;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (!trimmed.startsWith('/')) return false;
  if (trimmed.startsWith('//')) return false;
  if (/[\s\\<>]/.test(trimmed)) return false;
  if (trimmed.toLowerCase().includes('javascript:')) return false;
  return trimmed.length <= 200;
}

const SETTING_KEY_MAP: Record<string, keyof SitePublicConfig> = {
  submissions_enabled: 'submissionsEnabled',
  submissionsEnabled: 'submissionsEnabled',
  replies_enabled: 'repliesEnabled',
  repliesEnabled: 'repliesEnabled',
  reactions_enabled: 'reactionsEnabled',
  reactionsEnabled: 'reactionsEnabled',
  scheduled_messages_enabled: 'scheduledMessagesEnabled',
  scheduledMessagesEnabled: 'scheduledMessagesEnabled',
  show_live_stats: 'showLiveStats',
  showLiveStats: 'showLiveStats',
  show_quran_card: 'showQuranCard',
  showQuranCard: 'showQuranCard',
  show_trending_names: 'showTrendingNames',
  showTrendingNames: 'showTrendingNames',
  maintenance_mode: 'maintenanceMode',
  maintenanceMode: 'maintenanceMode',
};

/**
 * Resolves a feature's real-time display status against active `site_settings`.
 */
export function resolveFeatureEffectiveStatus(
  feature: Pick<SiteFeatureRecord, 'status' | 'settingKey'>,
  siteConfig?: Partial<SitePublicConfig>,
): EffectiveFeatureStatus {
  if (feature.status === 'coming_soon' || feature.status === 'beta') {
    return feature.status;
  }
  if (!siteConfig) {
    return feature.status === 'hidden' ? 'paused' : feature.status;
  }
  if (feature.settingKey) {
    const mapped = SETTING_KEY_MAP[feature.settingKey];
    if (mapped && mapped in siteConfig) {
      const value = siteConfig[mapped];
      if (typeof value === 'boolean' && !value) {
        return 'paused';
      }
    }
  }
  if (siteConfig.maintenanceMode && feature.settingKey === 'submissions_enabled') {
    return 'paused';
  }
  return feature.status === 'hidden' ? 'paused' : 'live';
}

/**
 * Dynamically enhances feature copy using live site configuration (e.g. X @handle without dangling '@').
 */
export function resolveFeatureDynamicCopy(
  feature: Pick<SiteFeatureRecord, 'slug' | 'descriptionAr'>,
  siteConfig?: Partial<SitePublicConfig>,
): string {
  if (feature.slug === 'viral-share-templates') {
    const handle = extractXHandle(siteConfig?.socialX);
    if (handle) {
      return `رسايل جاهزة لواتساب وتيليجرام وإكس مع منشن تلقائي لحسابنا @${handle} عشان تزيد التفاعل.`;
    }
    return 'رسايل جاهزة لواتساب وتيليجرام وإكس مصاغة بأسلوب يجذب التفاعل لحِزْمَة.';
  }
  return feature.descriptionAr;
}

/**
 * Converts a typed registry entry into a normalized SiteFeatureRecord shape.
 */
export function registryEntryToRecord(entry: SystemFeatureDefinition): SiteFeatureRecord {
  return {
    id: entry.slug,
    slug: entry.slug,
    titleAr: entry.titleAr,
    descriptionAr: entry.descriptionAr,
    category: entry.category,
    iconName: entry.iconName,
    addedAt: entry.addedAt,
    version: entry.version ?? null,
    status: entry.status,
    isFeatured: Boolean(entry.isFeatured),
    settingKey: entry.settingKey ?? null,
    ctaLabelAr: entry.ctaLabelAr ?? null,
    ctaHref: entry.ctaHref && isSafeInternalFeatureHref(entry.ctaHref) ? entry.ctaHref : null,
    sortOrder: entry.sortOrder,
    source: 'system',
    isCustomized: false,
    isVisible: true,
  };
}

/**
 * Runtime non-destructive merge:
 * Ensures newly shipped code features appear immediately on `/features` even before manual sync,
 * while strictly honoring Admin overrides, custom entries, and hidden/invisible flags.
 */
export function mergeFeaturesWithRegistry(
  dbFeatures: SiteFeatureRecord[],
  registry: SystemFeatureDefinition[] = FEATURES_REGISTRY,
  options?: { includeHidden?: boolean },
): SiteFeatureRecord[] {
  const includeHidden = options?.includeHidden ?? false;
  const bySlug = new Map<string, SiteFeatureRecord>();

  for (const item of dbFeatures) {
    bySlug.set(item.slug, item);
  }

  for (const def of registry) {
    if (!bySlug.has(def.slug)) {
      bySlug.set(def.slug, registryEntryToRecord(def));
    }
  }

  const merged = Array.from(bySlug.values());
  const filtered = includeHidden
    ? merged
    : merged.filter((f) => f.isVisible && f.status !== 'hidden');

  filtered.sort((a, b) => a.sortOrder - b.sortOrder || b.addedAt.localeCompare(a.addedAt));
  return filtered;
}

/**
 * Computes an idempotent, non-destructive sync diff between code registry and DB records.
 * Never overwrites customized system items or custom admin entries.
 */
export function computeFeaturesSyncDiff(
  registry: SystemFeatureDefinition[],
  existingRecords: SiteFeatureRecord[],
): {
  toCreate: SiteFeatureRecord[];
  toUpdate: SiteFeatureRecord[];
  skippedCustomized: string[];
  unchanged: number;
} {
  const existingBySlug = new Map(existingRecords.map((r) => [r.slug, r]));
  const toCreate: SiteFeatureRecord[] = [];
  const toUpdate: SiteFeatureRecord[] = [];
  const skippedCustomized: string[] = [];
  let unchanged = 0;

  for (const def of registry) {
    const existing = existingBySlug.get(def.slug);
    const target = registryEntryToRecord(def);

    if (!existing) {
      toCreate.push(target);
      continue;
    }

    if (existing.source === 'custom' || existing.isCustomized) {
      skippedCustomized.push(def.slug);
      continue;
    }

    const changed =
      existing.titleAr !== target.titleAr ||
      existing.descriptionAr !== target.descriptionAr ||
      existing.category !== target.category ||
      existing.iconName !== target.iconName ||
      existing.addedAt !== target.addedAt ||
      (existing.version ?? null) !== (target.version ?? null) ||
      existing.status !== target.status ||
      Boolean(existing.isFeatured) !== Boolean(target.isFeatured) ||
      (existing.settingKey ?? null) !== (target.settingKey ?? null) ||
      (existing.ctaLabelAr ?? null) !== (target.ctaLabelAr ?? null) ||
      (existing.ctaHref ?? null) !== (target.ctaHref ?? null) ||
      existing.sortOrder !== target.sortOrder;

    if (changed) {
      toUpdate.push({
        ...target,
        id: existing.id,
        isVisible: existing.isVisible,
        createdAt: existing.createdAt,
      });
    } else {
      unchanged += 1;
    }
  }

  return { toCreate, toUpdate, skippedCustomized, unchanged };
}

export interface FeatureTimelineGroup {
  monthKey: string; // YYYY-MM
  labelAr: string;
  items: SiteFeatureRecord[];
}

/**
 * Groups features chronologically by month/year (newest first) for the auto-generated updates timeline.
 */
export function groupFeaturesByMonth(features: SiteFeatureRecord[]): FeatureTimelineGroup[] {
  const sorted = [...features].sort(
    (a, b) => b.addedAt.localeCompare(a.addedAt) || a.sortOrder - b.sortOrder,
  );
  const groups = new Map<string, FeatureTimelineGroup>();
  const formatter = new Intl.DateTimeFormat('ar-SA', { month: 'long', year: 'numeric' });

  for (const item of sorted) {
    if (!item.addedAt || item.addedAt.length < 7) continue;
    const monthKey = item.addedAt.slice(0, 7);
    let group = groups.get(monthKey);
    if (!group) {
      const date = new Date(`${monthKey}-01T00:00:00Z`);
      group = {
        monthKey,
        labelAr: Number.isNaN(date.getTime()) ? monthKey : formatter.format(date),
        items: [],
      };
      groups.set(monthKey, group);
    }
    group.items.push(item);
  }

  return Array.from(groups.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
}
