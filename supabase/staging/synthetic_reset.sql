-- Trimly STAGING-ONLY Targeted Synthetic Data Reset
-- Strictly deletes ONLY synthetic records tagged with [TRIMLY-TEST] or @staging.trimly.test.
-- NEVER run against production!

DO $$
BEGIN
  IF current_setting('app.trimly_env', true) = 'production' THEN
    RAISE EXCEPTION 'SAFETY BLOCK: synthetic_reset.sql cannot run in production.';
  END IF;
END $$;

DELETE FROM public.shop_reviews WHERE comment LIKE '%[TRIMLY-TEST]%';
DELETE FROM public.support_tickets WHERE subject LIKE '%[TRIMLY-TEST]%';
DELETE FROM public.shops WHERE name LIKE '[TRIMLY-TEST]%';
