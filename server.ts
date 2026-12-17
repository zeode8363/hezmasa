import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import {
  and,
  count,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  adminAuditLogs,
  bannedHashes,
  blockedWords,
  messageLikes,
  messages,
  replies,
  replyLikes,
  reports,
  siteSettings,
  users,
} from './src/db/schema.ts';
import {
  requireAdminAuth,
  requireAdminTotp,
  signTotpSessionToken,
  verifyTotpSessionToken,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { ensureInitialSeed } from './src/server/seed.ts';
import {
  SlidingWindowRateLimiter,
  buildOtpAuthUri,
  checkBlockedWords,
  createDailyHmacHash,
  createMessageSchema,
  createReplySchema,
  createReportSchema,
  decryptSecret,
  detectPiiDoxxing,
  encryptSecret,
  generateShortCode,
  generateTotpSecret,
  sanitizeTextInput,
  verifyTotpCode,
  verifyTurnstileToken,
} from './src/server/security.ts';
import { isValidShortCode, normalizeForModeration, normalizeName } from './src/shared/arabic.ts';

dotenv.config();

const PORT = Number(process.env['PORT'] ?? 3000);
const rateLimiter = new SlidingWindowRateLimiter();

function getAdminSlug(): string {
  const configured = process.env['ADMIN_ROUTE_SLUG']?.trim();
  return configured && configured.length >= 4 ? configured : 'ops-hezma';
}

function getClientIp(req: Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0]?.trim() || '0.0.0.0';
  }
  return req.ip || '0.0.0.0';
}

function getActorHash(req: Request): string {
  const ip = getClientIp(req);
  const ua = req.headers['user-agent'] || 'unknown';
  return createDailyHmacHash(ip, ua);
}

async function getSiteSettings() {
  const rows = await db.select().from(siteSettings).where(eq(siteSettings.id, 1));
  if (rows[0]) return rows[0];
  return {
    id: 1,
    preModerationEnabled: false,
    autoHideReportThreshold: 5,
    showTrendingNames: true,
    submissionsEnabled: true,
    maxMessageLength: 600,
    maxReplyLength: 400,
    updatedAt: new Date(),
  };
}

async function isHashBanned(hash: string): Promise<boolean> {
  const now = new Date();
  const rows = await db
    .select({ id: bannedHashes.id })
    .from(bannedHashes)
    .where(
      and(
        eq(bannedHashes.hash, hash),
        or(isNull(bannedHashes.expiresAt), gt(bannedHashes.expiresAt, now)),
      ),
    );
  return rows.length > 0;
}

async function logAdminAction(
  adminUid: string,
  action: string,
  targetType: string,
  targetId: string,
  metadata?: Record<string, unknown>,
) {
  await db.insert(adminAuditLogs).values({
    adminUserId: adminUid,
    action,
    targetType,
    targetId,
    metadata: metadata ?? null,
  });
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${str.replace(/"/g, '""')}"`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // Hardened HTTP security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com https://apis.google.com https://www.gstatic.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob: https:",
        "connect-src 'self' https://challenges.cloudflare.com https://*.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com",
        "frame-src 'self' https://challenges.cloudflare.com https://*.firebaseapp.com https://accounts.google.com",
      ].join('; '),
    );
    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Public runtime config (never leaks admin slug or secrets)
  app.get('/api/config', async (_req, res) => {
    try {
      await ensureInitialSeed();
      const settings = await getSiteSettings();
      res.json({
        turnstileSiteKey: process.env['VITE_TURNSTILE_SITE_KEY']?.trim() || null,
        showTrendingNames: settings.showTrendingNames,
        submissionsEnabled: settings.submissionsEnabled,
        maxMessageLength: settings.maxMessageLength,
        maxReplyLength: settings.maxReplyLength,
      });
    } catch (error) {
      console.error('Failed to load config:', error);
      res.status(500).json({ error: 'تعذر تحميل إعدادات المنصة' });
    }
  });

  // Public feed & STRICT name-only search
  app.get('/api/messages', async (req, res) => {
    try {
      await ensureInitialSeed();
      const actorHash = getActorHash(req);
      const rawQ = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';

      if (rawQ) {
        const rl = rateLimiter.check(`search:${actorHash}`, 60, 60_000);
        if (!rl.allowed) {
          res.status(429).json({
            error: `تم تجاوز حد البحث المؤقت. حاول مجدداً بعد ${rl.retryAfterSeconds} ثانية.`,
          });
          return;
        }
      }

      const sort = req.query['sort'] === 'popular' ? 'popular' : 'latest';
      const limit = Math.min(30, Math.max(1, Number(req.query['limit'] ?? 18) || 18));
      const offset = Math.max(0, Number(req.query['offset'] ?? 0) || 0);

      const conditions = [eq(messages.status, 'published')];
      if (rawQ) {
        const normalizedQuery = normalizeName(rawQ);
        if (!normalizedQuery) {
          res.json({ messages: [], hasMore: false, trendingNames: [] });
          return;
        }
        // HARD BACKEND ENFORCEMENT: Query STRICTLY against recipientNameNormalized (NEVER body!)
        conditions.push(ilike(messages.recipientNameNormalized, `%${normalizedQuery}%`));
      }

      const orderCols =
        sort === 'popular'
          ? [desc(messages.isPinned), desc(messages.likesCount), desc(messages.createdAt)]
          : [desc(messages.isPinned), desc(messages.createdAt)];

      const rows = await db
        .select({
          id: messages.id,
          shortCode: messages.shortCode,
          recipientName: messages.recipientName,
          body: messages.body,
          cardStyle: messages.cardStyle,
          isPinned: messages.isPinned,
          likesCount: messages.likesCount,
          repliesCount: messages.repliesCount,
          createdAt: messages.createdAt,
        })
        .from(messages)
        .where(and(...conditions))
        .orderBy(...orderCols)
        .limit(limit + 1)
        .offset(offset);

      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;

      const settings = await getSiteSettings();
      let trendingNames: Array<{ name: string; count: number }> = [];

      if (settings.showTrendingNames && !rawQ && offset === 0) {
        const since = new Date(Date.now() - 48 * 60 * 60 * 1000);
        const trendRows = await db
          .select({
            recipientName: sql<string>`MIN(${messages.recipientName})`,
            count: count(),
          })
          .from(messages)
          .where(and(eq(messages.status, 'published'), gt(messages.createdAt, since)))
          .groupBy(messages.recipientNameNormalized)
          .orderBy(desc(count()))
          .limit(6);

        trendingNames = trendRows.map((r) => ({
          name: r.recipientName,
          count: Number(r.count),
        }));
      }

      res.json({
        messages: sliced,
        hasMore,
        trendingNames,
      });
    } catch (error) {
      console.error('Error fetching messages:', error);
      res.status(500).json({ error: 'تعذر تحميل الرسائل حالياً' });
    }
  });

  // Single message lookup by shortCode (rate-limited against enumeration)
  app.get('/api/messages/:code', async (req, res) => {
    try {
      await ensureInitialSeed();
      const actorHash = getActorHash(req);
      const rl = rateLimiter.check(`lookup:${actorHash}`, 40, 60_000);
      if (!rl.allowed) {
        res.status(429).json({
          error: `طلبات متكررة، يرجى الانتظار ${rl.retryAfterSeconds} ثانية.`,
        });
        return;
      }

      const code = req.params['code']?.trim() ?? '';
      if (!isValidShortCode(code)) {
        res.status(404).json({ error: 'الرسالة غير موجودة أو تم إخفاؤها' });
        return;
      }

      const msgRows = await db
        .select({
          id: messages.id,
          shortCode: messages.shortCode,
          recipientName: messages.recipientName,
          body: messages.body,
          cardStyle: messages.cardStyle,
          isPinned: messages.isPinned,
          likesCount: messages.likesCount,
          repliesCount: messages.repliesCount,
          createdAt: messages.createdAt,
        })
        .from(messages)
        .where(and(eq(messages.shortCode, code), eq(messages.status, 'published')))
        .limit(1);

      const message = msgRows[0];
      if (!message) {
        res.status(404).json({ error: 'لم يتم العثور على هذه الرسالة' });
        return;
      }

      const replyRows = await db
        .select({
          id: replies.id,
          messageId: replies.messageId,
          body: replies.body,
          likesCount: replies.likesCount,
          createdAt: replies.createdAt,
        })
        .from(replies)
        .where(and(eq(replies.messageId, message.id), eq(replies.status, 'published')))
        .orderBy(replies.createdAt);

      res.json({ message, replies: replyRows });
    } catch (error) {
      console.error('Error fetching single message:', error);
      res.status(500).json({ error: 'حدث خطأ أثناء تحميل الرسالة' });
    }
  });

  // Create anonymous message
  app.post('/api/messages', async (req, res) => {
    try {
      await ensureInitialSeed();
      const settings = await getSiteSettings();
      if (!settings.submissionsEnabled) {
        res.status(403).json({ error: 'تم إيقاف استقبال الرسائل الجديدة مؤقتاً' });
        return;
      }

      const parsed = createMessageSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'يرجى التحقق من الحقول المدخلة',
        });
        return;
      }

      const data = parsed.data;
      if (data.body.length > settings.maxMessageLength) {
        res.status(400).json({
          error: `الحد الأقصى لطول الرسالة هو ${settings.maxMessageLength} حرفاً`,
        });
        return;
      }

      // Honeypot & speed check
      if (data.website && data.website.trim().length > 0) {
        res.status(400).json({ error: 'تعذر إرسال الرسالة' });
        return;
      }
      if (typeof data.startedAt === 'number' && Date.now() - data.startedAt < 1000) {
        res.status(400).json({ error: 'يرجى التمهل قليلاً قبل الإرسال' });
        return;
      }

      const ip = getClientIp(req);
      const actorHash = getActorHash(req);

      if (await isHashBanned(actorHash)) {
        res.status(403).json({ error: 'تم تقييد الإرسال مؤقتاً من هذا المتصفح' });
        return;
      }

      const turnstileOk = await verifyTurnstileToken(data.turnstileToken, ip);
      if (!turnstileOk) {
        res.status(400).json({ error: 'فشل التحقق الأمني، يرجى المحاولة مرة أخرى' });
        return;
      }

      const rl = rateLimiter.check(`create_msg:${actorHash}`, 5, 60 * 60_000);
      if (!rl.allowed) {
        res.status(429).json({
          error: `بلغت الحد الأقصى للرسائل في الساعة. حاول مجدداً لاحقاً.`,
        });
        return;
      }

      // PII / Doxxing safety check
      const piiName = detectPiiDoxxing(data.recipientName);
      const piiBody = detectPiiDoxxing(data.body);
      if (piiName.flagged || piiBody.flagged) {
        const reasons = Array.from(new Set([...piiName.reasons, ...piiBody.reasons]));
        res.status(400).json({
          error: `لحماية الخصوصية، لا يُسمح بتضمين: ${reasons.join('، ')}`,
        });
        return;
      }

      // Blocked words check
      const wordRules = await db.select().from(blockedWords);
      const nameBlock = checkBlockedWords(data.recipientName, wordRules);
      const bodyBlock = checkBlockedWords(data.body, wordRules);
      if (nameBlock.blocked || bodyBlock.blocked) {
        res.status(400).json({
          error: 'تحتوي الرسالة على عبارات مخالفة لإرشادات المجتمع',
        });
        return;
      }

      const status = settings.preModerationEnabled ? 'pending' : 'published';
      const normalizedRecipient = normalizeName(data.recipientName);

      // CSPRNG shortCode generation with collision retry
      let inserted:
        | {
            id: string;
            shortCode: string;
            recipientName: string;
            body: string;
            cardStyle: string;
            status: string;
            likesCount: number;
            repliesCount: number;
            createdAt: Date;
          }
        | undefined;

      for (let attempt = 0; attempt < 6; attempt++) {
        const candidate = generateShortCode(6);
        try {
          const rows = await db
            .insert(messages)
            .values({
              shortCode: candidate,
              recipientName: data.recipientName,
              recipientNameNormalized: normalizedRecipient,
              body: data.body,
              cardStyle: data.cardStyle,
              status,
              senderHash: actorHash,
            })
            .returning({
              id: messages.id,
              shortCode: messages.shortCode,
              recipientName: messages.recipientName,
              body: messages.body,
              cardStyle: messages.cardStyle,
              status: messages.status,
              likesCount: messages.likesCount,
              repliesCount: messages.repliesCount,
              createdAt: messages.createdAt,
            });
          inserted = rows[0];
          break;
        } catch (err: unknown) {
          const code = (err as { code?: string })?.code;
          if (code === '23505') continue; // unique shortCode collision
          throw err;
        }
      }

      if (!inserted) {
        res.status(500).json({ error: 'تعذر توليد رابط فريد للرسالة' });
        return;
      }

      res.status(201).json({
        message: inserted,
        pendingReview: status === 'pending',
      });
    } catch (error) {
      console.error('Error creating message:', error);
      res.status(500).json({ error: 'حدث خطأ أثناء نشر الرسالة' });
    }
  });

  // Create anonymous reply
  app.post('/api/messages/:code/replies', async (req, res) => {
    try {
      const settings = await getSiteSettings();
      if (!settings.submissionsEnabled) {
        res.status(403).json({ error: 'تم إيقاف الردود الجديدة مؤقتاً' });
        return;
      }

      const code = req.params['code']?.trim() ?? '';
      if (!isValidShortCode(code)) {
        res.status(404).json({ error: 'الرسالة غير موجودة' });
        return;
      }

      const parsed = createReplySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'يرجى التحقق من نص الرد',
        });
        return;
      }
      const data = parsed.data;
      if (data.body.length > settings.maxReplyLength) {
        res.status(400).json({
          error: `الحد الأقصى للرد هو ${settings.maxReplyLength} حرفاً`,
        });
        return;
      }

      if (data.website && data.website.trim().length > 0) {
        res.status(400).json({ error: 'تعذر إرسال الرد' });
        return;
      }
      if (typeof data.startedAt === 'number' && Date.now() - data.startedAt < 900) {
        res.status(400).json({ error: 'يرجى التمهل قليلاً قبل الإرسال' });
        return;
      }

      const ip = getClientIp(req);
      const actorHash = getActorHash(req);
      if (await isHashBanned(actorHash)) {
        res.status(403).json({ error: 'تم تقييد الإرسال مؤقتاً من هذا المتصفح' });
        return;
      }

      const turnstileOk = await verifyTurnstileToken(data.turnstileToken, ip);
      if (!turnstileOk) {
        res.status(400).json({ error: 'فشل التحقق الأمني' });
        return;
      }

      const rl = rateLimiter.check(`create_reply:${actorHash}`, 10, 60 * 60_000);
      if (!rl.allowed) {
        res.status(429).json({ error: 'بلغت الحد الأقصى للردود في الساعة.' });
        return;
      }

      const pii = detectPiiDoxxing(data.body);
      if (pii.flagged) {
        res.status(400).json({
          error: `لحماية الخصوصية، لا يُسمح بتضمين: ${pii.reasons.join('، ')}`,
        });
        return;
      }

      const wordRules = await db.select().from(blockedWords);
      if (checkBlockedWords(data.body, wordRules).blocked) {
        res.status(400).json({ error: 'يحتوي الرد على عبارات مخالفة لإرشادات المجتمع' });
        return;
      }

      const targetRows = await db
        .select({ id: messages.id })
        .from(messages)
        .where(and(eq(messages.shortCode, code), eq(messages.status, 'published')))
        .limit(1);

      const parentMsg = targetRows[0];
      if (!parentMsg) {
        res.status(404).json({ error: 'الرسالة غير موجودة أو غير متاحة' });
        return;
      }

      const status = settings.preModerationEnabled ? 'pending' : 'published';
      const createdReply = await db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(replies)
          .values({
            messageId: parentMsg.id,
            body: data.body,
            status,
            senderHash: actorHash,
          })
          .returning({
            id: replies.id,
            messageId: replies.messageId,
            body: replies.body,
            likesCount: replies.likesCount,
            createdAt: replies.createdAt,
            status: replies.status,
          });

        if (status === 'published') {
          await tx
            .update(messages)
            .set({
              repliesCount: sql`${messages.repliesCount} + 1`,
              updatedAt: new Date(),
            })
            .where(eq(messages.id, parentMsg.id));
        }

        return inserted;
      });

      res.status(201).json({
        reply: createdReply,
        pendingReview: status === 'pending',
      });
    } catch (error) {
      console.error('Error creating reply:', error);
      res.status(500).json({ error: 'حدث خطأ أثناء نشر الرد' });
    }
  });

  // Atomic Like toggle
  app.post('/api/likes/toggle', async (req, res) => {
    try {
      const targetType = req.body?.targetType === 'reply' ? 'reply' : 'message';
      const targetId = typeof req.body?.targetId === 'string' ? req.body.targetId.trim() : '';
      if (!/^[0-9a-f-]{36}$/i.test(targetId)) {
        res.status(400).json({ error: 'معرف غير صالح' });
        return;
      }

      const actorHash = getActorHash(req);
      const rl = rateLimiter.check(`like:${actorHash}`, 20, 60_000);
      if (!rl.allowed) {
        res.status(429).json({ error: 'إعجابات سريعة جداً، انتظر لحظة' });
        return;
      }

      const result = await db.transaction(async (tx) => {
        if (targetType === 'message') {
          const existing = await tx
            .select({ id: messageLikes.id })
            .from(messageLikes)
            .where(
              and(
                eq(messageLikes.targetId, targetId),
                eq(messageLikes.fingerprintHash, actorHash),
              ),
            );

          if (existing[0]) {
            await tx.delete(messageLikes).where(eq(messageLikes.id, existing[0].id));
            const [updated] = await tx
              .update(messages)
              .set({ likesCount: sql`GREATEST(0, ${messages.likesCount} - 1)` })
              .where(eq(messages.id, targetId))
              .returning({ likesCount: messages.likesCount });
            return { liked: false, likesCount: updated?.likesCount ?? 0 };
          } else {
            await tx.insert(messageLikes).values({ targetId, fingerprintHash: actorHash });
            const [updated] = await tx
              .update(messages)
              .set({ likesCount: sql`${messages.likesCount} + 1` })
              .where(eq(messages.id, targetId))
              .returning({ likesCount: messages.likesCount });
            return { liked: true, likesCount: updated?.likesCount ?? 1 };
          }
        } else {
          const existing = await tx
            .select({ id: replyLikes.id })
            .from(replyLikes)
            .where(
              and(
                eq(replyLikes.targetId, targetId),
                eq(replyLikes.fingerprintHash, actorHash),
              ),
            );

          if (existing[0]) {
            await tx.delete(replyLikes).where(eq(replyLikes.id, existing[0].id));
            const [updated] = await tx
              .update(replies)
              .set({ likesCount: sql`GREATEST(0, ${replies.likesCount} - 1)` })
              .where(eq(replies.id, targetId))
              .returning({ likesCount: replies.likesCount });
            return { liked: false, likesCount: updated?.likesCount ?? 0 };
          } else {
            await tx.insert(replyLikes).values({ targetId, fingerprintHash: actorHash });
            const [updated] = await tx
              .update(replies)
              .set({ likesCount: sql`${replies.likesCount} + 1` })
              .where(eq(replies.id, targetId))
              .returning({ likesCount: replies.likesCount });
            return { liked: true, likesCount: updated?.likesCount ?? 1 };
          }
        }
      });

      res.json(result);
    } catch (error) {
      console.error('Error toggling like:', error);
      res.status(500).json({ error: 'تعذر تحديث الإعجاب' });
    }
  });

  // Anonymous deduplicated reporting with auto-hide safety threshold
  app.post('/api/reports', async (req, res) => {
    try {
      const parsed = createReportSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'بيانات البلاغ غير مكتملة' });
        return;
      }

      const data = parsed.data;
      const ip = getClientIp(req);
      const actorHash = getActorHash(req);

      const turnstileOk = await verifyTurnstileToken(data.turnstileToken, ip);
      if (!turnstileOk) {
        res.status(400).json({ error: 'فشل التحقق الأمني' });
        return;
      }

      const rl = rateLimiter.check(`report:${actorHash}`, 5, 60 * 60_000);
      if (!rl.allowed) {
        res.status(429).json({ error: 'بلغت الحد الأقصى للبلاغات في الساعة' });
        return;
      }

      const settings = await getSiteSettings();
      const threshold = settings.autoHideReportThreshold;

      const outcome = await db.transaction(async (tx) => {
        try {
          await tx.insert(reports).values({
            targetType: data.targetType,
            targetId: data.targetId,
            reason: data.reason,
            note: data.note ?? null,
            reporterHash: actorHash,
            status: 'open',
          });
        } catch (err: unknown) {
          const code = (err as { code?: string })?.code;
          if (code === '23505') {
            return { alreadyReported: true, autoHidden: false };
          }
          throw err;
        }

        if (data.targetType === 'message') {
          const [updated] = await tx
            .update(messages)
            .set({
              reportsCount: sql`${messages.reportsCount} + 1`,
              status: sql`CASE WHEN ${messages.reportsCount} + 1 >= ${threshold} THEN 'under_review' ELSE ${messages.status} END`,
            })
            .where(eq(messages.id, data.targetId))
            .returning({ status: messages.status });
          return { alreadyReported: false, autoHidden: updated?.status === 'under_review' };
        } else {
          const [updated] = await tx
            .update(replies)
            .set({
              reportsCount: sql`${replies.reportsCount} + 1`,
              status: sql`CASE WHEN ${replies.reportsCount} + 1 >= ${threshold} THEN 'under_review' ELSE ${replies.status} END`,
            })
            .where(eq(replies.id, data.targetId))
            .returning({ status: replies.status });
          return { alreadyReported: false, autoHidden: updated?.status === 'under_review' };
        }
      });

      res.status(201).json(outcome);
    } catch (error) {
      console.error('Error submitting report:', error);
      res.status(500).json({ error: 'تعذر إرسال البلاغ' });
    }
  });

  // Dynamic OpenGraph SVG card generator for hezma.sa/[code]
  app.get('/api/og/:code', async (req, res) => {
    try {
      const code = req.params['code']?.trim() ?? '';
      let recipient = 'صديق مجهول';
      let snippet = 'رسالة مجهولة تنتظرك على حزمة';

      if (isValidShortCode(code)) {
        const rows = await db
          .select({
            recipientName: messages.recipientName,
            body: messages.body,
          })
          .from(messages)
          .where(and(eq(messages.shortCode, code), eq(messages.status, 'published')))
          .limit(1);
        if (rows[0]) {
          recipient = rows[0].recipientName;
          snippet = rows[0].body.slice(0, 88) + (rows[0].body.length > 88 ? '...' : '');
        }
      }

      const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FAF9F6"/>
      <stop offset="100%" stop-color="#F5ECEE"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="48" y="48" width="1104" height="534" rx="28" fill="#FFFFFF" stroke="#EAE4E0" stroke-width="2"/>
  <rect x="88" y="88" width="136" height="44" rx="10" fill="#791C2E"/>
  <text x="156" y="117" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="22" font-weight="700">حزمة</text>
  <text x="1112" y="118" text-anchor="end" fill="#6B5E62" font-family="monospace" font-size="22">hezma.sa/${escapeXml(code)}</text>
  <text x="1112" y="250" text-anchor="end" fill="#791C2E" font-family="sans-serif" font-size="30" font-weight="600">رسالة إلى: ${escapeXml(recipient)}</text>
  <text x="1112" y="340" text-anchor="end" fill="#1A1416" font-family="sans-serif" font-size="36" font-weight="500">${escapeXml(snippet)}</text>
  <line x1="88" y1="490" x2="1112" y2="490" stroke="#EAE4E0" stroke-width="1.5"/>
  <text x="1112" y="538" text-anchor="end" fill="#6B5E62" font-family="sans-serif" font-size="22">منصة حزمة للرسائل المجهولة · ابحث باسمك</text>
</svg>`;

      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(svg);
    } catch (error) {
      console.error('Error generating OG SVG:', error);
      res.status(500).end();
    }
  });

  // SEO & PWA Manifest
  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${process.env['APP_URL'] || 'https://hezma.sa'}/sitemap.xml\n`,
    );
  });

  app.get('/sitemap.xml', async (_req, res) => {
    const baseUrl = (process.env['APP_URL'] || 'https://hezma.sa').replace(/\/$/, '');
    const staticPages = ['', '/send', '/about', '/terms', '/privacy', '/guidelines'];
    const urls = staticPages
      .map((p) => `<url><loc>${baseUrl}${p}</loc><changefreq>daily</changefreq></url>`)
      .join('');
    res.type('application/xml').send(
      `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`,
    );
  });

  app.get('/manifest.webmanifest', (_req, res) => {
    res.type('application/manifest+json').json({
      name: 'حزمة | Hezma',
      short_name: 'حزمة',
      description: 'منصة عربية أنيقة للرسائل المجهولة الموجهة بالاسم',
      start_url: '/',
      display: 'standalone',
      background_color: '#FFFFFF',
      theme_color: '#791C2E',
      lang: 'ar',
      dir: 'rtl',
    });
  });

  // --- Admin Route Slug Check (Constant-time comparison) ---
  app.get('/api/admin/route-check/:slug', (req, res) => {
    const provided = req.params['slug'] ?? '';
    const expected = getAdminSlug();
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    if (!valid) {
      res.status(404).json({ valid: false });
      return;
    }
    res.json({ valid: true });
  });

  // --- Protected Admin Session & TOTP 2FA Routes ---
  app.get('/api/admin/session', requireAdminAuth, (req: AuthRequest, res) => {
    const totpToken = req.headers['x-admin-totp-session'];
    const headerValue = Array.isArray(totpToken) ? totpToken[0] : totpToken;
    const totpVerified =
      Boolean(req.dbUser?.totpEnabled) &&
      verifyTotpSessionToken(headerValue, req.user!.uid);

    res.json({
      email: req.dbUser!.email,
      role: req.dbUser!.role,
      totpEnabled: req.dbUser!.totpEnabled,
      totpVerified,
    });
  });

  app.post('/api/admin/totp/setup', requireAdminAuth, async (req: AuthRequest, res) => {
    try {
      if (req.dbUser!.totpEnabled) {
        res.status(400).json({ error: 'المصادقة الثنائية مفعّلة مسبقاً لهذا الحساب' });
        return;
      }
      const secret = generateTotpSecret();
      const encrypted = encryptSecret(secret);
      await db
        .update(users)
        .set({ totpSecretEncrypted: encrypted })
        .where(eq(users.id, req.dbUser!.id));

      res.json({
        secret,
        otpauthUri: buildOtpAuthUri(req.dbUser!.email, secret),
      });
    } catch (error) {
      console.error('TOTP setup failed:', error);
      res.status(500).json({ error: 'تعذر إعداد رمز التحقق الثنائي' });
    }
  });

  app.post('/api/admin/totp/verify', requireAdminAuth, async (req: AuthRequest, res) => {
    try {
      const rl = rateLimiter.check(`totp:${req.user!.uid}`, 10, 15 * 60_000);
      if (!rl.allowed) {
        res.status(429).json({
          error: `تم تجاوز عدد محاولات التحقق. حاول بعد ${rl.retryAfterSeconds} ثانية.`,
        });
        return;
      }

      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      if (!req.dbUser?.totpSecretEncrypted) {
        res.status(400).json({ error: 'يرجى تهيئة المصادقة الثنائية أولاً' });
        return;
      }

      const secret = decryptSecret(req.dbUser.totpSecretEncrypted);
      if (!verifyTotpCode(secret, code)) {
        res.status(400).json({ error: 'رمز التحقق غير صحيح أو منتهي الصلاحية' });
        return;
      }

      if (!req.dbUser.totpEnabled) {
        await db.update(users).set({ totpEnabled: true }).where(eq(users.id, req.dbUser.id));
        await logAdminAction(req.user!.uid, 'enable_totp_2fa', 'admin_user', req.user!.uid);
      }

      const totpSessionToken = signTotpSessionToken(req.user!.uid);
      res.json({ totpSessionToken, expiresInMinutes: 30 });
    } catch (error) {
      console.error('TOTP verify failed:', error);
      res.status(500).json({ error: 'تعذر التحقق من الرمز' });
    }
  });

  // --- Protected Admin Analytics & Moderation APIs ---
  app.get('/api/admin/analytics', requireAdminAuth, requireAdminTotp, async (_req, res) => {
    try {
      const [msgTotal] = await db.select({ value: count() }).from(messages);
      const [replyTotal] = await db.select({ value: count() }).from(replies);
      const [pendingMsgs] = await db
        .select({ value: count() })
        .from(messages)
        .where(inArray(messages.status, ['pending', 'under_review']));
      const [openReports] = await db
        .select({ value: count() })
        .from(reports)
        .where(eq(reports.status, 'open'));

      const startOfToday = new Date();
      startOfToday.setUTCHours(0, 0, 0, 0);
      const [todayMsgs] = await db
        .select({ value: count() })
        .from(messages)
        .where(gt(messages.createdAt, startOfToday));

      // 7-day trend
      const sevenDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
      sevenDaysAgo.setUTCHours(0, 0, 0, 0);
      const dailyRows = await db
        .select({
          day: sql<string>`TO_CHAR(${messages.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
          count: count(),
        })
        .from(messages)
        .where(gt(messages.createdAt, sevenDaysAgo))
        .groupBy(sql`TO_CHAR(${messages.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`)
        .orderBy(sql`TO_CHAR(${messages.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`);

      res.json({
        totalMessages: Number(msgTotal?.value ?? 0),
        totalReplies: Number(replyTotal?.value ?? 0),
        pendingReviewCount: Number(pendingMsgs?.value ?? 0),
        openReportsCount: Number(openReports?.value ?? 0),
        todayMessagesCount: Number(todayMsgs?.value ?? 0),
        dailyTrend: dailyRows.map((d) => ({ day: d.day, count: Number(d.count) })),
      });
    } catch (error) {
      console.error('Admin analytics error:', error);
      res.status(500).json({ error: 'تعذر تحميل الإحصائيات' });
    }
  });

  app.get('/api/admin/messages', requireAdminAuth, requireAdminTotp, async (req, res) => {
    try {
      const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
      const status = typeof req.query['status'] === 'string' ? req.query['status'].trim() : 'all';

      const conditions = [];
      if (status !== 'all') {
        conditions.push(eq(messages.status, status));
      }
      if (q) {
        // Admin CAN search across recipientName, body, and shortCode
        conditions.push(
          or(
            ilike(messages.recipientName, `%${q}%`),
            ilike(messages.body, `%${q}%`),
            ilike(messages.shortCode, `%${q}%`),
          ),
        );
      }

      const rows = await db
        .select()
        .from(messages)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(messages.createdAt))
        .limit(100);

      const msgIds = rows.map((r) => r.id);
      const replyList =
        msgIds.length > 0
          ? await db
              .select()
              .from(replies)
              .where(inArray(replies.messageId, msgIds))
              .orderBy(desc(replies.createdAt))
          : [];

      res.json({ messages: rows, replies: replyList });
    } catch (error) {
      console.error('Admin messages error:', error);
      res.status(500).json({ error: 'تعذر جلب الرسائل' });
    }
  });

  app.patch('/api/admin/messages/:id', requireAdminAuth, requireAdminTotp, async (req: AuthRequest, res) => {
    try {
      const id = req.params['id'] ?? '';
      const updates: Record<string, unknown> = {
        updatedAt: new Date(),
        editedByAdminAt: new Date(),
      };

      if (typeof req.body?.recipientName === 'string') {
        const cleanName = sanitizeTextInput(req.body.recipientName, 0);
        if (cleanName.length >= 2 && cleanName.length <= 50) {
          updates['recipientName'] = cleanName;
          updates['recipientNameNormalized'] = normalizeName(cleanName);
        }
      }
      if (typeof req.body?.body === 'string') {
        const cleanBody = sanitizeTextInput(req.body.body, 2);
        if (cleanBody.length >= 2) {
          updates['body'] = cleanBody;
        }
      }
      if (
        typeof req.body?.status === 'string' &&
        ['published', 'pending', 'under_review', 'hidden', 'deleted'].includes(req.body.status)
      ) {
        updates['status'] = req.body.status;
      }
      if (typeof req.body?.isPinned === 'boolean') {
        updates['isPinned'] = req.body.isPinned;
      }
      if (
        typeof req.body?.cardStyle === 'string' &&
        ['default', 'classic', 'dark'].includes(req.body.cardStyle)
      ) {
        updates['cardStyle'] = req.body.cardStyle;
      }

      const [updated] = await db
        .update(messages)
        .set(updates)
        .where(eq(messages.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'الرسالة غير موجودة' });
        return;
      }

      await logAdminAction(req.user!.uid, 'edit_message', 'message', id, {
        status: updated.status,
        isPinned: updated.isPinned,
      });

      res.json({ message: updated });
    } catch (error) {
      console.error('Admin patch message error:', error);
      res.status(500).json({ error: 'تعذر تحديث الرسالة' });
    }
  });

  app.delete('/api/admin/messages/:id', requireAdminAuth, requireAdminTotp, async (req: AuthRequest, res) => {
    try {
      const id = req.params['id'] ?? '';
      const hard = req.query['hard'] === 'true';

      if (hard) {
        await db.delete(messages).where(eq(messages.id, id));
        await logAdminAction(req.user!.uid, 'hard_delete_message', 'message', id);
      } else {
        await db
          .update(messages)
          .set({ status: 'deleted', updatedAt: new Date(), editedByAdminAt: new Date() })
          .where(eq(messages.id, id));
        await logAdminAction(req.user!.uid, 'soft_delete_message', 'message', id);
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin delete message error:', error);
      res.status(500).json({ error: 'تعذر حذف الرسالة' });
    }
  });

  app.post('/api/admin/messages/bulk', requireAdminAuth, requireAdminTotp, async (req: AuthRequest, res) => {
    try {
      const ids = Array.isArray(req.body?.ids)
        ? req.body.ids.filter((x: unknown): x is string => typeof x === 'string')
        : [];
      const action = typeof req.body?.action === 'string' ? req.body.action : '';

      if (ids.length === 0) {
        res.status(400).json({ error: 'لم يتم تحديد أي رسائل' });
        return;
      }

      if (action === 'hard_delete') {
        await db.delete(messages).where(inArray(messages.id, ids));
      } else if (['published', 'hidden', 'deleted', 'under_review'].includes(action)) {
        await db
          .update(messages)
          .set({ status: action, updatedAt: new Date(), editedByAdminAt: new Date() })
          .where(inArray(messages.id, ids));
      } else {
        res.status(400).json({ error: 'إجراء جماعي غير صالح' });
        return;
      }

      await logAdminAction(req.user!.uid, `bulk_${action}`, 'message_batch', ids.join(','), {
        count: ids.length,
      });

      res.json({ ok: true, count: ids.length });
    } catch (error) {
      console.error('Admin bulk action error:', error);
      res.status(500).json({ error: 'تعذر تنفيذ الإجراء الجماعي' });
    }
  });

  app.patch('/api/admin/replies/:id', requireAdminAuth, requireAdminTotp, async (req: AuthRequest, res) => {
    try {
      const id = req.params['id'] ?? '';
      const updates: Record<string, unknown> = { editedByAdminAt: new Date() };
      if (typeof req.body?.body === 'string') {
        updates['body'] = sanitizeTextInput(req.body.body, 2);
      }
      if (
        typeof req.body?.status === 'string' &&
        ['published', 'pending', 'under_review', 'hidden', 'deleted'].includes(req.body.status)
      ) {
        updates['status'] = req.body.status;
      }

      const [updated] = await db.update(replies).set(updates).where(eq(replies.id, id)).returning();
      if (!updated) {
        res.status(404).json({ error: 'الرد غير موجود' });
        return;
      }

      await logAdminAction(req.user!.uid, 'edit_reply', 'reply', id, { status: updated.status });
      res.json({ reply: updated });
    } catch (error) {
      console.error('Admin patch reply error:', error);
      res.status(500).json({ error: 'تعذر تحديث الرد' });
    }
  });

  app.delete('/api/admin/replies/:id', requireAdminAuth, requireAdminTotp, async (req: AuthRequest, res) => {
    try {
      const id = req.params['id'] ?? '';
      const [existing] = await db.select().from(replies).where(eq(replies.id, id));
      if (!existing) {
        res.status(404).json({ error: 'الرد غير موجود' });
        return;
      }
      await db.transaction(async (tx) => {
        await tx.delete(replies).where(eq(replies.id, id));
        if (existing.status === 'published') {
          await tx
            .update(messages)
            .set({ repliesCount: sql`GREATEST(0, ${messages.repliesCount} - 1)` })
            .where(eq(messages.id, existing.messageId));
        }
      });
      await logAdminAction(req.user!.uid, 'delete_reply', 'reply', id);
      res.json({ ok: true });
    } catch (error) {
      console.error('Admin delete reply error:', error);
      res.status(500).json({ error: 'تعذر حذف الرد' });
    }
  });

  app.get('/api/admin/reports', requireAdminAuth, requireAdminTotp, async (_req, res) => {
    try {
      const allReports = await db.select().from(reports).orderBy(desc(reports.createdAt)).limit(200);
      const msgIds = Array.from(
        new Set(allReports.filter((r) => r.targetType === 'message').map((r) => r.targetId)),
      );
      const replyIds = Array.from(
        new Set(allReports.filter((r) => r.targetType === 'reply').map((r) => r.targetId)),
      );

      const targetMessages =
        msgIds.length > 0 ? await db.select().from(messages).where(inArray(messages.id, msgIds)) : [];
      const targetReplies =
        replyIds.length > 0 ? await db.select().from(replies).where(inArray(replies.id, replyIds)) : [];

      res.json({
        reports: allReports,
        targetMessages,
        targetReplies,
      });
    } catch (error) {
      console.error('Admin reports error:', error);
      res.status(500).json({ error: 'تعذر تحميل البلاغات' });
    }
  });

  app.post('/api/admin/reports/:id/resolve', requireAdminAuth, requireAdminTotp, async (req: AuthRequest, res) => {
    try {
      const reportId = req.params['id'] ?? '';
      const action = typeof req.body?.action === 'string' ? req.body.action : '';

      const [rep] = await db.select().from(reports).where(eq(reports.id, reportId));
      if (!rep) {
        res.status(404).json({ error: 'البلاغ غير موجود' });
        return;
      }

      let senderHashToBan: string | null = null;
      if (rep.targetType === 'message') {
        const [m] = await db.select().from(messages).where(eq(messages.id, rep.targetId));
        senderHashToBan = m?.senderHash ?? null;
      } else {
        const [r] = await db.select().from(replies).where(eq(replies.id, rep.targetId));
        senderHashToBan = r?.senderHash ?? null;
      }

      await db.transaction(async (tx) => {
        if (action === 'dismiss_restore') {
          await tx
            .update(reports)
            .set({ status: 'dismissed' })
            .where(and(eq(reports.targetType, rep.targetType), eq(reports.targetId, rep.targetId)));

          if (rep.targetType === 'message') {
            await tx
              .update(messages)
              .set({ status: 'published', reportsCount: 0, editedByAdminAt: new Date() })
              .where(eq(messages.id, rep.targetId));
          } else {
            await tx
              .update(replies)
              .set({ status: 'published', reportsCount: 0, editedByAdminAt: new Date() })
              .where(eq(replies.id, rep.targetId));
          }
        } else if (action === 'hide' || action === 'delete' || action === 'ban_sender') {
          await tx
            .update(reports)
            .set({ status: 'resolved' })
            .where(and(eq(reports.targetType, rep.targetType), eq(reports.targetId, rep.targetId)));

          const nextStatus = action === 'delete' ? 'deleted' : 'hidden';
          if (rep.targetType === 'message') {
            await tx
              .update(messages)
              .set({ status: nextStatus, editedByAdminAt: new Date() })
              .where(eq(messages.id, rep.targetId));
          } else {
            await tx
              .update(replies)
              .set({ status: nextStatus, editedByAdminAt: new Date() })
              .where(eq(replies.id, rep.targetId));
          }

          if (action === 'ban_sender' && senderHashToBan && senderHashToBan !== 'seed-initial-editorial') {
            await tx
              .insert(bannedHashes)
              .values({
                hash: senderHashToBan,
                reason: `حظر بسبب بلاغ (${rep.reason})`,
                expiresAt: null,
              })
              .onConflictDoNothing();
          }
        }
      });

      await logAdminAction(req.user!.uid, `resolve_report_${action}`, rep.targetType, rep.targetId, {
        reportId,
      });

      res.json({ ok: true });
    } catch (error) {
      console.error('Resolve report error:', error);
      res.status(500).json({ error: 'تعذر معالجة البلاغ' });
    }
  });

  app.get('/api/admin/moderation', requireAdminAuth, requireAdminTotp, async (_req, res) => {
    try {
      const settings = await getSiteSettings();
      const words = await db.select().from(blockedWords).orderBy(desc(blockedWords.id));
      const bans = await db.select().from(bannedHashes).orderBy(desc(bannedHashes.createdAt));
      const logs = await db
        .select()
        .from(adminAuditLogs)
        .orderBy(desc(adminAuditLogs.createdAt))
        .limit(100);
      res.json({ settings, blockedWords: words, bannedHashes: bans, auditLogs: logs });
    } catch (error) {
      console.error('Admin moderation fetch error:', error);
      res.status(500).json({ error: 'تعذر تحميل إعدادات الرقابة' });
    }
  });

  app.put('/api/admin/settings', requireAdminAuth, requireAdminTotp, async (req: AuthRequest, res) => {
    try {
      const [updated] = await db
        .update(siteSettings)
        .set({
          preModerationEnabled: Boolean(req.body?.preModerationEnabled),
          autoHideReportThreshold: Math.max(
            1,
            Math.min(50, Number(req.body?.autoHideReportThreshold ?? 5)),
          ),
          showTrendingNames: Boolean(req.body?.showTrendingNames),
          submissionsEnabled: Boolean(req.body?.submissionsEnabled),
          maxMessageLength: Math.max(100, Math.min(1200, Number(req.body?.maxMessageLength ?? 600))),
          maxReplyLength: Math.max(50, Math.min(600, Number(req.body?.maxReplyLength ?? 400))),
          updatedAt: new Date(),
        })
        .where(eq(siteSettings.id, 1))
        .returning();

      await logAdminAction(req.user!.uid, 'update_site_settings', 'site_settings', '1', updated);
      res.json({ settings: updated });
    } catch (error) {
      console.error('Admin update settings error:', error);
      res.status(500).json({ error: 'تعذر حفظ الإعدادات' });
    }
  });

  app.post('/api/admin/blocked-words', requireAdminAuth, requireAdminTotp, async (req: AuthRequest, res) => {
    try {
      const term = sanitizeTextInput(String(req.body?.term ?? ''), 0);
      const matchType = ['exact', 'contains', 'regex'].includes(req.body?.matchType)
        ? req.body.matchType
        : 'contains';
      if (!term) {
        res.status(400).json({ error: 'يرجى إدخال الكلمة المحظورة' });
        return;
      }
      const [created] = await db
        .insert(blockedWords)
        .values({
          term,
          normalizedTerm: normalizeForModeration(term),
          matchType,
        })
        .returning();

      await logAdminAction(req.user!.uid, 'add_blocked_word', 'blocked_word', String(created.id), {
        term,
        matchType,
      });
      res.status(201).json({ word: created });
    } catch (error) {
      console.error('Add blocked word error:', error);
      res.status(500).json({ error: 'تعذر إضافة الكلمة' });
    }
  });

  app.delete('/api/admin/blocked-words/:id', requireAdminAuth, requireAdminTotp, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      await db.delete(blockedWords).where(eq(blockedWords.id, id));
      await logAdminAction(req.user!.uid, 'remove_blocked_word', 'blocked_word', String(id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete blocked word error:', error);
      res.status(500).json({ error: 'تعذر حذف الكلمة' });
    }
  });

  app.post('/api/admin/banned-hashes', requireAdminAuth, requireAdminTotp, async (req: AuthRequest, res) => {
    try {
      const hash = String(req.body?.hash ?? '').trim();
      const reason = sanitizeTextInput(String(req.body?.reason ?? 'مخالفة إرشادات المجتمع'), 0);
      const hours = Number(req.body?.hours ?? 0);
      if (!hash) {
        res.status(400).json({ error: 'يرجى إدخال التوقيع المطلوب حظره' });
        return;
      }
      const expiresAt = hours > 0 ? new Date(Date.now() + hours * 60 * 60 * 1000) : null;
      const [created] = await db
        .insert(bannedHashes)
        .values({ hash, reason, expiresAt })
        .onConflictDoUpdate({
          target: bannedHashes.hash,
          set: { reason, expiresAt },
        })
        .returning();

      await logAdminAction(req.user!.uid, 'ban_hash', 'banned_hash', String(created.id), {
        reason,
      });
      res.status(201).json({ ban: created });
    } catch (error) {
      console.error('Ban hash error:', error);
      res.status(500).json({ error: 'تعذر إضافة الحظر' });
    }
  });

  app.delete('/api/admin/banned-hashes/:id', requireAdminAuth, requireAdminTotp, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      await db.delete(bannedHashes).where(eq(bannedHashes.id, id));
      await logAdminAction(req.user!.uid, 'unban_hash', 'banned_hash', String(id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Unban hash error:', error);
      res.status(500).json({ error: 'تعذر فك الحظر' });
    }
  });

  app.get('/api/admin/export', requireAdminAuth, requireAdminTotp, async (req: AuthRequest, res) => {
    try {
      const format = req.query['format'] === 'csv' ? 'csv' : 'json';
      const allMessages = await db.select().from(messages).orderBy(desc(messages.createdAt));
      const allReports = await db.select().from(reports).orderBy(desc(reports.createdAt));

      await logAdminAction(req.user!.uid, 'export_data', 'system', format);

      if (format === 'csv') {
        const header = 'id,short_code,recipient_name,body,status,likes_count,replies_count,reports_count,created_at';
        const lines = allMessages.map((m) =>
          [
            escapeCsvCell(m.id),
            escapeCsvCell(m.shortCode),
            escapeCsvCell(m.recipientName),
            escapeCsvCell(m.body),
            escapeCsvCell(m.status),
            m.likesCount,
            m.repliesCount,
            m.reportsCount,
            escapeCsvCell(m.createdAt.toISOString()),
          ].join(','),
        );
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="hezma-export.csv"');
        res.send(`\uFEFF${header}\n${lines.join('\n')}`);
        return;
      }

      res.setHeader('Content-Disposition', 'attachment; filename="hezma-export.json"');
      res.json({ exportedAt: new Date().toISOString(), messages: allMessages, reports: allReports });
    } catch (error) {
      console.error('Admin export error:', error);
      res.status(500).json({ error: 'تعذر تصدير البيانات' });
    }
  });

  // --- Frontend Serving (Vite Dev Middleware or Static Production Dist) ---
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));

    app.get('*', async (req, res) => {
      try {
        const indexPath = path.join(distDir, 'index.html');
        let html = fs.readFileSync(indexPath, 'utf8');

        // Dynamic OG meta injection for short code routes
        const slug = req.path.replace(/^\/+|\/+$/g, '');
        if (isValidShortCode(slug)) {
          const rows = await db
            .select({ recipientName: messages.recipientName, body: messages.body })
            .from(messages)
            .where(and(eq(messages.shortCode, slug), eq(messages.status, 'published')))
            .limit(1);
          if (rows[0]) {
            const title = `رسالة إلى: ${escapeXml(rows[0].recipientName)} — حزمة | Hezma`;
            const desc = escapeXml(rows[0].body.slice(0, 120));
            const baseUrl = (process.env['APP_URL'] || 'https://hezma.sa').replace(/\/$/, '');
            html = html
              .replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
              .replace(
                /<meta property="og:title" content=".*?" \/>/,
                `<meta property="og:title" content="${title}" />`,
              )
              .replace(
                /<meta property="og:description" content=".*?" \/>/,
                `<meta property="og:description" content="${desc}" />`,
              )
              .replace(
                /<meta name="twitter:card" content=".*?" \/>/,
                `<meta name="twitter:card" content="summary_large_image" /><meta property="og:image" content="${baseUrl}/api/og/${slug}" />`,
              );
          }
        }
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
      } catch (err) {
        console.error('SSR fallback error:', err);
        res.status(500).send('Internal Server Error');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hezma server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
