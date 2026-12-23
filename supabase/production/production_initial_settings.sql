-- ============================================================================
-- TRIMLY PRODUCTION (wdmnmkhtavqgfgcnxpdd) — SAFE PAYMENT LOCK SETTINGS
-- Confirms online & walk-in convenience fees remain DISABLED until live
-- Razorpay keys & webhook secrets are explicitly enabled and verified.
-- Does NOT delete or alter any existing customer/salon/booking/wallet data.
-- ============================================================================

UPDATE public.platform_settings
SET
  online_paise = 0,
  walkin_paise = 0,
  online_collection_enabled = false,
  walkin_collection_enabled = false
WHERE id = 1;

SELECT
  id,
  online_paise,
  walkin_paise,
  online_collection_enabled,
  walkin_collection_enabled
FROM public.platform_settings
WHERE id = 1;
