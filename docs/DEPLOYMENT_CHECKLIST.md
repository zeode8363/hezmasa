# قائمة التحقق لنشر منصة حزمة (hezma.sa)

## 1. إعداد النطاق و Cloudflare
1. ربط النطاق `hezma.sa` في Cloudflare وتفعيل البروكسي البرتقالي (Proxied) لسجلات `A` / `CNAME`.
2. ضبط **SSL/TLS** على وضع **Full (Strict)** وتفعيل **Always Use HTTPS** و **HSTS**.
3. تفعيل قواعد **WAF** و **Rate Limiting** على مسارات `/api/messages` و `/api/reports` ومسار الإدارة المخفي.
4. إنشاء تطبيق **Cloudflare Turnstile** لـ `hezma.sa` وإضافة `VITE_TURNSTILE_SITE_KEY` و `TURNSTILE_SECRET_KEY`.

## 2. قاعدة البيانات والمصادقة
1. تطبيق الترحيل `supabase/migrations/001_hezma_init.sql` (أو ترحيل Drizzle على Cloud SQL PostgreSQL).
2. تعيين متغيرات البيئة في الإنتاج:
   - `HASH_SECRET`: مفتاح عشوائي بطول 32+ بايت لتوليد بصمات HMAC اليومية.
   - `ADMIN_ROUTE_SLUG`: مسار إداري غير متوقع (مثال: `vault-hezma-9x4q`) ومستبعد من `sitemap.xml`.
   - `ADMIN_ALLOWLIST_EMAILS`: البريد الإلكتروني المعتمد لمالك المنصة.
3. تفعيل **TOTP 2FA** عند أول تسجيل دخول في لوحة الإدارة.

## 3. التحقق النهائي قبل الإطلاق
1. التأكد من أن البحث العام لا يطابق سوى `recipient_name_normalized` فقط.
2. التحقق من عمل بطاقات OpenGraph عبر `/api/og/[code]` وبطاقات القصص القابلة للتحميل.
3. مراجعة حدود الإخفاء التلقائي للبلاغات وتفعيل وضع المراجعة المسبقة عند الحاجة.
