-- Add structured event timing and faculty/department labels to opportunity listings.
BEGIN;
ALTER TABLE public.campus_opportunities
  ADD COLUMN IF NOT EXISTS starts_at timestamptz,
  ADD COLUMN IF NOT EXISTS ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS faculty text CHECK (faculty IS NULL OR length(btrim(faculty)) <= 160),
  ADD COLUMN IF NOT EXISTS department text CHECK (department IS NULL OR length(btrim(department)) <= 160);
ALTER TABLE public.campus_opportunities
  DROP CONSTRAINT IF EXISTS campus_opportunities_event_time_order_check;
ALTER TABLE public.campus_opportunities
  ADD CONSTRAINT campus_opportunities_event_time_order_check
  CHECK (ends_at IS NULL OR starts_at IS NOT NULL AND ends_at > starts_at);
CREATE INDEX IF NOT EXISTS campus_opportunities_event_start_idx
  ON public.campus_opportunities(university, status, starts_at) WHERE starts_at IS NOT NULL;
COMMENT ON COLUMN public.campus_opportunities.starts_at IS
  'Scheduled start of an event, conference, workshop or competition; distinct from the application deadline.';
COMMENT ON COLUMN public.campus_opportunities.faculty IS
  'Optional faculty audience label for a campus-specific listing.';
COMMENT ON COLUMN public.campus_opportunities.department IS
  'Optional department audience label for a campus-specific listing.';
NOTIFY pgrst, 'reload schema';
COMMIT;
