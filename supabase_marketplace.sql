-- ============================================================================
-- CivilMate India Community Marketplace — Supabase Schema, RLS & RPCs
-- Run this once in Supabase SQL Editor (safe & idempotent)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.marketplace_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  user_email text NOT NULL,
  author_name text NOT NULL DEFAULT 'CivilMate Engineer',
  author_dept text DEFAULT '',
  author_district text DEFAULT '',
  item_type text NOT NULL CHECK (item_type IN ('project', 'rce', 'estimate', 'mcd_lcd', 'ar', 'ns')),
  category text NOT NULL DEFAULT 'Civil Works',
  title text NOT NULL,
  description text DEFAULT '',
  tags text[] DEFAULT '{}'::text[],
  district text DEFAULT 'All Haryana',
  block_tehsil text DEFAULT '',
  area_type text DEFAULT 'rural',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  preview_stats jsonb NOT NULL DEFAULT '{}'::jsonb,
  imports_count int NOT NULL DEFAULT 0,
  approvals_count int NOT NULL DEFAULT 0,
  reviews_count int NOT NULL DEFAULT 0,
  avg_rating numeric(3,2) NOT NULL DEFAULT 0.00,
  spam_reports_count int NOT NULL DEFAULT 0,
  admin_verified boolean NOT NULL DEFAULT false,
  admin_verified_by text DEFAULT '',
  admin_verified_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'flagged', 'hidden')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mp_items_browse ON public.marketplace_items (status, item_type, category, district, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mp_items_user ON public.marketplace_items (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.marketplace_approvals (
  item_id uuid NOT NULL REFERENCES public.marketplace_items(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  user_email text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (item_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.marketplace_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.marketplace_items(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  user_email text NOT NULL DEFAULT '',
  author_name text NOT NULL DEFAULT 'Engineer',
  rating int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (item_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.marketplace_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.marketplace_items(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  user_email text NOT NULL DEFAULT '',
  reason text NOT NULL DEFAULT 'Spam / Irrelevant',
  details text DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (item_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.marketplace_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.marketplace_items(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  import_mode text DEFAULT 'new_project',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Enable Row-Level Security
ALTER TABLE public.marketplace_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_imports ENABLE ROW LEVEL SECURITY;

-- Policies for marketplace_items
DROP POLICY IF EXISTS "mp_items_select" ON public.marketplace_items;
CREATE POLICY "mp_items_select" ON public.marketplace_items FOR SELECT TO authenticated
USING (
  status = 'active'
  OR auth.uid() = user_id
  OR lower(COALESCE(auth.jwt()->>'email', '')) = 'civilmateindia@gmail.com'
);

DROP POLICY IF EXISTS "mp_items_insert" ON public.marketplace_items;
CREATE POLICY "mp_items_insert" ON public.marketplace_items FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "mp_items_update" ON public.marketplace_items;
CREATE POLICY "mp_items_update" ON public.marketplace_items FOR UPDATE TO authenticated
USING (
  auth.uid() = user_id
  OR lower(COALESCE(auth.jwt()->>'email', '')) = 'civilmateindia@gmail.com'
);

DROP POLICY IF EXISTS "mp_items_delete" ON public.marketplace_items;
CREATE POLICY "mp_items_delete" ON public.marketplace_items FOR DELETE TO authenticated
USING (
  auth.uid() = user_id
  OR lower(COALESCE(auth.jwt()->>'email', '')) = 'civilmateindia@gmail.com'
);

-- Policies for marketplace_approvals
DROP POLICY IF EXISTS "mp_approvals_select" ON public.marketplace_approvals;
CREATE POLICY "mp_approvals_select" ON public.marketplace_approvals FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "mp_approvals_write" ON public.marketplace_approvals;
CREATE POLICY "mp_approvals_write" ON public.marketplace_approvals FOR ALL TO authenticated
USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Policies for marketplace_reviews
DROP POLICY IF EXISTS "mp_reviews_select" ON public.marketplace_reviews;
CREATE POLICY "mp_reviews_select" ON public.marketplace_reviews FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "mp_reviews_write" ON public.marketplace_reviews;
CREATE POLICY "mp_reviews_write" ON public.marketplace_reviews FOR ALL TO authenticated
USING (auth.uid() = user_id OR lower(COALESCE(auth.jwt()->>'email', '')) = 'civilmateindia@gmail.com')
WITH CHECK (auth.uid() = user_id);

-- Policies for marketplace_reports
DROP POLICY IF EXISTS "mp_reports_select" ON public.marketplace_reports;
CREATE POLICY "mp_reports_select" ON public.marketplace_reports FOR SELECT TO authenticated
USING (auth.uid() = user_id OR lower(COALESCE(auth.jwt()->>'email', '')) = 'civilmateindia@gmail.com');

DROP POLICY IF EXISTS "mp_reports_write" ON public.marketplace_reports;
CREATE POLICY "mp_reports_write" ON public.marketplace_reports FOR ALL TO authenticated
USING (auth.uid() = user_id OR lower(COALESCE(auth.jwt()->>'email', '')) = 'civilmateindia@gmail.com')
WITH CHECK (auth.uid() = user_id);

-- Policies for marketplace_imports
DROP POLICY IF EXISTS "mp_imports_select" ON public.marketplace_imports;
CREATE POLICY "mp_imports_select" ON public.marketplace_imports FOR SELECT TO authenticated
USING (auth.uid() = user_id OR lower(COALESCE(auth.jwt()->>'email', '')) = 'civilmateindia@gmail.com');

DROP POLICY IF EXISTS "mp_imports_insert" ON public.marketplace_imports;
CREATE POLICY "mp_imports_insert" ON public.marketplace_imports FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- SECURITY DEFINER RPCs (Atomic Counters + Peer Approvals + Reviews + Spam)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.mp_record_import(p_item_id uuid, p_mode text DEFAULT 'new_project')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cnt int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  INSERT INTO public.marketplace_imports (item_id, user_id, import_mode)
  VALUES (p_item_id, auth.uid(), COALESCE(NULLIF(trim(p_mode), ''), 'new_project'));
  UPDATE public.marketplace_items
     SET imports_count = imports_count + 1, updated_at = now()
   WHERE id = p_item_id
   RETURNING imports_count INTO v_cnt;
  RETURN jsonb_build_object('imports_count', COALESCE(v_cnt, 0));
END;
$$;

CREATE OR REPLACE FUNCTION public.mp_toggle_approval(p_item_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_exists boolean;
  v_cnt int;
  v_email text := COALESCE(auth.jwt()->>'email', '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT EXISTS(
    SELECT 1 FROM public.marketplace_approvals WHERE item_id = p_item_id AND user_id = auth.uid()
  ) INTO v_exists;
  IF v_exists THEN
    DELETE FROM public.marketplace_approvals WHERE item_id = p_item_id AND user_id = auth.uid();
  ELSE
    INSERT INTO public.marketplace_approvals (item_id, user_id, user_email)
    VALUES (p_item_id, auth.uid(), v_email)
    ON CONFLICT DO NOTHING;
  END IF;
  SELECT count(*)::int INTO v_cnt FROM public.marketplace_approvals WHERE item_id = p_item_id;
  UPDATE public.marketplace_items SET approvals_count = v_cnt, updated_at = now() WHERE id = p_item_id;
  RETURN jsonb_build_object('approved', NOT v_exists, 'approvals_count', v_cnt);
END;
$$;

CREATE OR REPLACE FUNCTION public.mp_submit_review(
  p_item_id uuid,
  p_rating int,
  p_comment text DEFAULT '',
  p_author_name text DEFAULT 'Engineer'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cnt int;
  v_avg numeric(3,2);
  v_email text := COALESCE(auth.jwt()->>'email', '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF p_rating < 1 OR p_rating > 5 THEN RAISE EXCEPTION 'Rating must be 1 to 5'; END IF;
  INSERT INTO public.marketplace_reviews (item_id, user_id, user_email, author_name, rating, comment)
  VALUES (p_item_id, auth.uid(), v_email, COALESCE(NULLIF(trim(p_author_name), ''), 'Engineer'), p_rating, COALESCE(p_comment, ''))
  ON CONFLICT (item_id, user_id)
  DO UPDATE SET
    rating = EXCLUDED.rating,
    comment = EXCLUDED.comment,
    author_name = EXCLUDED.author_name,
    updated_at = now();
  SELECT count(*)::int, COALESCE(round(avg(rating)::numeric, 2), 0.00)
    INTO v_cnt, v_avg
    FROM public.marketplace_reviews
   WHERE item_id = p_item_id;
  UPDATE public.marketplace_items
     SET reviews_count = v_cnt, avg_rating = v_avg, updated_at = now()
   WHERE id = p_item_id;
  RETURN jsonb_build_object('reviews_count', v_cnt, 'avg_rating', v_avg);
END;
$$;

CREATE OR REPLACE FUNCTION public.mp_report_spam(
  p_item_id uuid,
  p_reason text DEFAULT 'Spam / Irrelevant',
  p_details text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cnt int;
  v_status text;
  v_email text := COALESCE(auth.jwt()->>'email', '');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  INSERT INTO public.marketplace_reports (item_id, user_id, user_email, reason, details)
  VALUES (p_item_id, auth.uid(), v_email, COALESCE(NULLIF(trim(p_reason), ''), 'Spam / Irrelevant'), COALESCE(p_details, ''))
  ON CONFLICT (item_id, user_id)
  DO UPDATE SET reason = EXCLUDED.reason, details = EXCLUDED.details, status = 'open';
  SELECT count(*)::int INTO v_cnt
    FROM public.marketplace_reports
   WHERE item_id = p_item_id AND status = 'open';
  UPDATE public.marketplace_items
     SET spam_reports_count = v_cnt,
         status = CASE WHEN v_cnt >= 5 AND status = 'active' THEN 'flagged' ELSE status END,
         updated_at = now()
   WHERE id = p_item_id
   RETURNING status INTO v_status;
  RETURN jsonb_build_object('spam_reports_count', v_cnt, 'status', COALESCE(v_status, 'active'));
END;
$$;

GRANT EXECUTE ON FUNCTION public.mp_record_import(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mp_toggle_approval(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mp_submit_review(uuid, int, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mp_report_spam(uuid, text, text) TO authenticated;
