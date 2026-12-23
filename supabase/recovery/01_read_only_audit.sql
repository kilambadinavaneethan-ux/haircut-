-- ============================================================================
-- TRIMLY PRODUCTION (wdmnmkhtavqgfgcnxpdd) — 01 READ-ONLY DATABASE AUDIT
-- Run in Supabase Dashboard SQL Editor for PROTECTED PRODUCTION (wdmnmkhtavqgfgcnxpdd).
-- STRICTLY READ-ONLY. Makes ZERO changes. Exposes ZERO customer PII/secrets.
-- ============================================================================

-- 1. Inspect recorded remote migrations (especially 20261115092953)
SELECT
  version,
  name,
  COALESCE(array_length(statements, 1), 0) AS statement_count,
  LEFT(array_to_string(statements, E'\n'), 1500) AS statements_preview
FROM supabase_migrations.schema_migrations
ORDER BY version;

-- 2. Public tables & RLS status
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 3. Public ENUM types
SELECT t.typname AS enum_name, array_agg(e.enumlabel ORDER BY e.enumsortorder) AS labels
FROM pg_type t
JOIN pg_enum e ON t.oid = e.enumtypid
JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'public'
GROUP BY t.typname
ORDER BY t.typname;

-- 4. Public views & materialized views
SELECT table_name, 'view' AS kind FROM information_schema.views WHERE table_schema = 'public'
UNION ALL
SELECT matviewname, 'materialized_view' FROM pg_matviews WHERE schemaname = 'public'
ORDER BY 1;

-- 5. Key foreign keys (especially staff_breaks -> barbers)
SELECT
  conname AS constraint_name,
  conrelid::regclass AS source_table,
  confrelid::regclass AS target_table,
  confdeltype AS on_delete_action -- a=NO ACTION, r=RESTRICT, c=CASCADE, n=SET NULL
FROM pg_constraint
WHERE contype = 'f'
  AND connamespace = 'public'::regnamespace
  AND (conname LIKE '%barber%' OR conrelid::regclass::text IN ('public.staff_breaks', 'public.queue_entries', 'public.queue_entry_services'))
ORDER BY conname;

-- 6. RLS policies on professional_profiles & key security tables
SELECT tablename, policyname, cmd, permissive, roles
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('professional_profiles', 'profiles', 'barbers', 'shops', 'wallet_settings', 'staff_attendance_sessions', 'system_health_checks')
ORDER BY tablename, policyname;

-- 7. Inspect deployed definitions of the 5 error-prone functions (metadata + bug scan)
SELECT
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS args,
  p.prosecdef AS is_security_definer,
  (pg_get_functiondef(p.oid) ILIKE '%qes.barber_id%') AS has_bug_qes_barber_id,
  (pg_get_functiondef(p.oid) ILIKE '%public.admin_users%') AS has_bug_admin_users,
  (pg_get_functiondef(p.oid) ILIKE '%extensions%') AS mentions_extensions_schema
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'search_staff_by_worker_id',
    'get_professional_profile',
    'get_admin_wallet_summary',
    'search_admin_wallet_transactions',
    'admin_freeze_unfreeze_wallet',
    'admin_issue_promo_credits',
    'admin_request_wallet_adjustment',
    'admin_decide_wallet_adjustment',
    'admin_update_wallet_settings',
    'refund_wallet_booking_fee',
    'owner_generate_attendance_qr',
    'staff_redeem_attendance_qr',
    'owner_release_staff_from_shop',
    'run_internal_health_check'
  )
ORDER BY p.proname;

-- 8. Triggers on public tables
SELECT event_object_table AS table_name, trigger_name, action_timing, event_manipulation
FROM information_schema.triggers
WHERE trigger_schema = 'public'
ORDER BY event_object_table, trigger_name;

-- 9. Installed extensions
SELECT extname, extversion, n.nspname AS schema_name
FROM pg_extension e
JOIN pg_namespace n ON n.oid = e.extnamespace
ORDER BY extname;

-- 10. Storage buckets & policies count
SELECT id, name, public, file_size_limit, allowed_mime_types FROM storage.buckets ORDER BY name;
SELECT policyname, cmd FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' ORDER BY policyname;

-- 11. Realtime publications
SELECT pubname, tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime' ORDER BY tablename;

-- 12. Scheduled cron jobs (if pg_cron is enabled)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    RAISE NOTICE 'pg_cron is installed — inspect cron.job manually via: SELECT jobname, schedule, active FROM cron.job;';
  ELSE
    RAISE NOTICE 'pg_cron is NOT installed.';
  END IF;
END $$;
