-- ============================================================================
-- TRIMLY PRODUCTION (wdmnmkhtavqgfgcnxpdd) — READ-ONLY HEALTH VERIFICATION QUERIES
-- Safe to run in Supabase SQL Editor. Makes ZERO modifications.
-- ============================================================================

-- 1. Existing record counts (verify nothing lost & check synthetic vs existing)
SELECT 'profiles' AS table_name, COUNT(*) AS row_count FROM public.profiles
UNION ALL SELECT 'shops', COUNT(*) FROM public.shops
UNION ALL SELECT 'barbers', COUNT(*) FROM public.barbers
UNION ALL SELECT 'appointments', COUNT(*) FROM public.appointments
UNION ALL SELECT 'queue_entries', COUNT(*) FROM public.queue_entries
UNION ALL SELECT 'shop_reviews', COUNT(*) FROM public.shop_reviews
UNION ALL SELECT 'support_tickets', COUNT(*) FROM public.support_tickets;

-- 2. Verify pending 6 migration objects exist
SELECT routine_name
FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name IN (
    'search_staff_by_worker_id',
    'generate_attendance_qr_session',
    'verify_staff_attendance_qr',
    'run_internal_health_check',
    'get_effective_workforce_settings'
  )
ORDER BY routine_name;

-- 3. Verify RLS enabled on key sensitive tables
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'profiles',
    'professional_profiles',
    'shops',
    'barbers',
    'customer_wallets',
    'wallet_ledger_entries',
    'staff_attendance_records'
  )
ORDER BY tablename;

-- 4. Verify storage buckets
SELECT id, name, public, file_size_limit FROM storage.buckets ORDER BY name;

-- 5. Verify admin accounts & roles (never exposes passwords)
SELECT id, role, admin_scope, account_state, created_at
FROM public.profiles
WHERE role = 'admin'
ORDER BY created_at;
