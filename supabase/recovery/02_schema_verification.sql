-- ============================================================================
-- TRIMLY DEVELOPMENT (wdmnmkhtavqgfgcnxpdd) — 02 MIGRATION PRESENCE VERIFICATION
-- STRICTLY READ-ONLY. Checks structural presence for key migration milestones
-- including the 6 previously reported pending migrations and 5 DB error fixes.
-- ============================================================================

WITH checks AS (
  -- Core schema (20261022)
  SELECT '20261022000001_initial_schema' AS milestone,
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='queue_entries') AS present
  -- Referrals (20261115000001 vs remote 20261115092953)
  UNION ALL SELECT '20261115000001_referral_system',
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='referrals')
  -- Shop join codes (20261128000001)
  UNION ALL SELECT '20261128000001_staff_shop_join_codes',
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='staff_join_codes')
  -- Admin RBAC 6 roles (20261216000003)
  UNION ALL SELECT '20261216000003_admin_rbac_six_roles',
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='admin_role_permissions')
  -- Wallet system (20261216000005)
  UNION ALL SELECT '20261216000005_trimly_wallet_system',
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='customer_wallets')
  -- Favourites (20261216000007)
  UNION ALL SELECT '20261216000007_customer_favourites',
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='customer_favourite_stylists')
  -- Trust & rewards (20261217000002)
  UNION ALL SELECT '20261217000002_trust_rewards',
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='professional_profiles')
  -- Cover photos (20261220000001)
  UNION ALL SELECT '20261220000001_salon_cover_photos',
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='shops' AND column_name='cover_photo_url')
  -- Wallet admin fix (20261220000003 — ERROR 4 check)
  UNION ALL SELECT '20261220000003_no_admin_users_bug',
         NOT EXISTS (
           SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
           WHERE n.nspname='public'
             AND p.proname IN ('get_admin_wallet_summary','admin_update_wallet_settings','refund_wallet_booking_fee')
             AND pg_get_functiondef(p.oid) ILIKE '%public.admin_users%'
         )
  -- Soft staff removal (20261221000001 — ERROR 3 check)
  UNION ALL SELECT '20261221000001_soft_staff_removal_fn',
         EXISTS (SELECT 1 FROM information_schema.routines WHERE routine_schema='public' AND routine_name='owner_release_staff_from_shop')
  -- PENDING 1: 20261221000003 (ERROR 1 & ERROR 2)
  UNION ALL SELECT '20261221000003_no_qes_barber_id_bug',
         NOT EXISTS (
           SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
           WHERE n.nspname='public'
             AND p.proname IN ('search_staff_by_worker_id','get_professional_profile')
             AND pg_get_functiondef(p.oid) ILIKE '%qes.barber_id%'
         )
  -- PENDING 2: 20261221000004 (Staff Geofencing & Smart Attendance)
  UNION ALL SELECT '20261221000004_staff_geofencing',
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='staff_attendance_sessions')
  -- PENDING 3: 20261222000001 (Master Location Control & Overrides)
  UNION ALL SELECT '20261222000001_master_location_control',
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='workforce_settings_history')
  -- PENDING 4: 20261222000002 (Flexible 10m-10km Radius Limits)
  UNION ALL SELECT '20261222000002_expanded_geofence_limits',
         EXISTS (
           SELECT 1 FROM pg_constraint
           WHERE connamespace='public'::regnamespace
             AND pg_get_constraintdef(oid) ILIKE '%10000%'
         )
  -- PENDING 5: 20261222000003 (Attendance QR pgcrypto fix — ERROR 5)
  UNION ALL SELECT '20261222000003_qr_pgcrypto_fix',
         EXISTS (
           SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
           WHERE n.nspname='public'
             AND p.proname='owner_generate_attendance_qr'
             AND pg_get_functiondef(p.oid) ILIKE '%extensions%'
         )
  -- PENDING 6: 20261222000004 (Internal System Health Monitoring)
  UNION ALL SELECT '20261222000004_system_health_monitoring',
         EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='system_health_checks')
)
SELECT milestone, CASE WHEN present THEN 'PRESENT' ELSE 'MISSING_OR_PARTIAL' END AS status
FROM checks
ORDER BY milestone;
