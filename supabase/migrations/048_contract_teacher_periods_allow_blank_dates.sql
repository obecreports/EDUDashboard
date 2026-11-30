-- =============================================================================
-- ConED · Contract teacher periods: allow rows with blank start/end
-- Some rows have no start_period / end_period but do have Test1 / Test2.
-- The unique (teacher_id, start_period) rule from 047 is removed so those rows
-- (and teachers with two rows sharing a start date) load without being dropped.
-- start_period, end_period, test1, test2 are all nullable already.
-- Safe to re-run (idempotent)
-- =============================================================================

DROP INDEX IF EXISTS public.uq_contract_teacher_periods_teacher_start;

CREATE INDEX IF NOT EXISTS idx_contract_teacher_periods_teacher_start
  ON public.contract_teacher_periods (teacher_id, start_period);
