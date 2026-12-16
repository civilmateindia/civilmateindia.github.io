-- ============================================================================
-- CivilMate India: AOR-First Single-Source-of-Truth Schema Migration
-- Safe & Idempotent — Preserves existing mfd & lfd tables intact
-- ============================================================================
-- Architecture:
--   1. HSR_DB       : Master HSR catalog & amended Chapter 1/2 resource rates
--   2. mcd / lcd    : Base Chapter 1 (LB/JB Labour, PM Machinery) & Chapter 2 Materials
--   3. hsr_aor_sheets (AOR_HSR_DB) : Official HSR Item AOR recipes (single source of truth)
--   4. NS_DB        : Non-Scheduled SOR catalog with embedded AOR JSONB (analysis)
-- ============================================================================

-- 1. Ensure hsr_aor_sheets (AOR_HSR_DB) has source/version columns & read access
DO $$
BEGIN
  IF to_regclass('public.hsr_aor_sheets') IS NOT NULL THEN
    ALTER TABLE public.hsr_aor_sheets
      ADD COLUMN IF NOT EXISTS source text DEFAULT 'HSR 2021',
      ADD COLUMN IF NOT EXISTS pmfd_count int NOT NULL DEFAULT 0;

    DROP POLICY IF EXISTS "hsr_aor_select" ON public.hsr_aor_sheets;
    CREATE POLICY "hsr_aor_select" ON public.hsr_aor_sheets
      FOR SELECT TO anon, authenticated
      USING (true);
  END IF;
END $$;

-- 2. Add AOR_NS_DB storage (`analysis` jsonb) directly onto public."NS_DB"
DO $$
BEGIN
  IF to_regclass('public."NS_DB"') IS NOT NULL THEN
    ALTER TABLE public."NS_DB"
      ADD COLUMN IF NOT EXISTS analysis jsonb;
  ELSIF to_regclass('public.ns_db') IS NOT NULL THEN
    ALTER TABLE public.ns_db
      ADD COLUMN IF NOT EXISTS analysis jsonb;
  END IF;
END $$;

-- 3. Auto-derived SQL View from AOR_HSR_DB (hsr_aor_sheets) — zero manual MFD/LFD sync drift
--    NOTE: Existing public.mfd & public.lfd are NOT modified or deleted.
DO $$
BEGIN
  IF to_regclass('public.hsr_aor_sheets') IS NOT NULL THEN
    CREATE OR REPLACE VIEW public.v_aor_derived_factors AS
    SELECT
      s.hsr_item_code,
      upper(trim(COALESCE(r->>'code', ''))) AS resource_id,
      CASE
        WHEN upper(trim(COALESCE(r->>'code', ''))) ~ '^PM' THEN 'Machinery'
        WHEN upper(trim(COALESCE(r->>'code', ''))) ~ '^(LB|JB)' THEN 'Labour'
        WHEN lower(COALESCE(r->>'kind', '')) IN ('labour', 'machinery', 'hsr', 'hsr-w') THEN initcap(r->>'kind')
        ELSE 'Material'
      END AS resource_category,
      COALESCE(r->>'name', '') AS resource_name,
      COALESCE(r->>'unit', '') AS unit,
      round(((COALESCE(NULLIF(r->>'qty', ''), '0')::numeric) / GREATEST(COALESCE(s.base_qty, 1), 0.000001)), 6) AS factor,
      s.source
    FROM public.hsr_aor_sheets s
    CROSS JOIN LATERAL jsonb_array_elements(COALESCE(s.rows, '[]'::jsonb)) AS r
    WHERE trim(COALESCE(r->>'code', '')) <> ''
      AND lower(COALESCE(r->>'kind', '')) <> 'note'
      AND COALESCE(r->>'unit', '') <> '%'
      AND upper(trim(COALESCE(r->>'code', ''))) !~ '^LS'
      AND (COALESCE(NULLIF(r->>'qty', ''), '0')::numeric) <> 0;
  END IF;
END $$;
