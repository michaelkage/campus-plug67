-- Support platform-curated opportunities from verified official sources.
-- A NULL submitter distinguishes editorially sourced listings from student submissions.
BEGIN;

ALTER TABLE public.campus_opportunities
  ALTER COLUMN submitted_by DROP NOT NULL;

COMMENT ON COLUMN public.campus_opportunities.submitted_by IS
  'Student author for community submissions; NULL for platform-curated listings sourced from official organisation pages.';

COMMENT ON COLUMN public.campus_opportunities.verification_note IS
  'Internal moderation evidence, including the official source checked and any deadline or eligibility discrepancy.';

NOTIFY pgrst, 'reload schema';
COMMIT;
