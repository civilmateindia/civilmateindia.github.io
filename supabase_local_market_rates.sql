-- ============================================================================
-- CivilMate India — Local / Market Rates Library (MCD / LCD / PMCD)
-- Purpose:
--   Store each engineer's local market rates (linked to Haryana HSR Ch. 1 & 2
--   resources with unit normalization & freshness tracking) and expose ONLY
--   100% anonymized district-level aggregates to the Community Rate Map &
--   Marketplace.
--
-- Freshness Rule:
--   - <= 90 days  : Fresh
--   - 91-180 days : Aging (3+ mo)
--   - 181-365 days: Outdated (6+ mo)
--   - > 365 days  : Expired (AUTOMATICALLY EXCLUDED from Community & Marketplace)
--
-- Privacy:
--   Raw rows in public.user_local_rates are strictly private to auth.uid().
--   Cross-user reads happen ONLY via SECURITY DEFINER aggregate RPCs with
--   zero user emails, names, IDs, or project names.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_local_rates (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  resource_code   TEXT NOT NULL,
  resource_name   TEXT NOT NULL DEFAULT '',
  category        TEXT NOT NULL DEFAULT 'Material' CHECK (category IN ('Material', 'Labour', 'Machinery')),
  hsr_unit        TEXT NOT NULL DEFAULT '',
  hsr_rate        NUMERIC(14,2) NOT NULL DEFAULT 0,
  local_unit      TEXT NOT NULL DEFAULT '',
  conv_factor     NUMERIC(14,6) NOT NULL DEFAULT 1,
  local_rate      NUMERIC(14,2) NOT NULL DEFAULT 0,
  canonical_rate  NUMERIC(14,2) GENERATED ALWAYS AS (
    ROUND((local_rate * CASE WHEN conv_factor > 0 THEN conv_factor ELSE 1 END)::numeric, 2)
  ) STORED,
  gst_mode        TEXT NOT NULL DEFAULT 'excl' CHECK (gst_mode IN ('excl', 'incl')),
  district        TEXT NOT NULL DEFAULT '',
  block_tehsil    TEXT NOT NULL DEFAULT '',
  dept            TEXT NOT NULL DEFAULT 'Haryana PWD (B&R)',
  area_type       TEXT NOT NULL DEFAULT 'rural' CHECK (area_type IN ('rural', 'urban')),
  brand_source    TEXT NOT NULL DEFAULT '',
  rate_date       DATE NOT NULL DEFAULT CURRENT_DATE,
  share_community BOOLEAN NOT NULL DEFAULT true,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_local_rates_uniq
  ON public.user_local_rates (user_id, upper(resource_code), lower(district), lower(block_tehsil), area_type);

CREATE INDEX IF NOT EXISTS idx_user_local_rates_comm
  ON public.user_local_rates (upper(resource_code), district, rate_date DESC)
  WHERE share_community = true;

ALTER TABLE public.user_local_rates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own local rates" ON public.user_local_rates;
CREATE POLICY "Users manage own local rates"
  ON public.user_local_rates
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Anonymized Haryana 23-District (incl. Hansi) Market Rate Map RPC
-- Hard-caps max age at 365 days (expired >1 yr rates are NEVER returned).
CREATE OR REPLACE FUNCTION public.get_haryana_market_rates(
  p_resource_code TEXT,
  p_dept          TEXT DEFAULT 'all',
  p_area          TEXT DEFAULT 'all',
  p_max_age_days  INT  DEFAULT 365
)
RETURNS TABLE (
  district         TEXT,
  avg_rate         NUMERIC(14,2),
  median_rate      NUMERIC(14,2),
  min_rate         NUMERIC(14,2),
  max_rate         NUMERIC(14,2),
  sample_count     INT,
  latest_rate_date DATE,
  oldest_age_days  INT,
  blocks_json      JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_days INT := LEAST(GREATEST(COALESCE(p_max_age_days, 365), 1), 365);
  v_code TEXT := upper(btrim(COALESCE(p_resource_code, '')));
BEGIN
  IF v_code = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH fresh AS (
    SELECT
      ulr.district AS d_name,
      ulr.user_id,
      btrim(ulr.block_tehsil) AS block_name,
      ulr.canonical_rate,
      ulr.rate_date,
      (CURRENT_DATE - ulr.rate_date)::int AS age_days
    FROM public.user_local_rates ulr
    WHERE ulr.share_community = true
      AND ulr.canonical_rate > 0
      AND btrim(ulr.district) <> ''
      AND upper(btrim(ulr.resource_code)) = v_code
      AND ulr.rate_date >= (CURRENT_DATE - v_days)
      AND (lower(COALESCE(p_dept, 'all')) = 'all' OR lower(ulr.dept) = lower(p_dept))
      AND (lower(COALESCE(p_area, 'all')) = 'all' OR lower(ulr.area_type) = lower(p_area))
  ),
  per_user_dist AS (
    SELECT DISTINCT ON (f.d_name, f.user_id)
      f.d_name,
      f.user_id,
      f.block_name,
      f.canonical_rate,
      f.rate_date,
      f.age_days
    FROM fresh f
    ORDER BY f.d_name, f.user_id, f.rate_date DESC
  ),
  dist_keys AS (
    SELECT DISTINCT pud.d_name FROM per_user_dist pud
  ),
  block_agg AS (
    SELECT
      dk.d_name,
      jsonb_agg(
        jsonb_build_object(
          'block', b.blk,
          'avg_rate', b.b_avg,
          'count', b.b_cnt
        ) ORDER BY b.b_cnt DESC, b.blk
      ) AS b_json
    FROM dist_keys dk
    CROSS JOIN LATERAL (
      SELECT
        COALESCE(NULLIF(p2.block_name, ''), 'Unspecified') AS blk,
        ROUND(AVG(p2.canonical_rate)::numeric, 2) AS b_avg,
        COUNT(*)::int AS b_cnt
      FROM per_user_dist p2
      WHERE p2.d_name = dk.d_name
      GROUP BY 1
    ) b
    GROUP BY dk.d_name
  )
  SELECT
    p.d_name::text AS district,
    ROUND(AVG(p.canonical_rate)::numeric, 2) AS avg_rate,
    ROUND((PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY p.canonical_rate))::numeric, 2) AS median_rate,
    ROUND(MIN(p.canonical_rate)::numeric, 2) AS min_rate,
    ROUND(MAX(p.canonical_rate)::numeric, 2) AS max_rate,
    COUNT(*)::int AS sample_count,
    MAX(p.rate_date) AS latest_rate_date,
    MAX(p.age_days)::int AS oldest_age_days,
    COALESCE(ba.b_json, '[]'::jsonb) AS blocks_json
  FROM per_user_dist p
  LEFT JOIN block_agg ba ON ba.d_name = p.d_name
  GROUP BY p.d_name, ba.b_json
  ORDER BY p.d_name;
END;
$$;

-- Anonymized District Summary RPC (1-click pull of fresh community averages into Local Rates / Abstract)
CREATE OR REPLACE FUNCTION public.get_haryana_district_summary(
  p_district     TEXT DEFAULT 'all',
  p_dept         TEXT DEFAULT 'all',
  p_area         TEXT DEFAULT 'all',
  p_max_age_days INT  DEFAULT 365
)
RETURNS TABLE (
  resource_code    TEXT,
  resource_name    TEXT,
  category         TEXT,
  hsr_unit         TEXT,
  hsr_rate         NUMERIC(14,2),
  avg_rate         NUMERIC(14,2),
  median_rate      NUMERIC(14,2),
  sample_count     INT,
  latest_rate_date DATE
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days INT := LEAST(GREATEST(COALESCE(p_max_age_days, 365), 1), 365);
BEGIN
  RETURN QUERY
  WITH fresh AS (
    SELECT
      upper(btrim(ulr.resource_code)) AS r_code,
      ulr.resource_name,
      ulr.category,
      ulr.hsr_unit,
      ulr.hsr_rate,
      ulr.user_id,
      ulr.canonical_rate,
      ulr.rate_date
    FROM public.user_local_rates ulr
    WHERE ulr.share_community = true
      AND ulr.canonical_rate > 0
      AND btrim(ulr.district) <> ''
      AND ulr.rate_date >= (CURRENT_DATE - v_days)
      AND (lower(COALESCE(p_district, 'all')) = 'all' OR lower(ulr.district) = lower(p_district))
      AND (lower(COALESCE(p_dept, 'all')) = 'all' OR lower(ulr.dept) = lower(p_dept))
      AND (lower(COALESCE(p_area, 'all')) = 'all' OR lower(ulr.area_type) = lower(p_area))
  ),
  dedup AS (
    SELECT DISTINCT ON (f.r_code, f.user_id)
      f.*
    FROM fresh f
    ORDER BY f.r_code, f.user_id, f.rate_date DESC
  )
  SELECT
    d.r_code AS resource_code,
    MAX(d.resource_name) AS resource_name,
    MAX(d.category) AS category,
    MAX(d.hsr_unit) AS hsr_unit,
    MAX(d.hsr_rate)::numeric(14,2) AS hsr_rate,
    ROUND(AVG(d.canonical_rate)::numeric, 2) AS avg_rate,
    ROUND((PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY d.canonical_rate))::numeric, 2) AS median_rate,
    COUNT(*)::int AS sample_count,
    MAX(d.rate_date) AS latest_rate_date
  FROM dedup d
  GROUP BY d.r_code
  ORDER BY COUNT(*) DESC, d.r_code;
END;
$$;

REVOKE ALL ON FUNCTION public.get_haryana_market_rates(TEXT, TEXT, TEXT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_haryana_market_rates(TEXT, TEXT, TEXT, INT) TO authenticated;
REVOKE ALL ON FUNCTION public.get_haryana_district_summary(TEXT, TEXT, TEXT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_haryana_district_summary(TEXT, TEXT, TEXT, INT) TO authenticated;
