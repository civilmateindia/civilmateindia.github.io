-- ============================================================================
-- CivilMate India — Anonymous Cross-User HSR Usage & Resource Factors Queue
-- Purpose:
--   Aggregate ONLY unique HSR item codes + anonymous usage counts across
--   all users' estimates, bills, and active marketplace packs so the Admin
--   can prioritize building Resource Factors (MFD / LFD / PMFD via AOR) for
--   the most-used items first.
--
-- Privacy:
--   Stores ZERO user emails, ZERO user IDs, ZERO project names, ZERO site data.
-- Access:
--   Strictly Admin-only (civilmateindia@gmail.com) via RLS + RPC guard.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.hsr_usage_queue (
  hsr_item_code   TEXT PRIMARY KEY,
  description     TEXT DEFAULT '',
  unit            TEXT DEFAULT '',
  est_count       INT  NOT NULL DEFAULT 0,
  bill_count      INT  NOT NULL DEFAULT 0,
  mp_count        INT  NOT NULL DEFAULT 0,
  total_uses      INT  NOT NULL DEFAULT 0,
  factor_status   TEXT NOT NULL DEFAULT 'pending' CHECK (factor_status IN ('pending', 'evaluated')),
  factor_source   TEXT DEFAULT '',
  mfd_count       INT  NOT NULL DEFAULT 0,
  lfd_count       INT  NOT NULL DEFAULT 0,
  pmfd_count      INT  NOT NULL DEFAULT 0,
  last_scanned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hsr_usage_queue_status_uses
  ON public.hsr_usage_queue (factor_status, total_uses DESC);

ALTER TABLE IF EXISTS public.hsr_aor_sheets
  ADD COLUMN IF NOT EXISTS pmfd_count INT NOT NULL DEFAULT 0;

ALTER TABLE public.hsr_usage_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin full access hsr_usage_queue" ON public.hsr_usage_queue;
CREATE POLICY "Admin full access hsr_usage_queue"
  ON public.hsr_usage_queue
  FOR ALL
  USING (lower(coalesce(auth.jwt() ->> 'email', '')) = 'civilmateindia@gmail.com')
  WITH CHECK (lower(coalesce(auth.jwt() ->> 'email', '')) = 'civilmateindia@gmail.com');

-- Admin-only SECURITY DEFINER aggregator RPC
CREATE OR REPLACE FUNCTION public.refresh_hsr_usage_queue()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_total INT := 0;
  v_pending INT := 0;
  v_eval INT := 0;
BEGIN
  IF v_email <> 'civilmateindia@gmail.com' THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  WITH est_codes AS (
    SELECT
      upper(btrim(regexp_replace(coalesce(it->>'code', it->>'itemNo', ''), '^HSR[\s:-]*', '', 'i'))) AS code,
      max(coalesce(it->>'desc', it->>'description', '')) AS sample_desc,
      max(coalesce(it->>'unit', '')) AS sample_unit,
      count(*)::int AS cnt
    FROM public.project_estimates pe
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(pe.data->'components') = 'array' THEN pe.data->'components' ELSE '[]'::jsonb END
    ) mc
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(mc->'subs') = 'array' THEN mc->'subs' ELSE '[]'::jsonb END
    ) sc
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(sc->'items') = 'array' THEN sc->'items' ELSE '[]'::jsonb END
    ) it
    WHERE coalesce((it->>'isNs')::boolean, false) = false
      AND coalesce(it->>'code', it->>'itemNo', '') <> ''
      AND upper(btrim(coalesce(it->>'code', it->>'itemNo', ''))) !~ '^NS($|[-_\s0-9])'
    GROUP BY 1
  ),
  bill_items_all AS (
    -- DNIT items
    SELECT it
    FROM public.project_bills pb
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(pb.data->'dnit'->'items') = 'array' THEN pb.data->'dnit'->'items' ELSE '[]'::jsonb END
    ) it
    UNION ALL
    -- Active single bill
    SELECT it
    FROM public.project_bills pb
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(pb.data->'bill'->'items') = 'array' THEN pb.data->'bill'->'items' ELSE '[]'::jsonb END
    ) it
    UNION ALL
    -- Multi-bill tabs
    SELECT it
    FROM public.project_bills pb
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(pb.data->'bills') = 'array' THEN pb.data->'bills' ELSE '[]'::jsonb END
    ) bl
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(bl->'items') = 'array' THEN bl->'items' ELSE '[]'::jsonb END
    ) it
    UNION ALL
    -- Variations
    SELECT it
    FROM public.project_bills pb
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(pb.data->'variations') = 'array' THEN pb.data->'variations' ELSE '[]'::jsonb END
    ) vr
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(vr->'items') = 'array' THEN vr->'items' ELSE '[]'::jsonb END
    ) it
  ),
  bill_codes AS (
    SELECT
      upper(btrim(regexp_replace(coalesce(it->>'code', it->>'itemNo', ''), '^HSR[\s:-]*', '', 'i'))) AS code,
      max(coalesce(it->>'desc', it->>'description', '')) AS sample_desc,
      max(coalesce(it->>'unit', '')) AS sample_unit,
      count(*)::int AS cnt
    FROM bill_items_all
    WHERE coalesce((it->>'isNs')::boolean, false) = false
      AND coalesce(it->>'code', it->>'itemNo', '') <> ''
      AND upper(btrim(coalesce(it->>'code', it->>'itemNo', ''))) !~ '^NS($|[-_\s0-9])'
    GROUP BY 1
  ),
  mp_codes AS (
    SELECT
      upper(btrim(regexp_replace(coalesce(it->>'code', it->>'itemNo', ''), '^HSR[\s:-]*', '', 'i'))) AS code,
      max(coalesce(it->>'desc', it->>'description', '')) AS sample_desc,
      max(coalesce(it->>'unit', '')) AS sample_unit,
      count(*)::int AS cnt
    FROM public.marketplace_items mp
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(mp.payload->'estimate'->'components') = 'array' THEN mp.payload->'estimate'->'components' ELSE '[]'::jsonb END
    ) mc
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(mc->'subs') = 'array' THEN mc->'subs' ELSE '[]'::jsonb END
    ) sc
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(sc->'items') = 'array' THEN sc->'items' ELSE '[]'::jsonb END
    ) it
    WHERE mp.status = 'active'
      AND coalesce((it->>'isNs')::boolean, false) = false
      AND coalesce(it->>'code', it->>'itemNo', '') <> ''
      AND upper(btrim(coalesce(it->>'code', it->>'itemNo', ''))) !~ '^NS($|[-_\s0-9])'
    GROUP BY 1
  ),
  merged AS (
    SELECT
      coalesce(e.code, b.code, m.code) AS code,
      coalesce(nullif(e.sample_desc,''), nullif(b.sample_desc,''), nullif(m.sample_desc,''), '') AS sample_desc,
      coalesce(nullif(e.sample_unit,''), nullif(b.sample_unit,''), nullif(m.sample_unit,''), '') AS sample_unit,
      coalesce(e.cnt, 0) AS est_count,
      coalesce(b.cnt, 0) AS bill_count,
      coalesce(m.cnt, 0) AS mp_count,
      (coalesce(e.cnt, 0) + coalesce(b.cnt, 0) + coalesce(m.cnt, 0)) AS total_uses
    FROM est_codes e
    FULL OUTER JOIN bill_codes b ON b.code = e.code
    FULL OUTER JOIN mp_codes m ON m.code = coalesce(e.code, b.code)
    WHERE coalesce(e.code, b.code, m.code) <> ''
      AND coalesce(e.code, b.code, m.code) !~ '^[0-9]+$' -- skip stray serial numbers
  ),
  aor_info AS (
    SELECT
      upper(btrim(regexp_replace(coalesce(a.hsr_item_code, ''), '^HSR[\s:-]*', '', 'i'))) AS code,
      coalesce(a.mfd_count, 0)::int AS mfd_count,
      coalesce(a.lfd_count, 0)::int AS lfd_count,
      coalesce((to_jsonb(a)->>'pmfd_count')::int, 0) AS pmfd_count
    FROM public.hsr_aor_sheets a
  ),
  legacy_mfd AS (
    SELECT upper(btrim(regexp_replace(coalesce(hsr_item_code, ''), '^HSR[\s:-]*', '', 'i'))) AS code,
           count(*)::int AS cnt
    FROM public.mfd
    GROUP BY 1
  ),
  legacy_lfd AS (
    SELECT upper(btrim(regexp_replace(coalesce(hsr_item_code, ''), '^HSR[\s:-]*', '', 'i'))) AS code,
           count(*) FILTER (WHERE upper(coalesce(labour_id, '')) !~ '^PM')::int AS lfd_cnt,
           count(*) FILTER (WHERE upper(coalesce(labour_id, '')) ~ '^PM')::int AS pmfd_cnt
    FROM public.lfd
    GROUP BY 1
  )
  INSERT INTO public.hsr_usage_queue (
    hsr_item_code, description, unit, est_count, bill_count, mp_count, total_uses,
    factor_status, factor_source, mfd_count, lfd_count, pmfd_count, last_scanned_at, updated_at
  )
  SELECT
    mg.code,
    coalesce(nullif(mg.sample_desc,''), ''),
    coalesce(nullif(mg.sample_unit,''), ''),
    mg.est_count,
    mg.bill_count,
    mg.mp_count,
    mg.total_uses,
    CASE
      WHEN a.code IS NOT NULL AND (a.mfd_count + a.lfd_count + a.pmfd_count) > 0 THEN 'evaluated'
      WHEN coalesce(lm.cnt, 0) + coalesce(ll.lfd_cnt, 0) + coalesce(ll.pmfd_cnt, 0) > 0 THEN 'evaluated'
      ELSE 'pending'
    END AS factor_status,
    CASE
      WHEN a.code IS NOT NULL AND (a.mfd_count + a.lfd_count + a.pmfd_count) > 0 THEN 'hsr_aor_sheets'
      WHEN coalesce(lm.cnt, 0) + coalesce(ll.lfd_cnt, 0) + coalesce(ll.pmfd_cnt, 0) > 0 THEN 'legacy_mfd_lfd'
      ELSE ''
    END AS factor_source,
    CASE WHEN a.code IS NOT NULL AND (a.mfd_count + a.lfd_count + a.pmfd_count) > 0 THEN a.mfd_count ELSE coalesce(lm.cnt, 0) END,
    CASE WHEN a.code IS NOT NULL AND (a.mfd_count + a.lfd_count + a.pmfd_count) > 0 THEN a.lfd_count ELSE coalesce(ll.lfd_cnt, 0) END,
    CASE WHEN a.code IS NOT NULL AND (a.mfd_count + a.lfd_count + a.pmfd_count) > 0 THEN a.pmfd_count ELSE coalesce(ll.pmfd_cnt, 0) END,
    now(),
    now()
  FROM merged mg
  LEFT JOIN aor_info a ON a.code = mg.code
  LEFT JOIN legacy_mfd lm ON lm.code = mg.code
  LEFT JOIN legacy_lfd ll ON ll.code = mg.code
  ON CONFLICT (hsr_item_code) DO UPDATE SET
    description     = CASE WHEN EXCLUDED.description <> '' THEN EXCLUDED.description ELSE public.hsr_usage_queue.description END,
    unit            = CASE WHEN EXCLUDED.unit <> '' THEN EXCLUDED.unit ELSE public.hsr_usage_queue.unit END,
    est_count       = EXCLUDED.est_count,
    bill_count      = EXCLUDED.bill_count,
    mp_count        = EXCLUDED.mp_count,
    total_uses      = EXCLUDED.total_uses,
    factor_status   = EXCLUDED.factor_status,
    factor_source   = EXCLUDED.factor_source,
    mfd_count       = EXCLUDED.mfd_count,
    lfd_count       = EXCLUDED.lfd_count,
    pmfd_count      = EXCLUDED.pmfd_count,
    last_scanned_at = now(),
    updated_at      = now();

  -- Also re-sync coverage for any manually-added rows already in hsr_usage_queue
  WITH aor_sync AS (
    SELECT
      upper(btrim(regexp_replace(coalesce(a.hsr_item_code, ''), '^HSR[\s:-]*', '', 'i'))) AS code,
      coalesce(a.mfd_count, 0)::int AS mfd_count,
      coalesce(a.lfd_count, 0)::int AS lfd_count,
      coalesce((to_jsonb(a)->>'pmfd_count')::int, 0) AS pmfd_count
    FROM public.hsr_aor_sheets a
  ),
  mfd_sync AS (
    SELECT upper(btrim(regexp_replace(coalesce(hsr_item_code, ''), '^HSR[\s:-]*', '', 'i'))) AS code,
           count(*)::int AS cnt
    FROM public.mfd
    GROUP BY 1
  ),
  lfd_sync AS (
    SELECT upper(btrim(regexp_replace(coalesce(hsr_item_code, ''), '^HSR[\s:-]*', '', 'i'))) AS code,
           count(*) FILTER (WHERE upper(coalesce(labour_id, '')) !~ '^PM')::int AS lfd_cnt,
           count(*) FILTER (WHERE upper(coalesce(labour_id, '')) ~ '^PM')::int AS pmfd_cnt
    FROM public.lfd
    GROUP BY 1
  )
  UPDATE public.hsr_usage_queue q
  SET
    factor_status = CASE
      WHEN a.code IS NOT NULL AND (a.mfd_count + a.lfd_count + a.pmfd_count) > 0 THEN 'evaluated'
      WHEN coalesce(lm.cnt, 0) + coalesce(ll.lfd_cnt, 0) + coalesce(ll.pmfd_cnt, 0) > 0 THEN 'evaluated'
      ELSE 'pending'
    END,
    factor_source = CASE
      WHEN a.code IS NOT NULL AND (a.mfd_count + a.lfd_count + a.pmfd_count) > 0 THEN 'hsr_aor_sheets'
      WHEN coalesce(lm.cnt, 0) + coalesce(ll.lfd_cnt, 0) + coalesce(ll.pmfd_cnt, 0) > 0 THEN 'legacy_mfd_lfd'
      ELSE ''
    END,
    mfd_count = CASE WHEN a.code IS NOT NULL AND (a.mfd_count + a.lfd_count + a.pmfd_count) > 0 THEN a.mfd_count ELSE coalesce(lm.cnt, 0) END,
    lfd_count = CASE WHEN a.code IS NOT NULL AND (a.mfd_count + a.lfd_count + a.pmfd_count) > 0 THEN a.lfd_count ELSE coalesce(ll.lfd_cnt, 0) END,
    pmfd_count = CASE WHEN a.code IS NOT NULL AND (a.mfd_count + a.lfd_count + a.pmfd_count) > 0 THEN a.pmfd_count ELSE coalesce(ll.pmfd_cnt, 0) END,
    updated_at = now()
  FROM (SELECT hsr_item_code FROM public.hsr_usage_queue) ref
  LEFT JOIN aor_sync a ON a.code = ref.hsr_item_code
  LEFT JOIN mfd_sync lm ON lm.code = ref.hsr_item_code
  LEFT JOIN lfd_sync ll ON ll.code = ref.hsr_item_code
  WHERE q.hsr_item_code = ref.hsr_item_code;

  SELECT count(*)::int,
         count(*) FILTER (WHERE factor_status = 'pending')::int,
         count(*) FILTER (WHERE factor_status = 'evaluated')::int
    INTO v_total, v_pending, v_eval
  FROM public.hsr_usage_queue;

  RETURN jsonb_build_object(
    'total_codes', v_total,
    'pending_count', v_pending,
    'evaluated_count', v_eval,
    'scanned_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_hsr_usage_queue() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.refresh_hsr_usage_queue() TO authenticated;
