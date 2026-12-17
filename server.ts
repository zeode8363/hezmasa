import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type Request } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  requireAdminAuth,
  signTotpSessionToken,
  verifyTotpSessionToken,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  SlidingWindowRateLimiter,
  buildOtpAuthUri,
  createDailyHmacHash,
  decryptSecret,
  encryptSecret,
  generateTotpSecret,
  verifyTotpCode,
  verifyTurnstileToken,
} from './src/server/security.ts';
import { isValidShortCode } from './src/shared/arabic.ts';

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

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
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
        "connect-src 'self' https://challenges.cloudflare.com https://*.googleapis.com https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com",
        "frame-src 'self' https://challenges.cloudflare.com https://*.firebaseapp.com https://accounts.google.com",
      ].join('; '),
    );
    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, database: 'firebase-firestore' });
  });

  // Stateless anti-spam / Turnstile preflight check
  app.post('/api/security/preflight', async (req, res) => {
    const ip = getClientIp(req);
    const actorHash = getActorHash(req);
    const action = typeof req.body?.action === 'string' ? req.body.action : 'submit';
    const maxPerHour = action === 'create_message' ? 12 : action === 'create_reply' ? 20 : 15;

    const rl = rateLimiter.check(`${action}:${actorHash}`, maxPerHour, 60 * 60_000);
    if (!rl.allowed) {
      res.status(429).json({
        error: `تم تجاوز الحد المؤقت للإرسال. حاول مجدداً بعد ${rl.retryAfterSeconds} ثانية.`,
      });
      return;
    }

    const turnstileToken =
      typeof req.body?.turnstileToken === 'string' ? req.body.turnstileToken : '';
    const turnstileOk = await verifyTurnstileToken(turnstileToken, ip);
    if (!turnstileOk) {
      res.status(400).json({ error: 'فشل التحقق الأمني، يرجى المحاولة مرة أخرى' });
      return;
    }

    res.json({ ok: true });
  });

  // Dynamic OpenGraph SVG card generator for hezma.sa/[code]
  app.get('/api/og/:code', (req, res) => {
    const code = req.params['code']?.trim() ?? '';
    const valid = isValidShortCode(code);
    const label = valid ? `hezma.sa/${escapeXml(code)}` : 'hezma.sa';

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
  <text x="1112" y="118" text-anchor="end" fill="#6B5E62" font-family="monospace" font-size="22">${label}</text>
  <text x="1112" y="275" text-anchor="end" fill="#791C2E" font-family="sans-serif" font-size="34" font-weight="700">رسالة مجهولة عبر منصة حزمة</text>
  <text x="1112" y="345" text-anchor="end" fill="#1A1416" font-family="sans-serif" font-size="28" font-weight="500">كلماتٌ صادقة بانتظار أصحابها · اقرأ الرسالة أو ابحث باسمك</text>
  <line x1="88" y1="490" x2="1112" y2="490" stroke="#EAE4E0" stroke-width="1.5"/>
  <text x="1112" y="538" text-anchor="end" fill="#6B5E62" font-family="sans-serif" font-size="22">حزمة | Hezma — منصة الرسائل المجهولة الموجهة بالاسم</text>
</svg>`;

    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(svg);
  });

  // SEO & PWA Manifest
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

  // --- Stateless Admin Auth & TOTP 2FA Verification ---
  app.get('/api/admin/session', requireAdminAuth, (req: AuthRequest, res) => {
    const totpToken = req.headers['x-admin-totp-session'];
    const headerValue = Array.isArray(totpToken) ? totpToken[0] : totpToken;
    const totpVerified = verifyTotpSessionToken(headerValue, req.user!.uid);

    res.json({
      email: req.adminEmail!,
      role: 'admin',
      totpVerified,
    });
  });

  app.post('/api/admin/totp/setup', requireAdminAuth, (req: AuthRequest, res) => {
    try {
      const secret = generateTotpSecret();
      const encryptedSecret = encryptSecret(secret);
      res.json({
        secret,
        encryptedSecret,
        otpauthUri: buildOtpAuthUri(req.adminEmail!, secret),
      });
    } catch (error) {
      console.error('TOTP setup failed:', error);
      res.status(500).json({ error: 'تعذر إعداد رمز التحقق الثنائي' });
    }
  });

  app.post('/api/admin/totp/verify', requireAdminAuth, (req: AuthRequest, res) => {
    try {
      const rl = rateLimiter.check(`totp:${req.user!.uid}`, 10, 15 * 60_000);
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
    } catch (error) {
      console.error('TOTP verify failed:', error);
      res.status(500).json({ error: 'تعذر التحقق من الرمز' });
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

    app.get('*', (_req, res) => {
      try {
        const indexPath = path.join(distDir, 'index.html');
        const html = fs.readFileSync(indexPath, 'utf8');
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
