-- ============================================================================
-- CivilMate India — Normalized HSR Chapter Names & Live Item Counts (Re-run Safe)
-- Separate "HSR_Chapter_Name" lookup table (no icons column) + v_hsr_chapter_counts
-- Official Haryana PWD HSR Chapters 1..39 in Proper Case.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public."HSR_Chapter_Name" (
  chapter_no text PRIMARY KEY,
  chapter_name text NOT NULL DEFAULT '',
  sort_order int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Upgrade path if an earlier version created an icon column
DROP VIEW IF EXISTS public.v_hsr_chapter_counts;
ALTER TABLE public."HSR_Chapter_Name" DROP COLUMN IF EXISTS icon;

-- Ensure every distinct Chapter found in HSR_DB exists in HSR_Chapter_Name
INSERT INTO public."HSR_Chapter_Name" (chapter_no, sort_order)
SELECT DISTINCT
  trim("Chapter"::text) AS ch,
  coalesce(nullif(regexp_replace(trim("Chapter"::text), '[^0-9]', '', 'g'), '')::int, 999)
FROM public."HSR_DB"
WHERE coalesce(trim("Chapter"::text), '') <> ''
ON CONFLICT (chapter_no) DO NOTHING;

-- Upsert official Haryana PWD HSR Chapters 1..39 in Proper Case
INSERT INTO public."HSR_Chapter_Name" (chapter_no, chapter_name, sort_order, updated_at)
VALUES
  ('1',  'Wages and Working Charges of Machinery', 1, now()),
  ('2',  'Basic Rate of Materials', 2, now()),
  ('3',  'Loading, Unloading and Carriage of Materials', 3, now()),
  ('4',  'Earth Work and Rock Cutting', 4, now()),
  ('5',  'Dismantling and Demolition', 5, now()),
  ('6',  'Concrete and RCC Work', 6, now()),
  ('7',  'Brick Work and Stone Masonry', 7, now()),
  ('8',  'Cladding Work', 8, now()),
  ('9',  'Hoisting and Roofing', 9, now()),
  ('10', 'Flooring and Dados', 10, now()),
  ('11', 'Finishing Works', 11, now()),
  ('12', 'Wood Work, PVC and Aluminium Door and Windows', 12, now()),
  ('13', 'Steel and Iron Work', 13, now()),
  ('14', 'Lining and Outlets', 14, now()),
  ('15', 'Deep Foundations', 15, now()),
  ('16', 'River and Canal Protection Works', 16, now()),
  ('17', 'Road Works', 17, now()),
  ('18', 'Miscellaneous (Buildings)', 18, now()),
  ('19', 'Quantity of Materials', 19, now()),
  ('20', 'Water Supply', 20, now()),
  ('21', 'Sewerage and Drainage', 21, now()),
  ('22', 'Sanitary Installations', 22, now()),
  ('23', 'Electrical Installations, Fire Fighting Detection and Alarm System', 23, now()),
  ('24', 'Cable Laying and Street Lighting', 24, now()),
  ('25', 'HVAC', 25, now()),
  ('26', 'Horticulture and Landscaping', 26, now()),
  ('27', 'Bearings of Bridges & Expansion Joints', 27, now()),
  ('28', 'Water Proofing and Heat Insulation of Buildings', 28, now()),
  ('29', 'Structural Glazing & Aluminium Glazing', 29, now()),
  ('30', 'Repairs and Maintenance of Buildings', 30, now()),
  ('31', 'Strengthening and Retrofitting of Buildings', 31, now()),
  ('32', 'Innovating Technologies, New Materials and Solar Panels', 32, now()),
  ('33', 'Rain Water Harvesting & Tube Wells', 33, now()),
  ('34', 'Road Furniture', 34, now()),
  ('35', 'Miscellaneous (Roads)', 35, now()),
  ('36', 'Wet Riser & Sprinkler System', 36, now()),
  ('37', 'Lifts', 37, now()),
  ('38', 'Low Voltage System', 38, now()),
  ('39', 'Building Management System', 39, now())
ON CONFLICT (chapter_no) DO UPDATE
SET
  chapter_name = EXCLUDED.chapter_name,
  sort_order   = EXCLUDED.sort_order,
  updated_at   = now();

-- Clean live view combining chapter names with distinct item counts from HSR_DB
CREATE OR REPLACE VIEW public.v_hsr_chapter_counts AS
SELECT
  coalesce(n.chapter_no, trim(h."Chapter"::text)) AS chapter_no,
  coalesce(nullif(n.chapter_name, ''), 'Chapter ' || trim(h."Chapter"::text)) AS chapter_name,
  coalesce(n.sort_order, coalesce(nullif(regexp_replace(trim(h."Chapter"::text), '[^0-9]', '', 'g'), '')::int, 999)) AS sort_order,
  COUNT(DISTINCT h."Item_No")::int AS item_count
FROM public."HSR_DB" h
LEFT JOIN public."HSR_Chapter_Name" n
  ON n.chapter_no = trim(h."Chapter"::text)
WHERE coalesce(trim(h."Chapter"::text), '') <> ''
GROUP BY 1, 2, 3
ORDER BY 3, 1;

ALTER TABLE public."HSR_Chapter_Name" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "hsr_chapter_name_read" ON public."HSR_Chapter_Name";
CREATE POLICY "hsr_chapter_name_read" ON public."HSR_Chapter_Name"
  FOR SELECT TO anon, authenticated USING (true);

GRANT SELECT ON public."HSR_Chapter_Name" TO anon, authenticated;
GRANT SELECT ON public.v_hsr_chapter_counts TO anon, authenticated;
