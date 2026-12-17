import type { CardStyle } from './shared/arabic.ts';

export interface PublicMessage {
  id: string;
  shortCode: string;
  recipientName: string;
  body: string;
  cardStyle: CardStyle | string;
  isPinned: boolean;
  likesCount: number;
  repliesCount: number;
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
}
