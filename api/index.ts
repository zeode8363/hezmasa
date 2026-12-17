import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import express, { type Request, type Response, type NextFunction } from 'express';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const FIREBASE_PROJECT_ID =
  process.env['FIREBASE_PROJECT_ID']?.trim() ||
  process.env['VITE_FIREBASE_PROJECT_ID']?.trim() ||
  'gen-lang-client-0077585102';
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

interface VerifiedToken {
  uid: string;
  email?: string;
  email_verified?: boolean;
}

interface AdminReq extends Request {
  user?: VerifiedToken;
  adminEmail?: string;
}

let certCache: { certs: Record<string, string>; expiresAt: number } | null = null;
let ephemeralSecret: string | null = null;
const rateStore = new Map<string, number[]>();

function getHashSecret(): string {
  const configured = process.env['HASH_SECRET'];
  if (configured && configured.trim().length >= 16) {
    return configured.trim();
  }
  if (!ephemeralSecret) {
    ephemeralSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralSecret;
}

function getAdminSlug(): string {
  const configured = process.env['ADMIN_ROUTE_SLUG']?.trim();
  return configured && configured.length >= 4 ? configured : 'ops-hezma';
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

function checkRateLimit(key: string, maxRequests: number, windowMs: number) {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (rateStore.get(key) ?? []).filter((ts) => ts > cutoff);
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] ?? now;
    rateStore.set(key, timestamps);
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
    };
  }
  timestamps.push(now);
  rateStore.set(key, timestamps);
  return { allowed: true, retryAfterSeconds: 0 };
}

function decodeBase64Url(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

async function fetchGoogleCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) throw new Error(`Failed to fetch Firebase public keys (${res.status})`);
  const certs = (await res.json()) as Record<string, string>;
  const cc = res.headers.get('cache-control') || '';
  const match = cc.match(/max-age=(\d+)/i);
  const maxAge = match ? Number(match[1]) : 3600;
  certCache = { certs, expiresAt: now + Math.max(60, maxAge) * 1000 };
  return certs;
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedToken> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed JWT');
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(decodeBase64Url(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Invalid JWT header');

  const payload = JSON.parse(decodeBase64Url(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) throw new Error('Token expired');
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) throw new Error('Invalid iat');
  if (payload.aud !== FIREBASE_PROJECT_ID) throw new Error('Audience mismatch');
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Issuer mismatch');
  }
  if (typeof payload.sub !== 'string' || !payload.sub) throw new Error('Invalid sub');

  let certs = await fetchGoogleCerts(false);
  let pem = certs[header.kid];
  if (!pem) {
    certs = await fetchGoogleCerts(true);
    pem = certs[header.kid];
  }
  if (!pem) throw new Error('Key not found');

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  if (!verifier.verify(pem, decodeBase64Url(sigB64))) {
    throw new Error('Invalid signature');
  }

  return {
    uid: payload.sub,
    email: payload.email,
    email_verified: payload.email_verified,
  };
}

function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateTotpCode(secret: string, counter: number): string {
  const key = base32Decode(secret);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

function verifyTotpCode(secret: string, code: string): boolean {
  const digits = code
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\s+/g, '');
  if (!/^\d{6}$/.test(digits)) return false;
  const counter = Math.floor(Date.now() / 1000 / 30);
  for (let delta = -1; delta <= 1; delta++) {
    const expected = generateTotpCode(secret, counter + delta);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(digits))) {
      return true;
    }
  }
  return false;
}

function encryptSecret(plaintext: string): string {
  const key = crypto.createHash('sha256').update(getHashSecret()).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptSecret(payload: string): string {
  const [ivHex, tagHex, dataHex] = payload.split(':');
  if (!ivHex || !tagHex || !dataHex) throw new Error('Invalid encrypted secret');
  const key = crypto.createHash('sha256').update(getHashSecret()).digest();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

function signTotpSessionToken(uid: string): string {
  const exp = Date.now() + 30 * 60 * 1000;
  const payload = `${uid}.${exp}`;
  const sig = crypto.createHmac('sha256', getHashSecret()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifyTotpSessionToken(token: string | undefined, expectedUid: string): boolean {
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

async function requireAdminAuth(req: AdminReq, res: Response, next: NextFunction) {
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
    const decoded = await verifyFirebaseIdToken(token);
    const email = (decoded.email ?? '').toLowerCase();
    const allowlist = getAllowlistedEmails();
    if (!decoded.email_verified || !email || !allowlist.has(email)) {
      res.status(403).json({ error: 'صلاحيات الإدارة مطلوبة للوصول إلى هذه اللوحة' });
      return;
    }
    req.user = decoded;
    req.adminEmail = decoded.email ?? email;
    next();
  } catch (err) {
    console.error('Vercel admin auth check failed:', err);
    res.status(401).json({ error: 'انتهت جلسة الدخول أو الرمز غير صالح' });
  }
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, database: 'firebase-firestore', runtime: 'vercel-serverless' });
});

app.post('/api/security/preflight', async (req, res) => {
  const xff = req.headers['x-forwarded-for'];
  const ip =
    (typeof req.headers['cf-connecting-ip'] === 'string' && req.headers['cf-connecting-ip'].trim()) ||
    (typeof xff === 'string' ? xff.split(',')[0]?.trim() : '') ||
    req.ip ||
    '0.0.0.0';
  const ua = req.headers['user-agent'] || 'unknown';
  const day = new Date().toISOString().slice(0, 10);
  const actorHash = crypto
    .createHmac('sha256', getHashSecret())
    .update(`${ip}|${ua}|${day}`)
    .digest('hex');

  const action = typeof req.body?.action === 'string' ? req.body.action : 'submit';
  const maxPerHour = action === 'create_message' ? 12 : action === 'create_reply' ? 20 : 15;
  const rl = checkRateLimit(`${action}:${actorHash}`, maxPerHour, 60 * 60_000);
  if (!rl.allowed) {
    res.status(429).json({
      error: `تم تجاوز الحد المؤقت للإرسال. حاول مجدداً بعد ${rl.retryAfterSeconds} ثانية.`,
    });
    return;
  }

  const secret = process.env['TURNSTILE_SECRET_KEY']?.trim();
  if (secret) {
    const token = typeof req.body?.turnstileToken === 'string' ? req.body.turnstileToken.trim() : '';
    if (!token) {
      res.status(400).json({ error: 'فشل التحقق الأمني، يرجى المحاولة مرة أخرى' });
      return;
    }
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', token);
    form.set('remoteip', ip);
    const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
    });
    const data = (await verifyRes.json().catch(() => ({}))) as { success?: boolean };
    if (!verifyRes.ok || !data.success) {
      res.status(400).json({ error: 'فشل التحقق الأمني، يرجى المحاولة مرة أخرى' });
      return;
    }
  }

  res.json({ ok: true });
});

app.get('/api/og/:code', (req, res) => {
  const code = (req.params['code'] ?? '').trim();
  const safeCode = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz]{6,10}$/.test(code)
    ? code
    : '';
  const label = safeCode ? `hezma.sa/${safeCode}` : 'hezma.sa';
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <rect width="1200" height="630" fill="#FAF9F6"/>
  <rect x="48" y="48" width="1104" height="534" rx="28" fill="#FFFFFF" stroke="#EAE4E0" stroke-width="2"/>
  <rect x="88" y="88" width="136" height="44" rx="10" fill="#791C2E"/>
  <text x="156" y="117" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="22" font-weight="700">حزمة</text>
  <text x="1112" y="118" text-anchor="end" fill="#6B5E62" font-family="monospace" font-size="22">${label}</text>
  <text x="1112" y="275" text-anchor="end" fill="#791C2E" font-family="sans-serif" font-size="34" font-weight="700">رسالة مجهولة عبر منصة حزمة</text>
  <text x="1112" y="345" text-anchor="end" fill="#1A1416" font-family="sans-serif" font-size="28" font-weight="500">كلماتٌ صادقة بانتظار أصحابها · اقرأ الرسالة أو ابحث باسمك</text>
</svg>`;
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.send(svg);
});

app.get('/robots.txt', (_req, res) => {
  res.type('text/plain').send(
    `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${process.env['APP_URL'] || 'https://hezma.sa'}/sitemap.xml\n`,
  );
});

app.get('/sitemap.xml', (_req, res) => {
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

app.get('/api/admin/session', requireAdminAuth, (req: AdminReq, res) => {
  const totpToken = req.headers['x-admin-totp-session'];
  const headerValue = Array.isArray(totpToken) ? totpToken[0] : totpToken;
  const totpVerified = verifyTotpSessionToken(headerValue, req.user!.uid);
  res.json({
    email: req.adminEmail!,
    role: 'admin',
    totpVerified,
  });
});

app.post('/api/admin/totp/setup', requireAdminAuth, (req: AdminReq, res) => {
  try {
    const secret = base32Encode(crypto.randomBytes(20));
    const encryptedSecret = encryptSecret(secret);
    const label = encodeURIComponent(`Hezma Admin:${req.adminEmail!}`);
    const issuer = encodeURIComponent('Hezma');
    const otpauthUri = `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
    res.json({ secret, encryptedSecret, otpauthUri });
  } catch (err) {
    console.error('TOTP setup failed:', err);
    res.status(500).json({ error: 'تعذر إعداد رمز التحقق الثنائي' });
  }
});

app.post('/api/admin/totp/verify', requireAdminAuth, (req: AdminReq, res) => {
  try {
    const rl = checkRateLimit(`totp:${req.user!.uid}`, 10, 15 * 60_000);
    if (!rl.allowed) {
      res.status(429).json({
        error: `تم تجاوز عدد محاولات التحقق. حاول بعد ${rl.retryAfterSeconds} ثانية.`,
      });
      return;
    }
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const encryptedSecret =
      typeof req.body?.encryptedSecret === 'string' ? req.body.encryptedSecret : '';
    if (!encryptedSecret) {
      res.status(400).json({ error: 'يرجى تهيئة المصادقة الثنائية أولاً' });
      return;
    }
    const secret = decryptSecret(encryptedSecret);
    if (!verifyTotpCode(secret, code)) {
      res.status(400).json({ error: 'رمز التحقق غير صحيح أو منتهي الصلاحية' });
      return;
    }
    const totpSessionToken = signTotpSessionToken(req.user!.uid);
    res.json({ totpSessionToken, expiresInMinutes: 30 });
  } catch (err) {
    console.error('TOTP verify failed:', err);
    res.status(500).json({ error: 'تعذر التحقق من الرمز' });
  }
});

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return app(req as Request, res as Response);
}
