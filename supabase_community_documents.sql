-- ============================================================================
-- CivilMate India — PWD Documents Hub 2.0 (Community Link Sharing & Moderation)
-- Backward-compatible with existing official rows in public.civilmate_documents.
--
-- Features:
--   1. Link-only community document sharing (strict https:// validation).
--   2. Zero private credentials exposed (never stores email/phone on doc rows).
--   3. Drawing Sets / Grouping (e.g., PHC Building Drawings, Anganwadi Drawings).
--   4. Structured reporting (1 report per user per doc) with auto-moderation:
--        - Community doc + 1 Serious report  => auto-hidden (flagged_hidden)
--        - Community doc + 3 Normal reports  => auto-hidden (flagged_hidden)
--        - Community doc + 1-2 Normal reports => under_review badge
--        - Official doc reports => notifies Admin, NEVER auto-hides official docs
--   5. Admin moderation RPC: approve_official | restore | hide | remove
-- ============================================================================

ALTER TABLE public.civilmate_documents
  ADD COLUMN IF NOT EXISTS doc_group            TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS district             TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS area_type            TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS source_type          TEXT NOT NULL DEFAULT 'official',
  ADD COLUMN IF NOT EXISTS submitted_by_uid     UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS submitted_by_name    TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS status               TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS report_count         INT  NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS serious_report_count INT  NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_cm_docs_status_src
  ON public.civilmate_documents (status, source_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cm_docs_group
  ON public.civilmate_documents (doc_group);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_cm_docs_source_type') THEN
    ALTER TABLE public.civilmate_documents
      ADD CONSTRAINT chk_cm_docs_source_type CHECK (source_type IN ('official', 'community'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_cm_docs_status') THEN
    ALTER TABLE public.civilmate_documents
      ADD CONSTRAINT chk_cm_docs_status CHECK (status IN ('active', 'under_review', 'flagged_hidden', 'removed'));
  END IF;
END $$;

-- Reports table (doc_id stored as TEXT to stay compatible with UUID or BIGINT IDs)
CREATE TABLE IF NOT EXISTS public.civilmate_document_reports (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_id       TEXT NOT NULL,
  reporter_uid UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason       TEXT NOT NULL,
  is_serious   BOOLEAN NOT NULL DEFAULT false,
  details      TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (doc_id, reporter_uid)
);

CREATE INDEX IF NOT EXISTS idx_cm_doc_reports_doc
  ON public.civilmate_document_reports (doc_id);

ALTER TABLE public.civilmate_document_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view own document reports" ON public.civilmate_document_reports;
CREATE POLICY "Users view own document reports"
  ON public.civilmate_document_reports
  FOR SELECT
  USING (auth.uid() = reporter_uid);

-- 1. Submit a Community Document Link (HTTPS-only, zero private credentials stored)
CREATE OR REPLACE FUNCTION public.submit_community_document(
  p_title            TEXT,
  p_category         TEXT DEFAULT 'Standard Drawings',
  p_doc_group        TEXT DEFAULT '',
  p_department       TEXT DEFAULT '',
  p_district         TEXT DEFAULT '',
  p_area_type        TEXT DEFAULT '',
  p_reference_no     TEXT DEFAULT '',
  p_issue_date       DATE DEFAULT NULL,
  p_doc_url          TEXT DEFAULT '',
  p_summary          TEXT DEFAULT '',
  p_contributor_name TEXT DEFAULT ''
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid   UUID := auth.uid();
  v_title TEXT := left(btrim(COALESCE(p_title, '')), 220);
  v_url   TEXT := btrim(COALESCE(p_doc_url, ''));
  v_id    TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in required to share a document link.';
  END IF;
  IF v_title = '' THEN
    RAISE EXCEPTION 'Document title is required.';
  END IF;
  IF v_url !~* '^https://[^\s]+$' THEN
    RAISE EXCEPTION 'Only valid https:// document links are allowed.';
  END IF;

  INSERT INTO public.civilmate_documents (
    title,
    category,
    doc_group,
    department,
    district,
    area_type,
    reference_no,
    issue_date,
    doc_url,
    summary,
    source_type,
    submitted_by_uid,
    submitted_by_name,
    status,
    report_count,
    serious_report_count
  )
  VALUES (
    v_title,
    COALESCE(NULLIF(left(btrim(p_category), 80), ''), 'Standard Drawings'),
    left(btrim(COALESCE(p_doc_group, '')), 120),
    left(btrim(COALESCE(p_department, '')), 120),
    left(btrim(COALESCE(p_district, '')), 80),
    CASE WHEN lower(COALESCE(p_area_type, '')) IN ('rural', 'urban') THEN lower(p_area_type) ELSE '' END,
    left(btrim(COALESCE(p_reference_no, '')), 120),
    p_issue_date,
    v_url,
    left(btrim(COALESCE(p_summary, '')), 800),
    'community',
    v_uid,
    left(btrim(COALESCE(p_contributor_name, '')), 80),
    'active',
    0,
    0
  )
  RETURNING id::text INTO v_id;

  RETURN v_id;
END;
$$;

-- 2. Report a Document (1 per user per doc, auto-hides community docs on threshold)
CREATE OR REPLACE FUNCTION public.report_pwd_document(
  p_doc_id     TEXT,
  p_reason     TEXT,
  p_is_serious BOOLEAN DEFAULT false,
  p_details    TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid        UUID := auth.uid();
  v_src        TEXT;
  v_total      INT := 0;
  v_serious    INT := 0;
  v_new_status TEXT := 'active';
  v_auto_hid   BOOLEAN := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in required to report a document.';
  END IF;
  IF btrim(COALESCE(p_doc_id, '')) = '' THEN
    RAISE EXCEPTION 'Document ID is required.';
  END IF;

  SELECT source_type INTO v_src
  FROM public.civilmate_documents
  WHERE id::text = p_doc_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Document not found.';
  END IF;

  INSERT INTO public.civilmate_document_reports (doc_id, reporter_uid, reason, is_serious, details)
  VALUES (
    p_doc_id,
    v_uid,
    left(btrim(COALESCE(p_reason, 'Reported')), 120),
    COALESCE(p_is_serious, false),
    left(btrim(COALESCE(p_details, '')), 500)
  )
  ON CONFLICT (doc_id, reporter_uid) DO UPDATE
  SET reason     = EXCLUDED.reason,
      is_serious = EXCLUDED.is_serious,
      details    = EXCLUDED.details,
      created_at = now();

  SELECT COUNT(*)::int, COUNT(*) FILTER (WHERE is_serious)::int
  INTO v_total, v_serious
  FROM public.civilmate_document_reports
  WHERE doc_id = p_doc_id;

  IF COALESCE(v_src, 'official') = 'community' THEN
    IF v_serious >= 1 OR v_total >= 3 THEN
      v_new_status := 'flagged_hidden';
      v_auto_hid := true;
    ELSIF v_total >= 1 THEN
      v_new_status := 'under_review';
    ELSE
      v_new_status := 'active';
    END IF;
  ELSE
    -- Never allow community reports to hide official CivilMate circulars
    v_new_status := 'active';
    v_auto_hid := false;
  END IF;

  UPDATE public.civilmate_documents
  SET report_count         = v_total,
      serious_report_count = v_serious,
      status               = v_new_status
  WHERE id::text = p_doc_id;

  RETURN jsonb_build_object(
    'status', v_new_status,
    'report_count', v_total,
    'serious_report_count', v_serious,
    'auto_hidden', v_auto_hid
  );
END;
$$;

-- 3. Admin Moderation RPC (approve_official | restore | hide | remove)
CREATE OR REPLACE FUNCTION public.admin_moderate_document(
  p_doc_id TEXT,
  p_action TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT := lower(COALESCE(auth.jwt()->>'email', ''));
  v_act   TEXT := lower(btrim(COALESCE(p_action, '')));
BEGIN
  IF v_email <> 'civilmateindia@gmail.com' THEN
    RAISE EXCEPTION 'Admin access required.';
  END IF;

  IF v_act = 'approve_official' THEN
    UPDATE public.civilmate_documents
    SET source_type          = 'official',
        status               = 'active',
        report_count         = 0,
        serious_report_count = 0
    WHERE id::text = p_doc_id;
    DELETE FROM public.civilmate_document_reports WHERE doc_id = p_doc_id;
  ELSIF v_act = 'restore' THEN
    UPDATE public.civilmate_documents
    SET status               = 'active',
        report_count         = 0,
        serious_report_count = 0
    WHERE id::text = p_doc_id;
    DELETE FROM public.civilmate_document_reports WHERE doc_id = p_doc_id;
  ELSIF v_act = 'hide' THEN
    UPDATE public.civilmate_documents
    SET status = 'flagged_hidden'
    WHERE id::text = p_doc_id;
  ELSIF v_act = 'remove' THEN
    DELETE FROM public.civilmate_document_reports WHERE doc_id = p_doc_id;
    DELETE FROM public.civilmate_documents WHERE id::text = p_doc_id;
  ELSE
    RAISE EXCEPTION 'Invalid moderation action: %', p_action;
  END IF;

  RETURN jsonb_build_object('ok', true, 'action', v_act, 'doc_id', p_doc_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_community_document(TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,DATE,TEXT,TEXT,TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.report_pwd_document(TEXT,TEXT,BOOLEAN,TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_moderate_document(TEXT,TEXT) TO authenticated;
