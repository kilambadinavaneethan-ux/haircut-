-- ============================================================================
-- TRIMLY STAGING-ONLY TARGETED SYNTHETIC DATA RESET
-- Target project ONLY: xqkpasezsdcjezwojpbc
-- STRICTLY FORBIDDEN on PRODUCTION (wdmnmkhtavqgfgcnxpdd)!
-- Deletes ONLY explicitly tagged [TRIMLY-TEST][BATCH:<id>] / @staging.trimly.test records.
-- Never deletes manually created accounts or real data.
-- ============================================================================

-- Preview first (read-only):
SELECT public.get_staging_testing_center_summary('TRIMLY-STAGE-BATCH-001');

-- To execute targeted reset for batch TRIMLY-STAGE-BATCH-001 on STAGING ONLY:
-- (Uncomment ONLY after verifying project ref is xqkpasezsdcjezwojpbc!)
/*
SELECT public.reset_staging_seed_batch(
  'TRIMLY-STAGE-BATCH-001',
  'RESET TRIMLY-STAGE-BATCH-001'
);

-- Optionally remove the matching synthetic @staging.trimly.test auth users:
-- Prefer running `npm run seed:staging:reset` in PowerShell so auth users are
-- removed cleanly via the Supabase Admin Auth API.
*/
