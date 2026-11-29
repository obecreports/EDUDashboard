-- =============================================================================
-- ConED · Ensure write grants for real-DB ACL-driven editing
-- - scholarship_students + scholarship_family_members
-- - School_Basic + school_swot
-- Safe to re-run (idempotent)
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'scholarship_students'
  ) THEN
    ALTER TABLE public.scholarship_students ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS scholarship_students_read ON public.scholarship_students;
    CREATE POLICY scholarship_students_read
      ON public.scholarship_students FOR SELECT USING (true);

    DROP POLICY IF EXISTS scholarship_students_write ON public.scholarship_students;
    CREATE POLICY scholarship_students_write
      ON public.scholarship_students FOR ALL
      USING (true) WITH CHECK (true);

    GRANT SELECT, INSERT, UPDATE, DELETE
      ON TABLE public.scholarship_students TO anon, authenticated;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'scholarship_family_members'
  ) THEN
    ALTER TABLE public.scholarship_family_members ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS scholarship_family_read ON public.scholarship_family_members;
    CREATE POLICY scholarship_family_read
      ON public.scholarship_family_members FOR SELECT USING (true);

    DROP POLICY IF EXISTS scholarship_family_write ON public.scholarship_family_members;
    CREATE POLICY scholarship_family_write
      ON public.scholarship_family_members FOR ALL
      USING (true) WITH CHECK (true);

    GRANT SELECT, INSERT, UPDATE, DELETE
      ON TABLE public.scholarship_family_members TO anon, authenticated;
  END IF;
END $$;

GRANT SELECT, UPDATE ON TABLE public."School_Basic" TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.school_swot TO anon, authenticated;
