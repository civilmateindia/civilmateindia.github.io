-- ============================================================================
-- CivilMate India: HSR AOR / MFD-LFD Admin Studio & Rate Library Schema
-- Idempotent SQL Migration — Safe to run in Supabase SQL Editor
-- ============================================================================

-- 1. Admin Write & Authenticated Read Policies on existing public.mfd and public.lfd
DO $$
BEGIN
  IF to_regclass('public.mfd') IS NOT NULL THEN
    ALTER TABLE public.mfd ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "mfd_auth_select" ON public.mfd;
    CREATE POLICY "mfd_auth_select" ON public.mfd
      FOR SELECT TO authenticated
      USING (true);

    DROP POLICY IF EXISTS "mfd_admin_write" ON public.mfd;
    CREATE POLICY "mfd_admin_write" ON public.mfd
      FOR ALL TO authenticated
      USING (lower(COALESCE(auth.jwt() ->> 'email', '')) = 'civilmateindia@gmail.com')
      WITH CHECK (lower(COALESCE(auth.jwt() ->> 'email', '')) = 'civilmateindia@gmail.com');
  END IF;

  IF to_regclass('public.lfd') IS NOT NULL THEN
    ALTER TABLE public.lfd ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS "lfd_auth_select" ON public.lfd;
    CREATE POLICY "lfd_auth_select" ON public.lfd
      FOR SELECT TO authenticated
      USING (true);

    DROP POLICY IF EXISTS "lfd_admin_write" ON public.lfd;
    CREATE POLICY "lfd_admin_write" ON public.lfd
      FOR ALL TO authenticated
      USING (lower(COALESCE(auth.jwt() ->> 'email', '')) = 'civilmateindia@gmail.com')
      WITH CHECK (lower(COALESCE(auth.jwt() ->> 'email', '')) = 'civilmateindia@gmail.com');
  END IF;
END $$;

-- 2. Official HSR Analysis of Rates (AOR) Sheets — Admin-authored, viewable & cloneable by all users
CREATE TABLE IF NOT EXISTS public.hsr_aor_sheets (
  hsr_item_code text PRIMARY KEY,
  description   text DEFAULT '',
  unit          text DEFAULT '',
  base_qty      numeric NOT NULL DEFAULT 1,
  formula_mode  text NOT NULL DEFAULT 'hsr2021',
  water_pct     numeric NOT NULL DEFAULT 0.5,
  gst_pct       numeric NOT NULL DEFAULT 13.7,
  cpoh_pct      numeric NOT NULL DEFAULT 12.5,
  cess_pct      numeric NOT NULL DEFAULT 1.0,
  rows          jsonb NOT NULL DEFAULT '[]'::jsonb,
  mfd_count     int NOT NULL DEFAULT 0,
  lfd_count     int NOT NULL DEFAULT 0,
  computed_rate numeric NOT NULL DEFAULT 0,
  official_rate numeric NOT NULL DEFAULT 0,
  notes         text DEFAULT '',
  updated_by    text DEFAULT '',
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hsr_aor_sheets_updated ON public.hsr_aor_sheets (updated_at DESC);

ALTER TABLE public.hsr_aor_sheets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "hsr_aor_select" ON public.hsr_aor_sheets;
CREATE POLICY "hsr_aor_select" ON public.hsr_aor_sheets
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "hsr_aor_admin_all" ON public.hsr_aor_sheets;
CREATE POLICY "hsr_aor_admin_all" ON public.hsr_aor_sheets
  FOR ALL TO authenticated
  USING (lower(COALESCE(auth.jwt() ->> 'email', '')) = 'civilmateindia@gmail.com')
  WITH CHECK (lower(COALESCE(auth.jwt() ->> 'email', '')) = 'civilmateindia@gmail.com');

-- 3. Per-User Local Rate Libraries (District, Block, Unit Conversions, MCD/LCD Market Rates & NS/AR items)
CREATE TABLE IF NOT EXISTS public.user_rate_libraries (
  id             text NOT NULL,
  user_id        uuid NOT NULL,
  name           text NOT NULL,
  district       text DEFAULT '',
  block_tehsil   text DEFAULT '',
  area_type      text DEFAULT 'rural',
  dept           text DEFAULT '',
  gst_mode       text DEFAULT 'excl',
  effective_date text DEFAULT '',
  remarks        text DEFAULT '',
  mcd_lcd_rates  jsonb NOT NULL DEFAULT '{}'::jsonb,
  ns_items       jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_user_rate_libs_user ON public.user_rate_libraries (user_id, updated_at DESC);

ALTER TABLE public.user_rate_libraries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_rate_libs_own_all" ON public.user_rate_libraries;
CREATE POLICY "user_rate_libs_own_all" ON public.user_rate_libraries
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
