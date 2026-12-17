import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { getHashSecret } from '../server/security.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: typeof users.$inferSelect;
}

function getAllowlistedEmails(): Set<string> {
  const raw = process.env['ADMIN_ALLOWLIST_EMAILS'] ?? '';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function signTotpSessionToken(uid: string, ttlMs = 30 * 60 * 1000): string {
  const exp = Date.now() + ttlMs;
  const payload = `${uid}.${exp}`;
  const sig = crypto.createHmac('sha256', getHashSecret()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifyTotpSessionToken(token: string | undefined, expectedUid: string): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [uid, expStr, sig] = parts;
  if (uid !== expectedUid) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const expectedSig = crypto
    .createHmac('sha256', getHashSecret())
    .update(`${uid}.${expStr}`)
    .digest('hex');
  if (sig.length !== expectedSig.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig));
}

export const requireAdminAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'غير مصرح: يرجى تسجيل الدخول' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'غير مصرح: رمز دخول مفقود' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;

    const email = (decoded.email ?? '').toLowerCase();
    const allowlist = getAllowlistedEmails();

    const existingRows = await db.select().from(users).where(eq(users.uid, decoded.uid));
    let dbUser = existingRows[0];

    if (!dbUser) {
      // Check if any admin already exists in the system
      const existingAdmins = await db.select({ id: users.id }).from(users).where(eq(users.role, 'admin'));
      const isAllowlisted = allowlist.size > 0 ? allowlist.has(email) : existingAdmins.length === 0;
      const role = isAllowlisted ? 'admin' : 'user';
      const inserted = await db
        .insert(users)
        .values({ uid: decoded.uid, email: decoded.email ?? '', role })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email: decoded.email ?? '' },
        })
        .returning();
      dbUser = inserted[0];
    } else if (allowlist.size > 0 && allowlist.has(email) && dbUser.role !== 'admin') {
      const updated = await db
        .update(users)
        .set({ role: 'admin' })
        .where(eq(users.uid, decoded.uid))
        .returning();
      dbUser = updated[0];
    }

    if (!dbUser || dbUser.role !== 'admin') {
      res.status(403).json({ error: 'صلاحيات الإدارة مطلوبة للوصول إلى هذه اللوحة' });
      return;
    }

    req.dbUser = dbUser;
    next();
  } catch (error) {
    console.error('Admin auth verification failed:', error);
    res.status(401).json({ error: 'انتهت جلسة الدخول أو الرمز غير صالح' });
  }
};

export const requireAdminTotp = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.dbUser || !req.user) {
    res.status(401).json({ error: 'غير مصرح' });
    return;
  }
  const totpToken = req.headers['x-admin-totp-session'];
  const headerValue = Array.isArray(totpToken) ? totpToken[0] : totpToken;
  if (!req.dbUser.totpEnabled || !verifyTotpSessionToken(headerValue, req.user.uid)) {
    res.status(403).json({
      error: 'التحقق الثنائي (2FA) مطلوب للمتابعة',
      code: 'TOTP_REQUIRED',
    });
    return;
  }
  next();
};
