-- ============================================================================
-- TRIMLY STAGING-ONLY MANIFEST-DRIVEN RESET & BOOTSTRAP GUIDE
-- Target project ONLY: xqkpasezsdcjezwojpbc
-- STRICTLY FORBIDDEN on PRODUCTION (wdmnmkhtavqgfgcnxpdd)!
-- Uses public.staging_seed_records manifest ONLY (zero LIKE / name / comment deletes).
-- ============================================================================

-- 1. ONE-TIME MANUAL STAGING BOOTSTRAP (run ONLY in xqkpasezsdcjezwojpbc SQL Editor):
/*
INSERT INTO public.trimly_environment_config
  (id, environment, project_ref, staging_tools_enabled, configured_by)
VALUES
  (1, 'staging', 'xqkpasezsdcjezwojpbc', true, current_user)
ON CONFLICT (id) DO NOTHING;
*/

-- 2. Read-only batch summary & reset preview (conflicts + Super Admin guard):
SELECT public.get_staging_testing_center_summary('TRIMLY-STAGE-BATCH-001');
SELECT public.preview_staging_seed_batch_reset('TRIMLY-STAGE-BATCH-001');

-- 3. Prefer running `npm run seed:staging:reset` in PowerShell so Supabase Admin Auth
--    cleanup completes and updates staging_complete_auth_cleanup() cleanly.
--    Manual SQL cleanup (DB rows only; leaves status = 'reset_pending_auth_cleanup'):
/*
SELECT public.reset_staging_seed_batch(
  'TRIMLY-STAGE-BATCH-001',
  'RESET TRIMLY-STAGE-BATCH-001',
  false
);
*/
