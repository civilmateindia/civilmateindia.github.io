-- ============================================================================
-- CivilMate India — Unified Security Hardening Migration
-- Safe & Idempotent: Run once in Supabase SQL Editor.
--
-- Fixes:
--   1. Centralizes admin identity into public.is_civilmate_admin().
--   2. Guards public.marketplace_items so non-admins cannot self-verify,
--      spoof counts/ratings, or un-hide spam-flagged listings.
--   3. Scrubs & stops storing user_email in marketplace tables/RPCs (no PII leak).
--   4. Guards public.user_profiles so non-admins cannot self-approve,
--      self-unblock, or modify role / subscription_tier / block_reason.
--   5. Resets strict RLS policies on user_profiles, user_projects, beta_feedback,
--      staged_exports, staged_imports, and civilmate_documents.
-- ============================================================================

-- 1. Centralized Admin Helper (reads cryptographically signed Supabase JWT)
CREATE OR REPLACE FUNCTION public.is_civilmate_admin()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT lower(COALESCE(auth.jwt() ->> 'email', '')) = 'civilmateindia@gmail.com';
$$;

-- 2. Marketplace Privilege-Escalation Guard & PII Scrub
DO $$
BEGIN
  IF to_regclass('public.marketplace_items') IS NOT NULL THEN
    -- Scrub previously exposed contributor emails
    UPDATE public.marketplace_items SET user_email = '' WHERE COALESCE(user_email, '') <> '';

    CREATE OR REPLACE FUNCTION public.trg_mp_items_guard()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $fn$
    BEGIN
      IF public.is_civilmate_admin() OR current_setting('civilmate.internal_rpc', true) = '1' THEN
        RETURN NEW;
      END IF;

      IF TG_OP = 'INSERT' THEN
        NEW.user_id := auth.uid();
        NEW.user_email := '';
        NEW.admin_verified := false;
        NEW.admin_verified_by := '';
        NEW.admin_verified_at := NULL;
        NEW.imports_count := 0;
        NEW.approvals_count := 0;
        NEW.reviews_count := 0;
        NEW.avg_rating := 0.00;
        NEW.spam_reports_count := 0;
        NEW.status := 'active';
      ELSIF TG_OP = 'UPDATE' THEN
        NEW.user_id := OLD.user_id;
        NEW.user_email := '';
        NEW.admin_verified := OLD.admin_verified;
        NEW.admin_verified_by := OLD.admin_verified_by;
        NEW.admin_verified_at := OLD.admin_verified_at;
        NEW.imports_count := OLD.imports_count;
        NEW.approvals_count := OLD.approvals_count;
        NEW.reviews_count := OLD.reviews_count;
        NEW.avg_rating := OLD.avg_rating;
        NEW.spam_reports_count := OLD.spam_reports_count;
        NEW.status := OLD.status;
      END IF;
      NEW.updated_at := now();
      RETURN NEW;
    END;
    $fn$;

    DROP TRIGGER IF EXISTS trg_mp_items_guard ON public.marketplace_items;
    CREATE TRIGGER trg_mp_items_guard
      BEFORE INSERT OR UPDATE ON public.marketplace_items
      FOR EACH ROW EXECUTE FUNCTION public.trg_mp_items_guard();
  END IF;

  IF to_regclass('public.marketplace_reviews') IS NOT NULL THEN
    UPDATE public.marketplace_reviews SET user_email = '' WHERE COALESCE(user_email, '') <> '';
  END IF;

  IF to_regclass('public.marketplace_approvals') IS NOT NULL THEN
    UPDATE public.marketplace_approvals SET user_email = '' WHERE COALESCE(user_email, '') <> '';
  END IF;
END $$;

-- Re-define Marketplace SECURITY DEFINER RPCs with internal_rpc flag & no email storage
DO $$
BEGIN
  IF to_regclass('public.marketplace_items') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION public.mp_record_import(p_item_id uuid, p_mode text DEFAULT 'new_project')
    RETURNS jsonb
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $fn$
    DECLARE
      v_cnt int;
    BEGIN
      IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
      INSERT INTO public.marketplace_imports (item_id, user_id, import_mode)
      VALUES (p_item_id, auth.uid(), COALESCE(NULLIF(trim(p_mode), ''), 'new_project'));
      PERFORM set_config('civilmate.internal_rpc', '1', true);
      UPDATE public.marketplace_items
         SET imports_count = imports_count + 1, updated_at = now()
       WHERE id = p_item_id
       RETURNING imports_count INTO v_cnt;
      RETURN jsonb_build_object('imports_count', COALESCE(v_cnt, 0));
    END;
    $fn$;

    CREATE OR REPLACE FUNCTION public.mp_toggle_approval(p_item_id uuid)
    RETURNS jsonb
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $fn$
    DECLARE
      v_exists boolean;
      v_cnt int;
    BEGIN
      IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
      SELECT EXISTS(
        SELECT 1 FROM public.marketplace_approvals WHERE item_id = p_item_id AND user_id = auth.uid()
      ) INTO v_exists;
      IF v_exists THEN
        DELETE FROM public.marketplace_approvals WHERE item_id = p_item_id AND user_id = auth.uid();
      ELSE
        INSERT INTO public.marketplace_approvals (item_id, user_id, user_email)
        VALUES (p_item_id, auth.uid(), '')
        ON CONFLICT DO NOTHING;
      END IF;
      SELECT count(*)::int INTO v_cnt FROM public.marketplace_approvals WHERE item_id = p_item_id;
      PERFORM set_config('civilmate.internal_rpc', '1', true);
      UPDATE public.marketplace_items SET approvals_count = v_cnt, updated_at = now() WHERE id = p_item_id;
      RETURN jsonb_build_object('approved', NOT v_exists, 'approvals_count', v_cnt);
    END;
    $fn$;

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
    AS $fn$
    DECLARE
      v_cnt int;
      v_avg numeric(3,2);
    BEGIN
      IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
      IF p_rating < 1 OR p_rating > 5 THEN RAISE EXCEPTION 'Rating must be 1 to 5'; END IF;
      INSERT INTO public.marketplace_reviews (item_id, user_id, user_email, author_name, rating, comment)
      VALUES (p_item_id, auth.uid(), '', COALESCE(NULLIF(trim(p_author_name), ''), 'Engineer'), p_rating, COALESCE(p_comment, ''))
      ON CONFLICT (item_id, user_id)
      DO UPDATE SET
        user_email = '',
        rating = EXCLUDED.rating,
        comment = EXCLUDED.comment,
        author_name = EXCLUDED.author_name,
        updated_at = now();
      SELECT count(*)::int, COALESCE(round(avg(rating)::numeric, 2), 0.00)
        INTO v_cnt, v_avg
        FROM public.marketplace_reviews
       WHERE item_id = p_item_id;
      PERFORM set_config('civilmate.internal_rpc', '1', true);
      UPDATE public.marketplace_items
         SET reviews_count = v_cnt, avg_rating = v_avg, updated_at = now()
       WHERE id = p_item_id;
      RETURN jsonb_build_object('reviews_count', v_cnt, 'avg_rating', v_avg);
    END;
    $fn$;

    CREATE OR REPLACE FUNCTION public.mp_report_spam(
      p_item_id uuid,
      p_reason text DEFAULT 'Spam / Irrelevant',
      p_details text DEFAULT ''
    )
    RETURNS jsonb
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $fn$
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
      PERFORM set_config('civilmate.internal_rpc', '1', true);
      UPDATE public.marketplace_items
         SET spam_reports_count = v_cnt,
             status = CASE WHEN v_cnt >= 3 AND NOT admin_verified THEN 'flagged' ELSE status END,
             updated_at = now()
       WHERE id = p_item_id
       RETURNING status INTO v_status;
      RETURN jsonb_build_object('spam_reports_count', v_cnt, 'status', COALESCE(v_status, 'active'));
    END;
    $fn$;
  END IF;
END $$;

-- 3. user_profiles Privilege-Escalation Guard (adapts to existing optional columns)
DO $$
DECLARE
  v_has_status boolean;
  v_has_role boolean;
  v_has_tier boolean;
  v_has_reason boolean;
  v_has_email boolean;
  v_ins text := 'NEW.id := auth.uid();' || E'\n';
  v_upd text := 'NEW.id := OLD.id;' || E'\n';
  v_fn  text;
BEGIN
  IF to_regclass('public.user_profiles') IS NULL THEN
    RETURN;
  END IF;

  SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='user_profiles' AND column_name='status') INTO v_has_status;
  SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='user_profiles' AND column_name='role') INTO v_has_role;
  SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='user_profiles' AND column_name='subscription_tier') INTO v_has_tier;
  SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='user_profiles' AND column_name='block_reason') INTO v_has_reason;
  SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='user_profiles' AND column_name='email') INTO v_has_email;

  IF v_has_email THEN
    v_upd := v_upd || 'NEW.email := OLD.email;' || E'\n';
  END IF;
  IF v_has_status THEN
    v_ins := v_ins || $s$IF lower(COALESCE(NEW.status, '')) IN ('approved', 'blocked') THEN NEW.status := 'waitlisted'; END IF;$s$ || E'\n';
    v_upd := v_upd || $s$IF lower(COALESCE(OLD.status, '')) = 'blocked' THEN NEW.status := OLD.status; ELSIF lower(COALESCE(NEW.status, '')) NOT IN ('none', 'waitlisted', 'opted_out', '') AND NEW.status IS DISTINCT FROM OLD.status THEN NEW.status := OLD.status; END IF;$s$ || E'\n';
  END IF;
  IF v_has_role THEN
    v_ins := v_ins || $s$NEW.role := 'user';$s$ || E'\n';
    v_upd := v_upd || $s$NEW.role := OLD.role;$s$ || E'\n';
  END IF;
  IF v_has_tier THEN
    v_ins := v_ins || $s$NEW.subscription_tier := 'free';$s$ || E'\n';
    v_upd := v_upd || $s$NEW.subscription_tier := OLD.subscription_tier;$s$ || E'\n';
  END IF;
  IF v_has_reason THEN
    v_ins := v_ins || $s$NEW.block_reason := '';$s$ || E'\n';
    v_upd := v_upd || $s$NEW.block_reason := OLD.block_reason;$s$ || E'\n';
  END IF;

  v_fn := format($tpl$
    CREATE OR REPLACE FUNCTION public.trg_user_profiles_guard()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $body$
    BEGIN
      IF public.is_civilmate_admin() OR auth.uid() IS NULL THEN
        RETURN NEW;
      END IF;
      IF TG_OP = 'INSERT' THEN
        %s
      ELSIF TG_OP = 'UPDATE' THEN
        %s
      END IF;
      RETURN NEW;
    END;
    $body$;
  $tpl$, v_ins, v_upd);

  EXECUTE v_fn;

  DROP TRIGGER IF EXISTS trg_user_profiles_guard ON public.user_profiles;
  CREATE TRIGGER trg_user_profiles_guard
    BEFORE INSERT OR UPDATE ON public.user_profiles
    FOR EACH ROW EXECUTE FUNCTION public.trg_user_profiles_guard();
END $$;

-- 4. Strict RLS Policy Reset on Core Tables
DO $$
DECLARE
  pol record;
  v_has_uid boolean;
  v_has_email boolean;
  v_has_status boolean;
BEGIN
  -- 4a. public.user_profiles
  IF to_regclass('public.user_profiles') IS NOT NULL THEN
    ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='user_profiles' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.user_profiles', pol.policyname);
    END LOOP;
    CREATE POLICY "up_select_own_or_admin" ON public.user_profiles FOR SELECT TO authenticated
      USING (auth.uid() = id OR public.is_civilmate_admin());
    CREATE POLICY "up_insert_own" ON public.user_profiles FOR INSERT TO authenticated
      WITH CHECK (auth.uid() = id);
    CREATE POLICY "up_update_own_or_admin" ON public.user_profiles FOR UPDATE TO authenticated
      USING (auth.uid() = id OR public.is_civilmate_admin())
      WITH CHECK (auth.uid() = id OR public.is_civilmate_admin());
    CREATE POLICY "up_delete_admin" ON public.user_profiles FOR DELETE TO authenticated
      USING (public.is_civilmate_admin());
  END IF;

  -- 4b. public.user_projects
  IF to_regclass('public.user_projects') IS NOT NULL THEN
    ALTER TABLE public.user_projects ENABLE ROW LEVEL SECURITY;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='user_projects' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.user_projects', pol.policyname);
    END LOOP;
    CREATE POLICY "uproj_own_or_admin" ON public.user_projects FOR ALL TO authenticated
      USING (auth.uid() = user_id OR public.is_civilmate_admin())
      WITH CHECK (auth.uid() = user_id OR public.is_civilmate_admin());
  END IF;

  -- 4c. public.beta_feedback
  IF to_regclass('public.beta_feedback') IS NOT NULL THEN
    ALTER TABLE public.beta_feedback ENABLE ROW LEVEL SECURITY;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='beta_feedback' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.beta_feedback', pol.policyname);
    END LOOP;
    CREATE POLICY "fb_select_own_or_admin" ON public.beta_feedback FOR SELECT TO authenticated
      USING (lower(COALESCE(user_email, '')) = lower(COALESCE(auth.jwt()->>'email', '')) OR public.is_civilmate_admin());
    CREATE POLICY "fb_insert_own" ON public.beta_feedback FOR INSERT TO authenticated
      WITH CHECK (lower(COALESCE(user_email, '')) = lower(COALESCE(auth.jwt()->>'email', '')));
    CREATE POLICY "fb_update_admin" ON public.beta_feedback FOR UPDATE TO authenticated
      USING (public.is_civilmate_admin()) WITH CHECK (public.is_civilmate_admin());
    CREATE POLICY "fb_delete_admin" ON public.beta_feedback FOR DELETE TO authenticated
      USING (public.is_civilmate_admin());
  END IF;

  -- 4d. public.staged_exports
  IF to_regclass('public.staged_exports') IS NOT NULL THEN
    ALTER TABLE public.staged_exports ENABLE ROW LEVEL SECURITY;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='staged_exports' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.staged_exports', pol.policyname);
    END LOOP;
    SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='staged_exports' AND column_name='user_id') INTO v_has_uid;
    SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='staged_exports' AND column_name='user_email') INTO v_has_email;
    IF v_has_uid AND v_has_email THEN
      CREATE POLICY "sexp_own_or_admin" ON public.staged_exports FOR ALL TO authenticated
        USING (auth.uid() = user_id OR lower(COALESCE(user_email, '')) = lower(COALESCE(auth.jwt()->>'email', '')) OR public.is_civilmate_admin())
        WITH CHECK (auth.uid() = user_id OR lower(COALESCE(user_email, '')) = lower(COALESCE(auth.jwt()->>'email', '')) OR public.is_civilmate_admin());
    ELSIF v_has_email THEN
      CREATE POLICY "sexp_own_or_admin" ON public.staged_exports FOR ALL TO authenticated
        USING (lower(COALESCE(user_email, '')) = lower(COALESCE(auth.jwt()->>'email', '')) OR public.is_civilmate_admin())
        WITH CHECK (lower(COALESCE(user_email, '')) = lower(COALESCE(auth.jwt()->>'email', '')) OR public.is_civilmate_admin());
    ELSIF v_has_uid THEN
      CREATE POLICY "sexp_own_or_admin" ON public.staged_exports FOR ALL TO authenticated
        USING (auth.uid() = user_id OR public.is_civilmate_admin())
        WITH CHECK (auth.uid() = user_id OR public.is_civilmate_admin());
    END IF;
  END IF;

  -- 4e. public.staged_imports
  IF to_regclass('public.staged_imports') IS NOT NULL THEN
    ALTER TABLE public.staged_imports ENABLE ROW LEVEL SECURITY;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='staged_imports' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.staged_imports', pol.policyname);
    END LOOP;
    SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='staged_imports' AND column_name='user_id') INTO v_has_uid;
    SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='staged_imports' AND column_name='user_email') INTO v_has_email;
    IF v_has_uid AND v_has_email THEN
      CREATE POLICY "simp_own_or_admin" ON public.staged_imports FOR ALL TO authenticated
        USING (auth.uid() = user_id OR lower(COALESCE(user_email, '')) = lower(COALESCE(auth.jwt()->>'email', '')) OR public.is_civilmate_admin())
        WITH CHECK (auth.uid() = user_id OR lower(COALESCE(user_email, '')) = lower(COALESCE(auth.jwt()->>'email', '')) OR public.is_civilmate_admin());
    ELSIF v_has_email THEN
      CREATE POLICY "simp_own_or_admin" ON public.staged_imports FOR ALL TO authenticated
        USING (lower(COALESCE(user_email, '')) = lower(COALESCE(auth.jwt()->>'email', '')) OR public.is_civilmate_admin())
        WITH CHECK (lower(COALESCE(user_email, '')) = lower(COALESCE(auth.jwt()->>'email', '')) OR public.is_civilmate_admin());
    ELSIF v_has_uid THEN
      CREATE POLICY "simp_own_or_admin" ON public.staged_imports FOR ALL TO authenticated
        USING (auth.uid() = user_id OR public.is_civilmate_admin())
        WITH CHECK (auth.uid() = user_id OR public.is_civilmate_admin());
    END IF;
  END IF;

  -- 4f. public.civilmate_documents (public read of active/under_review; admin-only direct writes)
  IF to_regclass('public.civilmate_documents') IS NOT NULL THEN
    ALTER TABLE public.civilmate_documents ENABLE ROW LEVEL SECURITY;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='civilmate_documents' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.civilmate_documents', pol.policyname);
    END LOOP;
    SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='civilmate_documents' AND column_name='status') INTO v_has_status;
    IF v_has_status THEN
      CREATE POLICY "docs_public_read" ON public.civilmate_documents FOR SELECT TO anon, authenticated
        USING (COALESCE(status, 'active') IN ('active', 'under_review') OR public.is_civilmate_admin());
    ELSE
      CREATE POLICY "docs_public_read" ON public.civilmate_documents FOR SELECT TO anon, authenticated
        USING (true);
    END IF;
    CREATE POLICY "docs_admin_insert" ON public.civilmate_documents FOR INSERT TO authenticated
      WITH CHECK (public.is_civilmate_admin());
    CREATE POLICY "docs_admin_update" ON public.civilmate_documents FOR UPDATE TO authenticated
      USING (public.is_civilmate_admin()) WITH CHECK (public.is_civilmate_admin());
    CREATE POLICY "docs_admin_delete" ON public.civilmate_documents FOR DELETE TO authenticated
      USING (public.is_civilmate_admin());
  END IF;
END $$;
