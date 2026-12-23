-- ============================================================================
-- TRIMLY DEVELOPMENT (wdmnmkhtavqgfgcnxpdd) — 04 POST-RECOVERY VERIFICATION
-- STRICTLY READ-ONLY. Run after approved migration repair & db push.
-- ============================================================================

-- 1. Confirm migration history count
SELECT COUNT(*) AS recorded_migrations, MIN(version) AS first_ver, MAX(version) AS last_ver
FROM supabase_migrations.schema_migrations;

-- 2. Confirm ZERO remaining public.admin_users references (ERROR 4)
SELECT proname
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND pg_get_functiondef(p.oid) ILIKE '%public.admin_users%';

-- 3. Confirm ZERO remaining qes.barber_id references (ERROR 1)
SELECT proname
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND pg_get_functiondef(p.oid) ILIKE '%qes.barber_id%';

-- 4. Confirm Attendance QR RPC includes extensions search_path (ERROR 5)
SELECT
  p.proname,
  (pg_get_functiondef(p.oid) ILIKE '%extensions%') AS has_extensions_path
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('owner_generate_attendance_qr', 'staff_redeem_attendance_qr');

-- 5. Confirm soft staff removal RPC exists (ERROR 3)
SELECT routine_name FROM information_schema.routines
WHERE routine_schema = 'public' AND routine_name = 'owner_release_staff_from_shop';

-- 6. Confirm existing data counts are preserved (compare against pre-recovery baseline)
SELECT 'profiles' AS tbl, COUNT(*) AS rows FROM public.profiles
UNION ALL SELECT 'shops', COUNT(*) FROM public.shops
UNION ALL SELECT 'barbers', COUNT(*) FROM public.barbers
UNION ALL SELECT 'appointments', COUNT(*) FROM public.appointments
UNION ALL SELECT 'queue_entries', COUNT(*) FROM public.queue_entries
UNION ALL SELECT 'customer_wallets', COUNT(*) FROM public.customer_wallets
UNION ALL SELECT 'shop_reviews', COUNT(*) FROM public.shop_reviews;
