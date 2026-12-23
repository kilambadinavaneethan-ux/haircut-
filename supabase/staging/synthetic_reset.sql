-- ============================================================================
-- TRIMLY STAGING-ONLY TARGETED SYNTHETIC DATA RESET
-- Target project ONLY: xqkpasezsdcjezwojpbc
-- STRICTLY FORBIDDEN on PRODUCTION (wdmnmkhtavqgfgcnxpdd)!
-- Deletes ONLY explicitly tagged [TRIMLY-TEST] / @staging.trimly.test records.
-- Never deletes manually created accounts or real data.
-- ============================================================================

DO $$
BEGIN
  IF current_setting('app.trimly_env', true) = 'production' THEN
    RAISE EXCEPTION 'SAFETY BLOCK: synthetic_reset.sql cannot run in production (wdmnmkhtavqgfgcnxpdd).';
  END IF;
END $$;

-- Delete tagged synthetic child records first (FK safe)
DELETE FROM public.shop_reviews WHERE comment LIKE '%[TRIMLY-TEST]%';
DELETE FROM public.support_tickets WHERE subject LIKE '%[TRIMLY-TEST]%';
DELETE FROM public.shops WHERE name LIKE '[TRIMLY-TEST]%';
