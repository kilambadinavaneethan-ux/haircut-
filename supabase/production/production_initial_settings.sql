-- ============================================================================
-- TRIMLY PRODUCTION (hoalmucoxcnvoplhfdcr) — INITIAL SAFE SETTINGS
-- Run ONLY after all 66 schema migrations are verified on production.
-- Keeps real payment collection and convenience fees DISABLED initially.
-- ZERO dummy accounts, ZERO dummy salons, ZERO test transactions!
-- ============================================================================

-- Verify platform_settings disables fees & keeps test mode off
UPDATE public.platform_settings
SET
  online_paise = 0,
  walkin_paise = 0,
  online_collection_enabled = false,
  walkin_collection_enabled = false
WHERE id = 1;

-- Confirm clean business state (read-only verification)
SELECT
  id,
  online_paise,
  walkin_paise,
  online_collection_enabled,
  walkin_collection_enabled
FROM public.platform_settings
WHERE id = 1;
