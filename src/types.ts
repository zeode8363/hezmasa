import type { CardStyle, MoodTag, ReactionKey } from './shared/arabic.ts';

export type ReactionsMap = Partial<Record<ReactionKey, number>>;

export type SupportAccountType = 'x' | 'whatsapp' | 'telegram' | 'link' | 'email';

export interface SupportAccountItem {
  id: string;
  label: string;
  type: SupportAccountType;
  value: string;
}

export type AnnouncementType = 'info' | 'celebration' | 'warning' | 'urgent';
export type AnnouncementDisplayMode = 'banner' | 'floating_card' | 'modal';

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  type: AnnouncementType;
  displayMode: AnnouncementDisplayMode;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  isActive: boolean;
  isDismissible: boolean;
  startsAt: string;
  endsAt: string;
  priority: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicMessage {
  id: string;
  shortCode: string;
  recipientName: string;
  body: string;
  cardStyle: CardStyle | string;
  moodTag?: MoodTag | '';
  isPinned: boolean;
  pinnedAt?: string | null;
  pinLabel?: string | null;
  pinOrder?: number;
  likesCount: number;
  repliesCount: number;
  reactions?: ReactionsMap;
  unlockAt?: string | null;
  editedAt?: string | null;
  editCount?: number;
  createdAt: string;
}

export interface PublicReply {
  id: string;
  messageId: string;
  body: string;
  likesCount: number;
  createdAt: string;
}

export interface SitePublicConfig {
  turnstileSiteKey: string | null;
  showTrendingNames: boolean;
  submissionsEnabled: boolean;
  maxMessageLength: number;
  maxReplyLength: number;
  bannerEnabled: boolean;
  bannerText: string;
  termsVersion: number;
  announcementEnabled: boolean;
  announcementText: string;
  repliesEnabled: boolean;
  reactionsEnabled: boolean;
  scheduledMessagesEnabled: boolean;
  maintenanceMode: boolean;
  allowEditRecipientName: boolean;
  severeStrikeThreshold: number;
  blockSocialHandles: boolean;
  showLiveStats: boolean;
  showQuranCard: boolean;
  socialX: string;
  socialInstagram: string;
  socialTiktok: string;
  socialYoutube: string;
  socialSnapchat: string;
  contactEmail: string;
  supportEmail: string;
  supportAccounts: SupportAccountItem[];
}

export interface PublicStatsStrip {
  totalMessages: number;
  todayMessages: number;
}

export type FeatureCategory =
  | 'messaging'
  | 'discovery'
  | 'privacy'
  | 'sharing'
  | 'experience';

export type FeatureStatus = 'live' | 'beta' | 'coming_soon' | 'hidden';
export type FeatureSource = 'system' | 'custom';

export interface SystemFeatureDefinition {
  slug: string;
  titleAr: string;
  descriptionAr: string;
  category: FeatureCategory;
  iconName: string;
  addedAt: string; // YYYY-MM-DD
  version?: string;
  status: Exclude<FeatureStatus, 'hidden'>;
  isFeatured?: boolean;
  settingKey?: string;
  ctaLabelAr?: string;
  ctaHref?: string;
  sortOrder: number;
}

export interface SiteFeatureRecord {
  id: string;
  slug: string;
  titleAr: string;
  descriptionAr: string;
  category: FeatureCategory;
  iconName: string;
  addedAt: string;
  version?: string | null;
  status: FeatureStatus;
  isFeatured: boolean;
  settingKey?: string | null;
  ctaLabelAr?: string | null;
  ctaHref?: string | null;
  sortOrder: number;
  source: FeatureSource;
  isCustomized: boolean;
  isVisible: boolean;
  createdAt?: string;
  updatedAt?: string;
}

