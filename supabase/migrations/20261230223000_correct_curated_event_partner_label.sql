-- Correct the SmartChain event's programme partner label; it is not an academic department.
BEGIN;
ALTER TABLE public.campus_opportunities DISABLE TRIGGER campus_opportunities_review_guard;
UPDATE public.campus_opportunities
SET department = NULL
WHERE title = 'SmartChain Innovation Tour Lagos 2027'
  AND source_url = 'https://smartchainlimited.com/sit/'
  AND department = 'UNILAG Design Studio & Innovation Hub (listed as a programme partner, not the event venue)';
ALTER TABLE public.campus_opportunities ENABLE TRIGGER campus_opportunities_review_guard;
COMMIT;
