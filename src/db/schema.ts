import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('user'),
  totpSecretEncrypted: text('totp_secret_encrypted'),
  totpEnabled: boolean('totp_enabled').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    shortCode: text('short_code').notNull().unique(),
    recipientName: text('recipient_name').notNull(),
    recipientNameNormalized: text('recipient_name_normalized').notNull(),
    body: text('body').notNull(),
    cardStyle: text('card_style').notNull().default('default'),
    status: text('status').notNull().default('published'),
    isPinned: boolean('is_pinned').notNull().default(false),
    likesCount: integer('likes_count').notNull().default(0),
    repliesCount: integer('replies_count').notNull().default(0),
    reportsCount: integer('reports_count').notNull().default(0),
    senderHash: text('sender_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    editedByAdminAt: timestamp('edited_by_admin_at', { withTimezone: true }),
  },
  (table) => [
    index('messages_recipient_norm_idx').on(table.recipientNameNormalized),
    index('messages_status_created_idx').on(table.status, table.createdAt),
    index('messages_status_likes_idx').on(table.status, table.likesCount),
  ],
);

export const replies = pgTable(
  'replies',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    status: text('status').notNull().default('published'),
    likesCount: integer('likes_count').notNull().default(0),
    reportsCount: integer('reports_count').notNull().default(0),
    senderHash: text('sender_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    editedByAdminAt: timestamp('edited_by_admin_at', { withTimezone: true }),
  },
  (table) => [index('replies_message_status_idx').on(table.messageId, table.status)],
);

export const messageLikes = pgTable(
  'message_likes',
  {
    id: serial('id').primaryKey(),
    targetId: uuid('target_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    fingerprintHash: text('fingerprint_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('message_likes_unique_idx').on(table.targetId, table.fingerprintHash)],
);

export const replyLikes = pgTable(
  'reply_likes',
  {
    id: serial('id').primaryKey(),
    targetId: uuid('target_id')
      .notNull()
      .references(() => replies.id, { onDelete: 'cascade' }),
    fingerprintHash: text('fingerprint_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('reply_likes_unique_idx').on(table.targetId, table.fingerprintHash)],
);

export const reports = pgTable(
  'reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    targetType: text('target_type').notNull(),
    targetId: uuid('target_id').notNull(),
    reason: text('reason').notNull(),
    note: text('note'),
    reporterHash: text('reporter_hash').notNull(),
    status: text('status').notNull().default('open'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('reports_unique_reporter_idx').on(
      table.targetType,
      table.targetId,
      table.reporterHash,
    ),
    index('reports_status_idx').on(table.status),
  ],
);

export const blockedWords = pgTable('blocked_words', {
  id: serial('id').primaryKey(),
  term: text('term').notNull(),
  normalizedTerm: text('normalized_term').notNull(),
  matchType: text('match_type').notNull().default('contains'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const bannedHashes = pgTable('banned_hashes', {
  id: serial('id').primaryKey(),
  hash: text('hash').notNull().unique(),
  reason: text('reason').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const siteSettings = pgTable('site_settings', {
  id: integer('id').primaryKey().default(1),
  preModerationEnabled: boolean('pre_moderation_enabled').notNull().default(false),
  autoHideReportThreshold: integer('auto_hide_report_threshold').notNull().default(5),
  showTrendingNames: boolean('show_trending_names').notNull().default(true),
  submissionsEnabled: boolean('submissions_enabled').notNull().default(true),
  maxMessageLength: integer('max_message_length').notNull().default(600),
  maxReplyLength: integer('max_reply_length').notNull().default(400),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const adminAuditLogs = pgTable('admin_audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  adminUserId: text('admin_user_id').notNull(),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
