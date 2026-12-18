-- حِزْمَة | Hezma — Site Features Showcase & Reserved Routes Migration
-- Adds site_features table, enums, strict RLS policies, short_code reserved guard, and seed entries.

-- 1. Enums
DO $$ BEGIN
  CREATE TYPE public.feature_category AS ENUM ('messaging', 'discovery', 'privacy', 'sharing', 'experience');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.feature_status AS ENUM ('live', 'beta', 'coming_soon', 'hidden');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.feature_source AS ENUM ('system', 'custom');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Reserved short_code protection at DB layer (blocks hezma.sa/features, /updates, /changelog)
DO $$ BEGIN
  ALTER TABLE public.messages
    ADD CONSTRAINT messages_short_code_not_reserved
    CHECK (lower(short_code) NOT IN ('features', 'updates', 'changelog', 'admin', 'api', 'send', 'saved', 'about', 'terms', 'privacy', 'guidelines', 'to', 'search'));
EXCEPTION WHEN duplicate_object THEN NULL;
          WHEN undefined_table THEN NULL;
END $$;

-- 3. Table
CREATE TABLE IF NOT EXISTS public.site_features (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$' AND char_length(slug) BETWEEN 2 AND 80),
  title_ar text NOT NULL CHECK (char_length(title_ar) BETWEEN 2 AND 100),
  description_ar text NOT NULL CHECK (char_length(description_ar) BETWEEN 5 AND 360),
  category public.feature_category NOT NULL,
  icon_name text NOT NULL CHECK (char_length(icon_name) BETWEEN 1 AND 40),
  added_at date NOT NULL DEFAULT CURRENT_DATE,
  version text NULL CHECK (version IS NULL OR char_length(version) <= 24),
  status public.feature_status NOT NULL DEFAULT 'live',
  is_featured boolean NOT NULL DEFAULT false,
  setting_key text NULL CHECK (setting_key IS NULL OR char_length(setting_key) <= 64),
  cta_label_ar text NULL CHECK (cta_label_ar IS NULL OR char_length(cta_label_ar) <= 48),
  cta_href text NULL CHECK (cta_href IS NULL OR cta_href ~ '^/$|^/[^/\\[:space:]][^\\[:space:]]*$'),
  sort_order integer NOT NULL DEFAULT 100 CHECK (sort_order BETWEEN 0 AND 10000),
  source public.feature_source NOT NULL DEFAULT 'system',
  is_customized boolean NOT NULL DEFAULT false,
  is_visible boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_site_features_public
  ON public.site_features (is_visible, status, sort_order, added_at DESC);

CREATE INDEX IF NOT EXISTS idx_site_features_category
  ON public.site_features (category);

-- 4. Strict Row Level Security (RLS)
ALTER TABLE public.site_features ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_visible_features" ON public.site_features;
CREATE POLICY "public_read_visible_features"
  ON public.site_features
  FOR SELECT
  USING (is_visible = true AND status <> 'hidden');

DROP POLICY IF EXISTS "admin_manage_features" ON public.site_features;
CREATE POLICY "admin_manage_features"
  ON public.site_features
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.admin_users a
      WHERE a.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.admin_users a
      WHERE a.user_id = auth.uid()
    )
  );

-- 5. Initial Seed (Idempotent — run `pnpm features:sync` to sync all future updates safely)
INSERT INTO public.site_features (
  slug, title_ar, description_ar, category, icon_name, added_at, version, status,
  is_featured, setting_key, cta_label_ar, cta_href, sort_order, source
) VALUES
  ('anonymous-messages', 'رسايل مجهولة بدون حساب', 'اكتب اللي بخاطرك لأي شخص بدون تسجيل دخول أو بيانات شخصية.', 'messaging', 'MessageSquareHeart', '2026-12-18', 'v1.0', 'live', true, 'submissions_enabled', 'جرّبها الحين', '/send', 10, 'system'),
  ('secret-manage-code', 'كود سري لتعديل أو حذف رسالتك', 'كل رسالة تطلع لك معها كود خاص يظهر لك مرة وحدة عشان تعدّلها أو تحذفها بأي وقت.', 'messaging', 'KeyRound', '2026-12-18', 'v1.0', 'live', true, NULL, 'أرسل رسالة', '/send', 20, 'system'),
  ('mood-tags', 'تصنيفات وجو الرسالة', 'اختار نوع رسالتك مثل شكراً لك، أعتذر منك، مبروك، اعتراف خفيف، ذكريات، فضفضة، أو نصيحة.', 'messaging', 'Tags', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 30, 'system'),
  ('sealed-envelope-animation', 'أنيميشن فتح الظرف المختوم', 'كل رسالة تنفتح بتجربة بصرية مرتبة كأنها ظرف حقيقي وصل لك.', 'messaging', 'MailOpen', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 40, 'system'),
  ('scheduled-messages', 'رسايل مؤجلة لوقتها', 'خل رسالتك مخفية لين يجي وقتها وتطلع لحالها بالعيد أو التخرج أو أي مناسبة.', 'messaging', 'Clock', '2026-12-18', 'v1.0', 'live', true, 'scheduled_messages_enabled', 'جدول رسالة', '/send', 50, 'system'),
  ('anonymous-replies', 'ردود مجهولة تحت كل رسالة', 'تقدر ترد على الرسايل بدون ما أحد يعرف هويتك مع لايكات وبلاغات لكل رد.', 'messaging', 'MessagesSquare', '2026-12-18', 'v1.0', 'live', false, 'replies_enabled', NULL, NULL, 60, 'system'),
  ('light-reactions', 'تفاعلات ولايكات خفيفة', 'تفاعل مع الرسايل اللي تعجبك بالقلب والوردة والدعوة بدون تكرار.', 'messaging', 'Heart', '2026-12-18', 'v1.0', 'live', false, 'reactions_enabled', NULL, NULL, 70, 'system'),
  ('font-size-control', 'تحكم بحجم الخط', 'كبّر أو صغّر خط الرسالة عشان تقراها على راحتك بدون إزعاج للعين.', 'messaging', 'Type', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 80, 'system'),
  ('receipt-txt-download', 'إيصال نصي لتحميل كودك', 'احفظ رابط رسالتك مع كودها السري بملف نصي مرتب بضغطة زر.', 'messaging', 'FileDown', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 90, 'system'),
  ('name-only-search', 'بحث بالاسم فقط', 'دوّر باسمك وشوف رسايلك، والبحث ما يدور أبد داخل كلام الرسايل.', 'discovery', 'Search', '2026-12-18', 'v1.0', 'live', true, NULL, 'دوّر اسمك', '/#search', 100, 'system'),
  ('arabic-smart-normalization', 'توحيد الحروف العربية الذكي', 'اكتب «احمد» وتطلع لك رسايل «أحمد»، و«ساره» تجيب لك «سارة» تلقائياً بدون تعقيد.', 'discovery', 'Sparkles', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 110, 'system'),
  ('fuzzy-name-suggestions', 'اقتراحات أسماء قريبة', 'لو غلطت بحرف، نطلع لك أقرب أسماء مشابهة عشان ما تفوتك رسالة.', 'discovery', 'Wand2', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 120, 'system'),
  ('personal-name-board', 'صفحتك الخاصة بالاسم', 'رابط مرتب باسمك تحطه بالبايو عشان الكل يرسل لك عليه مباشرة.', 'discovery', 'AtSign', '2026-12-18', 'v1.0', 'live', false, NULL, 'جرّب مثال', '/to/سارة', 130, 'system'),
  ('pinned-messages', 'الرسايل المثبتة بالرئيسية', 'رسايل مميزة وتذكيرات مهمة تطلع لك فوق عشان ما تفوتك.', 'discovery', 'Pin', '2026-12-18', 'v1.0', 'live', false, NULL, 'شوف الرئيسية', '/', 140, 'system'),
  ('live-stats-counter', 'عداد المتواجدين وإجمالي الرسايل', 'تشوف كم شخص أونلاين الحين وكم رسالة وصلت في حِزْمَة مباشرة.', 'discovery', 'Activity', '2026-12-18', 'v1.0', 'live', false, 'show_live_stats', 'شوفها الحين', '/', 150, 'system'),
  ('timed-announcements', 'إعلانات وتنبيهات بوقتها', 'إشعارات مؤقتة تطلع بالوقت المناسب وتختفي لحالها لما تخلص مدتها.', 'discovery', 'Megaphone', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 160, 'system'),
  ('local-history-bookmarks', 'سجل بحثك ومحفوظاتك على جهازك', 'آخر الأسماء اللي دورت عنها والرسايل اللي حفظتها تبقى في متصفحك بس بدون ما توصلنا.', 'discovery', 'Bookmark', '2026-12-18', 'v1.0', 'live', false, NULL, 'الرسايل المحفوظة', '/saved', 170, 'system'),
  ('zero-tracking-privacy', 'خصوصية كاملة بدون تتبع', 'ما نطلب رقمك ولا إيميلك ولا نخزّن عنوانك (IP) بشكل صريح.', 'privacy', 'ShieldCheck', '2026-12-18', 'v1.0', 'live', true, NULL, 'سياسة الخصوصية', '/privacy', 180, 'system'),
  ('smart-auto-filtering', 'فلترة تلقائية ذكية', 'تمنع الشتائم والقذف والكلام الخادش وأي تلاعب بالحروف قبل لا ينشر للناس.', 'privacy', 'Filter', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 190, 'system'),
  ('pii-protection', 'حماية من نشر البيانات الشخصية', 'تمنع تلقائياً نشر أرقام الجوالات السعودية والإيميلات والآيبان والهوية.', 'privacy', 'EyeOff', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 200, 'system'),
  ('quran-reminder-gate', 'بوابة شروط وتذكير قرآني', 'كل زائر يوافق على الشروط ويتذكّر الآية الكريمة ﴿مَا يَلْفِظُ مِن قَوْلٍ إِلَّا لَدَيْهِ رَقِيبٌ عَتِيدٌ﴾ قبل الإرسال والبحث.', 'privacy', 'BookOpen', '2026-12-18', 'v1.0', 'live', false, 'show_quran_card', 'اقرأ الشروط', '/terms', 210, 'system'),
  ('urgent-removal-report', 'طلب إزالة عاجل («هالرسالة عني»)', 'لو شفت رسالة تخصك وتبي تشيلها، توصل للإدارة بأولوية عالية على طول.', 'privacy', 'Flag', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 220, 'system'),
  ('auto-hide-on-reports', 'إخفاء تلقائي مؤقت عند البلاغات', 'أي رسالة تتكرر عليها البلاغات تنشال للمراجعة تلقائياً لين تتأكد منها الإدارة.', 'privacy', 'ShieldAlert', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 230, 'system'),
  ('bot-and-spam-protection', 'حماية ضد السكربتات والبوتات', 'تحقق ذكي وحدود للإرسال عشان يبقى الجو نظيف وطبيعي للكل.', 'privacy', 'Lock', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 240, 'system'),
  ('short-clean-urls', 'روابط قصيرة ومختصرة', 'كل رسالة لها رابط خفيف بكود عشوائي سهل تنسخه وتشاركه بأي مكان.', 'sharing', 'Link2', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 250, 'system'),
  ('story-card-qr', 'تصميم بطاقة ستوري بـ QR Code', 'حوّل أي رسالة لصورة أنيقة (9:16 للستوري أو 4:5 للبوستات) بكود مسح يرجع للرابط مباشرة.', 'sharing', 'QrCode', '2026-12-18', 'v1.0', 'live', true, NULL, NULL, NULL, 260, 'system'),
  ('viral-share-templates', 'مشاركة جذابة ومنشن تلقائي', 'رسايل جاهزة لواتساب وتيليجرام وإكس مصاغة بأسلوب يجذب التفاعل لحِزْمَة.', 'sharing', 'Share2', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 270, 'system'),
  ('rich-link-previews', 'صور معاينة أنيقة للروابط', 'لما تشارك رابط رسالة يطلع شكلها مرتب وواضح باسم المستلم على طول.', 'sharing', 'Image', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 280, 'system'),
  ('light-dark-themes', 'وضع فاتح ووضع ليلي مريح', 'ألوان عقيق ملكي وأبيض عظمي وأسود قهوة مريحة للعين بكل وقت.', 'experience', 'SunMoon', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 290, 'system'),
  ('mobile-first-pwa', 'تصميم جوال أولاً لكل المتصفحات', 'متناسق مع الآيفون والأندرويد والكمبيوتر وتقدر تضيفه للشاشة الرئيسية كتطبيق.', 'experience', 'Smartphone', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 300, 'system'),
  ('strict-rtl-experience', 'اتجاه عربي RTL كامل وسلس', 'خطوط عربية واضحة وشريط تمرير متناسق مع هوية حِزْمَة بكل الصفحات.', 'experience', 'Languages', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 310, 'system'),
  ('brand-loader-transitions', 'تحميل سريع وأنيميشن خاص بحِزْمَة', 'انتقالات خفيفة وشعار متحرك يرافقك وأنت تتنقل بين الرسايل والمزايا.', 'experience', 'Zap', '2026-12-18', 'v1.0', 'live', false, NULL, NULL, NULL, 320, 'system')
ON CONFLICT (slug) DO NOTHING;
