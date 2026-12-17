import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { verifyFirebaseIdToken, type VerifiedFirebaseToken } from '../server/firebase-jwt';
import { getHashSecret } from '../server/security';

export interface AuthRequest extends Request {
  user?: VerifiedFirebaseToken;
  adminEmail?: string;
}

function getFirebaseProjectId(): string {
  return (
    process.env['FIREBASE_PROJECT_ID']?.trim() ||
    process.env['VITE_FIREBASE_PROJECT_ID']?.trim() ||
    'gen-lang-client-0077585102'
  );
}

function getAllowlistedEmails(): Set<string> {
  const raw = process.env['ADMIN_ALLOWLIST_EMAILS'] ?? 'zeode8363@gmail.com';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().replace(/^["']|["']$/g, '').toLowerCase())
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
    const decoded = await verifyFirebaseIdToken(token, getFirebaseProjectId());
    const email = (decoded.email ?? '').toLowerCase();
    const allowlist = getAllowlistedEmails();

    if (!decoded.email_verified || !email || !allowlist.has(email)) {
      res.status(403).json({ error: 'صلاحيات الإدارة مطلوبة للوصول إلى هذه اللوحة' });
      return;
    }

    req.user = decoded;
    req.adminEmail = decoded.email ?? email;
    next();
  } catch (error) {
    console.error('Admin auth verification failed:', error);
    res.status(401).json({ error: 'انتهت جلسة الدخول أو الرمز غير صالح' });
  }
};
