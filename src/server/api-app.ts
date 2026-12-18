import crypto from 'node:crypto';
import dotenv from 'dotenv';
import express, { type Request } from 'express';
import {
  requireAdminAuth,
  signTotpSessionToken,
  verifyTotpSessionToken,
  type AuthRequest,
} from '../middleware/auth';
import {
  SlidingWindowRateLimiter,
  buildOtpAuthUri,
  createDailyHmacHash,
  decryptSecret,
  encryptSecret,
  generateTotpSecret,
  verifyTotpCode,
  verifyTurnstileToken,
} from './security';
import {
  generateManageCode,
  hashManageCode,
  isManageCodeValid,
} from './manage-code';
import { isValidShortCode } from '../shared/arabic';

dotenv.config();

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

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  const isProd = process.env['NODE_ENV'] === 'production';

  // Hardened HTTP security headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    if (isProd) {
      res.setHeader('X-Frame-Options', 'DENY');
    }
    if (req.path.startsWith('/api/')) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    const cspDirectives = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com https://apis.google.com https://www.gstatic.com https://*.firebaseapp.com https://accounts.google.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https://cdn.hezma.sa https:",
      "connect-src 'self' https://cdn.hezma.sa https://challenges.cloudflare.com https://*.googleapis.com https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://*.firebaseapp.com https://accounts.google.com",
      "frame-src 'self' https://challenges.cloudflare.com https://*.firebaseapp.com https://accounts.google.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ];
    if (isProd) {
      cspDirectives.push("frame-ancestors 'none'");
    }
    res.setHeader('Content-Security-Policy', cspDirectives.join('; '));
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
        error: `هدّي شوي! أرسلت كثير، حاول مرة ثانية بعد ${rl.retryAfterSeconds} ثانية.`,
      });
      return;
    }

    const turnstileToken =
      typeof req.body?.turnstileToken === 'string' ? req.body.turnstileToken : '';
    const turnstileOk = await verifyTurnstileToken(turnstileToken, ip);
    if (!turnstileOk) {
      res.status(400).json({ error: 'ما ضبط التحقق الأمني، جرّب مرة ثانية' });
      return;
    }

    res.json({ ok: true });
  });

  // Cryptographic private author Manage Code generation (HMAC-SHA256)
  app.post('/api/manage/generate', (req, res) => {
    const actorHash = getActorHash(req);
    const rl = rateLimiter.check(`manage_gen:${actorHash}`, 15, 60 * 60_000);
    if (!rl.allowed) {
      res.status(429).json({
        error: `هدّي شوي! حاول مرة ثانية بعد ${rl.retryAfterSeconds} ثانية.`,
      });
      return;
    }
    const rawCode = generateManageCode();
    const codeHash = hashManageCode(rawCode);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ rawCode, codeHash });
  });

  // Rate-limited Manage Code verification hash endpoint (with Turnstile & small constant delay)
  app.post('/api/manage/hash', async (req, res) => {
    const ip = getClientIp(req);
    const actorHash = getActorHash(req);
    const rl = rateLimiter.check(`manage_lookup:${actorHash}`, 5, 15 * 60_000);
    if (!rl.allowed) {
      res.status(429).json({
        error: `حاولت كثير.. انتظر ${rl.retryAfterSeconds} ثانية وجرّب مرة ثانية.`,
      });
      return;
    }

    // Small uniform delay to frustrate brute-force timing attacks
    await new Promise((resolve) => setTimeout(resolve, 250));

    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const turnstileToken =
      typeof req.body?.turnstileToken === 'string' ? req.body.turnstileToken : '';
    const turnstileOk = await verifyTurnstileToken(turnstileToken, ip);
    if (!turnstileOk) {
      res.status(400).json({ error: 'ما ضبط التحقق الأمني، جرّب مرة ثانية' });
      return;
    }

    if (!isManageCodeValid(code)) {
      res.status(400).json({ error: 'صيغة الكود مو صحيحة. مثال: HZM-XXXX-XXXX-XXXX' });
      return;
    }

    const codeHash = hashManageCode(code);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ codeHash });
  });

  // Dynamic OpenGraph SVG card for /features (must be registered BEFORE /api/og/:code)
  app.get('/api/og/features', (_req, res) => {
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <rect width="1200" height="630" fill="#F8F6EF"/>
  <rect x="44" y="44" width="1112" height="542" rx="28" fill="#FFFFFF" stroke="#EDE8D0" stroke-width="3"/>
  <rect x="44" y="44" width="1112" height="14" rx="7" fill="#791C2E"/>
  <rect x="88" y="96" width="152" height="48" rx="12" fill="#791C2E"/>
  <text x="164" y="128" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="23" font-weight="700">حزمة</text>
  <text x="1112" y="128" text-anchor="end" fill="#C42348" font-family="monospace" font-size="22" font-weight="700">hezma.sa/features</text>
  <text x="1112" y="255" text-anchor="end" fill="#791C2E" font-family="sans-serif" font-size="44" font-weight="800">مميزات حِزْمَة</text>
  <text x="1112" y="328" text-anchor="end" fill="#36171D" font-family="sans-serif" font-size="30" font-weight="600">كل اللي يميز منصتنا.. بمكان واحد</text>
  <text x="1112" y="385" text-anchor="end" fill="#6E4F55" font-family="sans-serif" font-size="22">رسايل مجهولة • كود سري للتعديل والحذف • بحث بالاسم فقط • بطاقات ستوري بـ QR</text>
  <rect x="680" y="425" width="432" height="48" rx="12" fill="#EDE8D0"/>
  <text x="896" y="457" text-anchor="middle" fill="#36171D" font-family="sans-serif" font-size="20" font-weight="600">﴿مَا يَلْفِظُ مِن قَوْلٍ إِلَّا لَدَيْهِ رَقِيبٌ عَتِيدٌ﴾</text>
  <line x1="88" y1="506" x2="1112" y2="506" stroke="#EDE8D0" stroke-width="2"/>
  <text x="1112" y="548" text-anchor="end" fill="#36171D" opacity="0.72" font-family="sans-serif" font-size="22">حِزْمَة | رسايل مجهولة.. توصلك باسمك</text>
</svg>`;
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(svg);
  });

  // Dynamic OpenGraph SVG card generator for hezma.sa/[code]
  app.get('/api/og/:code', (req, res) => {
    const code = req.params['code']?.trim() ?? '';
    const valid = isValidShortCode(code);
    const label = valid ? `hezma.sa/${escapeXml(code)}` : 'hezma.sa';

    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <rect width="1200" height="630" fill="#F8F6EF"/>
  <rect x="44" y="44" width="1112" height="542" rx="28" fill="#FFFFFF" stroke="#EDE8D0" stroke-width="3"/>
  <rect x="44" y="44" width="1112" height="14" rx="7" fill="#791C2E"/>
  <rect x="88" y="96" width="136" height="46" rx="12" fill="#791C2E"/>
  <text x="156" y="126" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="22" font-weight="700">حزمة</text>
  <text x="1112" y="128" text-anchor="end" fill="#791C2E" font-family="monospace" font-size="22" font-weight="700">${label}</text>
  <text x="1112" y="275" text-anchor="end" fill="#791C2E" font-family="sans-serif" font-size="38" font-weight="700">رسالة مجهولة في حِزْمَة</text>
  <text x="1112" y="345" text-anchor="end" fill="#36171D" font-family="sans-serif" font-size="28" font-weight="500">اضغط عشان تقرأ وش مكتوب فيها أو دوّر على اسمك</text>
  <rect x="740" y="405" width="372" height="48" rx="12" fill="#EDE8D0"/>
  <text x="926" y="437" text-anchor="middle" fill="#36171D" font-family="sans-serif" font-size="20" font-weight="600">﴿مَا يَلْفِظُ مِن قَوْلٍ إِلَّا لَدَيْهِ رَقِيبٌ عَتِيدٌ﴾</text>
  <line x1="88" y1="496" x2="1112" y2="496" stroke="#EDE8D0" stroke-width="2"/>
  <text x="1112" y="544" text-anchor="end" fill="#36171D" opacity="0.72" font-family="sans-serif" font-size="22">حِزْمَة | رسايل مجهولة.. توصلك باسمك</text>
</svg>`;

    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(svg);
  });

  // SEO & PWA Manifest
  app.get('/robots.txt', (_req, res) => {
    const adminSlug = getAdminSlug();
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /${adminSlug}\nSitemap: ${process.env['APP_URL'] || 'https://hezma.sa'}/sitemap.xml\n`,
    );
  });

  app.get('/sitemap.xml', (_req, res) => {
    const baseUrl = (process.env['APP_URL'] || 'https://hezma.sa').replace(/\/$/, '');
    const staticPages = ['', '/send', '/features', '/about', '/terms', '/privacy', '/guidelines'];
    const urls = staticPages
      .map((p) => `<url><loc>${baseUrl}${p}</loc><changefreq>daily</changefreq></url>`)
      .join('');
    res.type('application/xml').send(
      `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`,
    );
  });

  app.get('/manifest.webmanifest', (_req, res) => {
    res.type('application/manifest+json').json({
      name: 'حِزْمَة | رسايل مجهولة باسمك',
      short_name: 'حِزْمَة',
      description: 'دوّر على اسمك وشوف إذا فيه رسالة مجهولة تنتظرك في حِزْمَة، أو اكتب اللي بخاطرك لأي شخص بسرية تامة.',
      start_url: '/',
      display: 'standalone',
      background_color: '#F8F6EF',
      theme_color: '#791C2E',
      lang: 'ar',
      dir: 'rtl',
      icons: [
        {
          src: 'https://cdn.hezma.sa/images/favicon.svg',
          sizes: 'any',
          type: 'image/svg+xml',
          purpose: 'any maskable',
        },
      ],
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
      res.status(500).json({ error: 'ما قدرنا نجهّز التحقق الثنائي، جرّب مرة ثانية' });
    }
  });

  app.post('/api/admin/totp/verify', requireAdminAuth, (req: AuthRequest, res) => {
    try {
      const rl = rateLimiter.check(`totp:${req.user!.uid}`, 10, 15 * 60_000);
      if (!rl.allowed) {
        res.status(429).json({
          error: `حاولت كثير.. انتظر ${rl.retryAfterSeconds} ثانية وجرّب مرة ثانية.`,
        });
        return;
      }

      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const encryptedSecret =
        typeof req.body?.encryptedSecret === 'string' ? req.body.encryptedSecret : '';
      if (!encryptedSecret) {
        res.status(400).json({ error: 'فعّل المصادقة الثنائية أول' });
        return;
      }

      const secret = decryptSecret(encryptedSecret);
      if (!verifyTotpCode(secret, code)) {
        res.status(400).json({ error: 'الكود مو صحيح أو انتهى وقته' });
        return;
      }

      const totpSessionToken = signTotpSessionToken(req.user!.uid);
      res.json({ totpSessionToken, expiresInMinutes: 30 });
    } catch (error) {
      console.error('TOTP verify failed:', error);
      res.status(500).json({ error: 'ما قدرنا نتأكد من الكود، جرّب مرة ثانية' });
    }
  });

  return app;
}
