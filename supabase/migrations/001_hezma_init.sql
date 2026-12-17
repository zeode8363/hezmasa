-- حزمة | Hezma — Complete Supabase PostgreSQL Migration
-- Domain: hezma.sa

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Enums
DO $$ BEGIN
  CREATE TYPE public.message_status AS ENUM ('published', 'pending', 'under_review', 'hidden', 'deleted');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.report_target_type AS ENUM ('message', 'reply');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.report_status AS ENUM ('open', 'resolved', 'dismissed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Arabic & Mixed-Script Name Normalization Function
CREATE OR REPLACE FUNCTION public.normalize_name(input_text text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  res text;
BEGIN
  IF input_text IS NULL THEN
    RETURN '';
  END IF;
  res := input_text;
  -- Strip Arabic diacritics & tatweel
  res := regexp_replace(res, '[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]', '', 'g');
  -- Unify Arabic character variants
  res := regexp_replace(res, '[أإآٱ]', 'ا', 'g');
  res := replace(res, 'ة', 'ه');
  res := replace(res, 'ى', 'ي');
  res := replace(res, 'ؤ', 'و');
  res := replace(res, 'ئ', 'ي');
  -- Lowercase Latin & collapse whitespace
  res := lower(btrim(regexp_replace(res, '\s+', ' ', 'g')));
  RETURN res;
END;
$$;

-- 3. Tables
CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  short_code text NOT NULL UNIQUE,
  recipient_name text NOT NULL CHECK (char_length(recipient_name) BETWEEN 2 AND 50),
  recipient_name_normalized text NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 5 AND 600),
  card_style text NOT NULL DEFAULT 'default',
  status public.message_status NOT NULL DEFAULT 'published',
  is_pinned boolean NOT NULL DEFAULT false,
  likes_count integer NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
  replies_count integer NOT NULL DEFAULT 0 CHECK (replies_count >= 0),
  reports_count integer NOT NULL DEFAULT 0 CHECK (reports_count >= 0),
  sender_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  edited_by_admin_at timestamptz
);

-- Trigram GIN index ONLY on recipient_name_normalized (NEVER on body for public search!)
CREATE INDEX IF NOT EXISTS messages_recipient_trgm_idx
  ON public.messages USING gin (recipient_name_normalized gin_trgm_ops);
CREATE INDEX IF NOT EXISTS messages_status_created_idx
  ON public.messages (status, created_at DESC);
CREATE INDEX IF NOT EXISTS messages_status_likes_idx
  ON public.messages (status, likes_count DESC);

CREATE TABLE IF NOT EXISTS public.replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 2 AND 400),
  status public.message_status NOT NULL DEFAULT 'published',
  likes_count integer NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
  reports_count integer NOT NULL DEFAULT 0 CHECK (reports_count >= 0),
  sender_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_by_admin_at timestamptz
);

CREATE INDEX IF NOT EXISTS replies_message_status_idx
  ON public.replies (message_id, status, created_at ASC);

CREATE TABLE IF NOT EXISTS public.message_likes (
  target_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  fingerprint_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (target_id, fingerprint_hash)
);

CREATE TABLE IF NOT EXISTS public.reply_likes (
  target_id uuid NOT NULL REFERENCES public.replies(id) ON DELETE CASCADE,
  fingerprint_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (target_id, fingerprint_hash)
);

CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type public.report_target_type NOT NULL,
  target_id uuid NOT NULL,
  reason text NOT NULL,
  note text,
  reporter_hash text NOT NULL,
  status public.report_status NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (target_type, target_id, reporter_hash)
);

CREATE TABLE IF NOT EXISTS public.blocked_words (
  id serial PRIMARY KEY,
  term text NOT NULL,
  normalized_term text NOT NULL,
  match_type text NOT NULL DEFAULT 'contains',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.banned_hashes (
  id serial PRIMARY KEY,
  hash text NOT NULL UNIQUE,
  reason text NOT NULL,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.site_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  pre_moderation_enabled boolean NOT NULL DEFAULT false,
  auto_hide_report_threshold integer NOT NULL DEFAULT 5,
  show_trending_names boolean NOT NULL DEFAULT true,
  submissions_enabled boolean NOT NULL DEFAULT true,
  max_message_length integer NOT NULL DEFAULT 600,
  max_reply_length integer NOT NULL DEFAULT 400,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.site_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'admin' CHECK (role = 'admin'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id uuid NOT NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Safe Public Views (Zero sender_hash or private columns exposed)
CREATE OR REPLACE VIEW public.public_messages_view AS
SELECT
  id,
  short_code,
  recipient_name,
  body,
  card_style,
  is_pinned,
  likes_count,
  replies_count,
  created_at
FROM public.messages
WHERE status = 'published';

CREATE OR REPLACE VIEW public.public_replies_view AS
SELECT
  id,
  message_id,
  body,
  likes_count,
  created_at
FROM public.replies
WHERE status = 'published';

-- 5. Row Level Security (RLS)
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reply_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_words ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.banned_hashes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- Public read access ONLY via views/RPCs or published rows; direct table access restricted to admins
CREATE POLICY "Admins manage messages" ON public.messages
  FOR ALL USING (EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = auth.uid()));

CREATE POLICY "Admins manage replies" ON public.replies
  FOR ALL USING (EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = auth.uid()));

CREATE POLICY "Admins manage reports" ON public.reports
  FOR ALL USING (EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = auth.uid()));

CREATE POLICY "Admins manage settings" ON public.site_settings
  FOR ALL USING (EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = auth.uid()));

-- 6. Atomic RPC Functions (Strict Name-Only Search, Likes, Reports)
CREATE OR REPLACE FUNCTION public.search_messages_by_name(
  query_name text,
  sort_mode text DEFAULT 'latest',
  page_limit integer DEFAULT 18,
  page_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  short_code text,
  recipient_name text,
  body text,
  card_style text,
  is_pinned boolean,
  likes_count integer,
  replies_count integer,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  norm_q text := public.normalize_name(query_name);
BEGIN
  IF norm_q = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    m.id,
    m.short_code,
    m.recipient_name,
    m.body,
    m.card_style,
    m.is_pinned,
    m.likes_count,
    m.replies_count,
    m.created_at
  FROM public.messages m
  WHERE m.status = 'published'
    AND m.recipient_name_normalized ILIKE '%' || norm_q || '%'
  ORDER BY
    m.is_pinned DESC,
    CASE WHEN sort_mode = 'popular' THEN m.likes_count ELSE 0 END DESC,
    m.created_at DESC
  LIMIT LEAST(GREATEST(page_limit, 1), 30)
  OFFSET GREATEST(page_offset, 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_message_like(
  p_message_id uuid,
  p_fingerprint_hash text
)
RETURNS TABLE (liked boolean, likes_count integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted integer;
  v_count integer;
BEGIN
  DELETE FROM public.message_likes
  WHERE target_id = p_message_id AND fingerprint_hash = p_fingerprint_hash;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  IF v_deleted > 0 THEN
    UPDATE public.messages
    SET likes_count = GREATEST(0, likes_count - 1)
    WHERE id = p_message_id
    RETURNING messages.likes_count INTO v_count;
    RETURN QUERY SELECT false, COALESCE(v_count, 0);
  ELSE
    INSERT INTO public.message_likes (target_id, fingerprint_hash)
    VALUES (p_message_id, p_fingerprint_hash)
    ON CONFLICT DO NOTHING;

    UPDATE public.messages
    SET likes_count = likes_count + 1
    WHERE id = p_message_id
    RETURNING messages.likes_count INTO v_count;
    RETURN QUERY SELECT true, COALESCE(v_count, 0);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_report(
  p_target_type public.report_target_type,
  p_target_id uuid,
  p_reason text,
  p_note text,
  p_reporter_hash text
)
RETURNS TABLE (already_reported boolean, auto_hidden boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_threshold integer;
  v_new_count integer;
BEGIN
  SELECT auto_hide_report_threshold INTO v_threshold FROM public.site_settings WHERE id = 1;
  v_threshold := COALESCE(v_threshold, 5);

  INSERT INTO public.reports (target_type, target_id, reason, note, reporter_hash)
  VALUES (p_target_type, p_target_id, p_reason, p_note, p_reporter_hash)
  ON CONFLICT (target_type, target_id, reporter_hash) DO NOTHING;

  IF NOT FOUND THEN
    RETURN QUERY SELECT true, false;
    RETURN;
  END IF;

  IF p_target_type = 'message' THEN
    UPDATE public.messages
    SET
      reports_count = reports_count + 1,
      status = CASE WHEN reports_count + 1 >= v_threshold THEN 'under_review'::public.message_status ELSE status END
    WHERE id = p_target_id
    RETURNING reports_count INTO v_new_count;
  ELSE
    UPDATE public.replies
    SET
      reports_count = reports_count + 1,
      status = CASE WHEN reports_count + 1 >= v_threshold THEN 'under_review'::public.message_status ELSE status END
    WHERE id = p_target_id
    RETURNING reports_count INTO v_new_count;
  END IF;

  RETURN QUERY SELECT false, (COALESCE(v_new_count, 0) >= v_threshold);
END;
$$;
