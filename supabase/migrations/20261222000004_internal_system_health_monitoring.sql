-- Trimly Internal System Health, Error Monitoring, Incident Management & Diagnostics
-- Migration: 20261222000004_internal_system_health_monitoring.sql
--
-- Zero external monitoring SaaS. Reuses existing Supabase PostgreSQL, RLS, Realtime,
-- platform_settings.maintenance_mode, admin_role_permissions, and audit_logs.
-- Safe & read-only checks only: never creates real bookings, payments, or queue rows.
-- Privacy-first: strict redaction, bounded payloads, non-recursive RLS, separate from
-- financial tables. Retention cleanup never deletes financial or security audit logs.

-- ============================================================================
-- 1. ADMIN RBAC PERMISSIONS (ALL 6 TRIMLY ADMIN ROLES)
-- ============================================================================
INSERT INTO public.admin_role_permissions (admin_scope, permission)
VALUES
  ('super_admin', 'health.view'),
  ('super_admin', 'health.manage_incidents'),
  ('super_admin', 'health.configure'),
  ('super_admin', 'health.maintenance'),
  ('operations_admin', 'health.view'),
  ('operations_admin', 'health.manage_incidents'),
  ('finance_admin', 'health.view'),
  ('support_admin', 'health.view'),
  ('support_admin', 'health.manage_incidents'),
  ('account_admin', 'health.view'),
  ('analytics_admin', 'health.view')
ON CONFLICT (admin_scope, permission) DO NOTHING;

-- ============================================================================
-- 2. SETTINGS, SERVICE STATUS, HEALTH CHECKS & SCHEDULER HEARTBEATS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.system_health_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  auto_health_checks_enabled BOOLEAN NOT NULL DEFAULT true,
  customer_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  owner_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  staff_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  admin_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  database_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  auth_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  queue_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  booking_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  wallet_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  payment_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  storage_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  attendance_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  performance_monitoring_enabled BOOLEAN NOT NULL DEFAULT true,
  error_collection_enabled BOOLEAN NOT NULL DEFAULT true,
  realtime_updates_enabled BOOLEAN NOT NULL DEFAULT true,
  critical_alerts_enabled BOOLEAN NOT NULL DEFAULT true,
  recovery_notifications_enabled BOOLEAN NOT NULL DEFAULT true,
  auto_incidents_enabled BOOLEAN NOT NULL DEFAULT true,
  auto_cleanup_enabled BOOLEAN NOT NULL DEFAULT true,
  check_interval_minutes INTEGER NOT NULL DEFAULT 5 CHECK (check_interval_minutes IN (1, 5, 10, 15, 30, 60)),
  slow_api_warning_ms INTEGER NOT NULL DEFAULT 2000 CHECK (slow_api_warning_ms BETWEEN 200 AND 30000),
  critical_api_ms INTEGER NOT NULL DEFAULT 5000 CHECK (critical_api_ms BETWEEN 500 AND 60000),
  failed_checks_before_incident INTEGER NOT NULL DEFAULT 3 CHECK (failed_checks_before_incident BETWEEN 1 AND 20),
  success_checks_before_recovery INTEGER NOT NULL DEFAULT 2 CHECK (success_checks_before_recovery BETWEEN 1 AND 20),
  alert_cooldown_minutes INTEGER NOT NULL DEFAULT 15 CHECK (alert_cooldown_minutes BETWEEN 1 AND 180),
  raw_error_retention_days INTEGER NOT NULL DEFAULT 30 CHECK (raw_error_retention_days BETWEEN 7 AND 365),
  aggregate_retention_days INTEGER NOT NULL DEFAULT 90 CHECK (aggregate_retention_days BETWEEN 30 AND 730),
  weights JSONB NOT NULL DEFAULT jsonb_build_object(
    'database', 20, 'authentication', 15, 'queue', 15, 'appointments', 15,
    'payments_wallets', 15, 'staff_attendance', 10, 'storage', 5, 'notifications', 5
  ),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CHECK (critical_api_ms >= slow_api_warning_ms)
);

INSERT INTO public.system_health_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.system_service_status (
  service_key TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'database', 'authentication', 'queue', 'appointments',
    'payments_wallets', 'staff_attendance', 'storage', 'notifications',
    'edge_functions', 'realtime', 'schema', 'scheduler'
  )),
  app_scope TEXT NOT NULL DEFAULT 'platform' CHECK (app_scope IN ('platform', 'customer', 'owner', 'staff', 'admin')),
  weight_pct INTEGER NOT NULL DEFAULT 5 CHECK (weight_pct BETWEEN 0 AND 100),
  is_essential BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'unknown' CHECK (status IN ('healthy', 'degraded', 'warning', 'critical', 'unknown', 'maintenance')),
  last_checked_at TIMESTAMPTZ,
  last_response_ms INTEGER,
  error_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  consecutive_successes INTEGER NOT NULL DEFAULT 0,
  last_error_summary TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.system_service_status (service_key, display_name, category, app_scope, weight_pct, is_essential)
VALUES
  ('database_core', 'PostgreSQL Database', 'database', 'platform', 20, true),
  ('auth_service', 'Authentication & Sessions', 'authentication', 'platform', 15, true),
  ('queue_engine', 'Live Queue Management', 'queue', 'customer', 15, true),
  ('appointment_engine', 'Appointment Booking', 'appointments', 'customer', 15, true),
  ('payments_wallets', 'Payments & Trimly Wallet', 'payments_wallets', 'customer', 15, true),
  ('staff_attendance', 'Staff, Worker ID & Attendance', 'staff_attendance', 'staff', 10, false),
  ('storage_service', 'Salon Logo & Cover Storage', 'storage', 'owner', 5, false),
  ('notifications_service', 'Notifications & Realtime', 'notifications', 'platform', 5, false),
  ('schema_compatibility', 'Database Schema & RPC Parity', 'schema', 'admin', 0, true),
  ('scheduler_heartbeat', 'Background Health Scheduler', 'scheduler', 'admin', 0, false)
ON CONFLICT (service_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.system_health_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_type TEXT NOT NULL DEFAULT 'manual' CHECK (trigger_type IN ('cron', 'manual', 'admin_open', 'edge_function')),
  overall_status TEXT NOT NULL CHECK (overall_status IN ('healthy', 'degraded', 'warning', 'critical', 'unknown', 'maintenance')),
  health_score NUMERIC(5,2),
  coverage_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  checked_services INTEGER NOT NULL DEFAULT 0,
  healthy_services INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_health_checks_created
  ON public.system_health_checks(created_at DESC);

CREATE TABLE IF NOT EXISTS public.system_scheduler_heartbeats (
  scheduler_name TEXT PRIMARY KEY,
  last_started_at TIMESTAMPTZ,
  last_completed_at TIMESTAMPTZ,
  last_status TEXT NOT NULL DEFAULT 'unknown' CHECK (last_status IN ('healthy', 'degraded', 'failed', 'unknown')),
  last_duration_ms INTEGER,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.system_scheduler_heartbeats (scheduler_name)
VALUES ('internal_health_check'), ('monitoring_cleanup')
ON CONFLICT (scheduler_name) DO NOTHING;

-- ============================================================================
-- 3. ERROR GROUPS, ERROR LOGS, INCIDENTS & TIMELINE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.system_error_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fingerprint TEXT NOT NULL UNIQUE,
  app_name TEXT NOT NULL CHECK (app_name IN ('customer', 'owner', 'staff', 'admin', 'backend')),
  module_name TEXT NOT NULL,
  screen_name TEXT,
  operation_name TEXT,
  error_category TEXT NOT NULL DEFAULT 'runtime',
  sanitized_message TEXT NOT NULL,
  sanitized_code TEXT,
  latest_stack TEXT,
  app_version TEXT,
  os_version TEXT,
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  status TEXT NOT NULL DEFAULT 'unresolved' CHECK (status IN ('unresolved', 'acknowledged', 'investigating', 'resolved', 'ignored')),
  occurrence_count INTEGER NOT NULL DEFAULT 1,
  affected_sessions INTEGER NOT NULL DEFAULT 1,
  assigned_admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution_notes TEXT,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_err_groups_status_sev
  ON public.system_error_groups(status, severity, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_sys_err_groups_app_mod
  ON public.system_error_groups(app_name, module_name, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS public.system_error_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID REFERENCES public.system_error_groups(id) ON DELETE CASCADE,
  app_name TEXT NOT NULL,
  module_name TEXT NOT NULL,
  screen_name TEXT,
  operation_name TEXT,
  error_category TEXT NOT NULL DEFAULT 'runtime',
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  sanitized_message TEXT NOT NULL,
  sanitized_code TEXT,
  sanitized_stack TEXT,
  session_hash TEXT,
  app_version TEXT,
  build_number TEXT,
  os_version TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_err_logs_created
  ON public.system_error_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sys_err_logs_group
  ON public.system_error_logs(group_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.system_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  app_name TEXT NOT NULL DEFAULT 'platform',
  module_name TEXT NOT NULL,
  service_key TEXT REFERENCES public.system_service_status(service_key) ON DELETE SET NULL,
  error_group_id UUID REFERENCES public.system_error_groups(id) ON DELETE SET NULL,
  severity TEXT NOT NULL DEFAULT 'high' CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'acknowledged', 'investigating', 'fix_in_progress', 'monitoring', 'resolved', 'reopened')),
  assigned_admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  acknowledged_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  downtime_seconds INTEGER,
  summary TEXT,
  recommended_action TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_incidents_status_sev
  ON public.system_incidents(status, severity, detected_at DESC);

CREATE TABLE IF NOT EXISTS public.system_incident_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  incident_id UUID NOT NULL REFERENCES public.system_incidents(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_inc_hist_inc
  ON public.system_incident_history(incident_id, created_at DESC);

-- ============================================================================
-- 4. PERFORMANCE, ALERTS, DAILY AGGREGATES, AUDIT & MODULE MAINTENANCE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.system_performance_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_name TEXT NOT NULL CHECK (app_name IN ('customer', 'owner', 'staff', 'admin', 'backend')),
  module_name TEXT NOT NULL,
  operation_name TEXT NOT NULL,
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0 AND duration_ms <= 120000),
  succeeded BOOLEAN NOT NULL DEFAULT true,
  app_version TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_perf_recorded
  ON public.system_performance_metrics(recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_sys_perf_app_mod
  ON public.system_performance_metrics(app_name, module_name, recorded_at DESC);

CREATE TABLE IF NOT EXISTS public.system_monitoring_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_key TEXT,
  incident_id UUID REFERENCES public.system_incidents(id) ON DELETE SET NULL,
  app_name TEXT NOT NULL DEFAULT 'platform',
  module_name TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low', 'info')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  acknowledged_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_alerts_created
  ON public.system_monitoring_alerts(created_at DESC);

CREATE TABLE IF NOT EXISTS public.system_daily_aggregates (
  metric_date DATE PRIMARY KEY,
  total_checks INTEGER NOT NULL DEFAULT 0,
  successful_checks INTEGER NOT NULL DEFAULT 0,
  uptime_pct NUMERIC(5,2),
  total_errors INTEGER NOT NULL DEFAULT 0,
  critical_errors INTEGER NOT NULL DEFAULT 0,
  avg_response_ms INTEGER,
  p95_response_ms INTEGER,
  max_response_ms INTEGER,
  app_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Always retained even when monitoring_enabled = false
CREATE TABLE IF NOT EXISTS public.system_monitoring_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  admin_name TEXT NOT NULL,
  action TEXT NOT NULL,
  setting_name TEXT,
  previous_value TEXT,
  new_value TEXT,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_sys_mon_audit_created
  ON public.system_monitoring_audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS public.system_module_maintenance (
  module_key TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT false,
  affected_apps TEXT[] NOT NULL DEFAULT ARRAY['customer', 'owner', 'staff'],
  message TEXT,
  scheduled_start_at TIMESTAMPTZ,
  expected_recovery_at TIMESTAMPTZ,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.system_module_maintenance (module_key, display_name, affected_apps, message)
VALUES
  ('global_platform', 'Global Platform Maintenance', ARRAY['customer','owner','staff'], 'Trimly is briefly undergoing scheduled maintenance. Please check back soon.'),
  ('appointment_booking', 'Appointment Booking', ARRAY['customer','owner'], 'Appointment booking is temporarily paused for maintenance.'),
  ('wallet_recharge', 'Wallet Recharge', ARRAY['customer'], 'Wallet recharges are temporarily unavailable. Existing balances remain safe.'),
  ('qr_attendance', 'QR Attendance Verification', ARRAY['owner','staff'], 'QR attendance verification is temporarily under maintenance.'),
  ('new_queue_entries', 'New Live Queue Entries', ARRAY['customer','staff'], 'New queue entries are temporarily paused. Active customers continue normally.')
ON CONFLICT (module_key) DO NOTHING;

-- ============================================================================
-- 5. NON-RECURSIVE ROW LEVEL SECURITY (ADMINS ONLY FOR DIAGNOSTICS)
-- ============================================================================
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'system_health_settings',
    'system_service_status',
    'system_health_checks',
    'system_scheduler_heartbeats',
    'system_error_groups',
    'system_error_logs',
    'system_incidents',
    'system_incident_history',
    'system_performance_metrics',
    'system_monitoring_alerts',
    'system_daily_aggregates',
    'system_monitoring_audit_logs',
    'system_module_maintenance'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', t);
  END LOOP;
END $$;

-- Module maintenance notices are safe to read by all active users
DROP POLICY IF EXISTS sys_mod_maint_read ON public.system_module_maintenance;
CREATE POLICY sys_mod_maint_read ON public.system_module_maintenance
  FOR SELECT TO authenticated USING (public.account_active());

-- All diagnostic & monitoring tables restricted to authorized admins ONLY
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'system_health_settings',
    'system_service_status',
    'system_health_checks',
    'system_scheduler_heartbeats',
    'system_error_groups',
    'system_error_logs',
    'system_incidents',
    'system_incident_history',
    'system_performance_metrics',
    'system_monitoring_alerts',
    'system_daily_aggregates',
    'system_monitoring_audit_logs'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_admin_read', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_admin() OR public.has_admin_permission(''health.view''))',
      t || '_admin_read', t
    );
  END LOOP;
END $$;

-- Enable Supabase Realtime safely for live Admin Health Dashboard
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.system_service_status;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.system_incidents;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.system_monitoring_alerts;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

-- ============================================================================
-- 6. SAFE, READ-ONLY INTERNAL HEALTH CHECK ENGINE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.run_internal_health_check(
  p_trigger_type TEXT DEFAULT 'manual'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_cron BOOLEAN := (p_trigger_type IN ('cron', 'edge_function') AND current_user IN ('postgres', 'service_role', 'supabase_admin'));
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_start TIMESTAMPTZ := clock_timestamp();
  v_cfg public.system_health_settings%ROWTYPE;
  v_t0 TIMESTAMPTZ;
  v_ms INTEGER;
  v_status TEXT;
  v_err TEXT;
  v_count INTEGER;
  v_missing TEXT[] := '{}';
  v_weighted_sum NUMERIC := 0;
  v_active_weight NUMERIC := 0;
  v_total_weight NUMERIC := 0;
  v_score NUMERIC;
  v_coverage NUMERIC := 0;
  v_overall TEXT := 'unknown';
  v_checked INTEGER := 0;
  v_healthy INTEGER := 0;
  v_essential_down BOOLEAN := false;
  v_svc RECORD;
  v_inc_id UUID;
BEGIN
  IF NOT v_is_cron AND NOT (public.is_admin() OR public.has_admin_permission('health.view')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Admin health permission required.');
  END IF;

  SELECT * INTO v_cfg FROM public.system_health_settings WHERE id = 1;

  -- Check 1: Database core read latency
  v_t0 := clock_timestamp();
  BEGIN
    PERFORM 1 FROM public.platform_settings WHERE id = 1;
    v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
    v_status := CASE
      WHEN v_ms >= v_cfg.critical_api_ms THEN 'critical'
      WHEN v_ms >= v_cfg.slow_api_warning_ms THEN 'degraded'
      ELSE 'healthy'
    END;
    v_err := NULL;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'critical'; v_err := 'Database core query failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'database_core';

  -- Check 2: Auth service tables reachability
  v_t0 := clock_timestamp();
  BEGIN
    SELECT COUNT(*)::integer INTO v_count FROM public.profiles LIMIT 1;
    v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
    v_status := CASE WHEN v_ms >= v_cfg.critical_api_ms THEN 'degraded' ELSE 'healthy' END;
    v_err := NULL;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'critical'; v_err := 'Profile/auth linkage check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'auth_service';

  -- Check 3: Queue management (read-only count, never creates queue entries)
  v_t0 := clock_timestamp();
  BEGIN
    PERFORM COUNT(*) FROM public.queue_entries WHERE status = 'waiting';
    v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
    v_status := CASE WHEN v_ms >= v_cfg.critical_api_ms THEN 'degraded' ELSE 'healthy' END;
    v_err := NULL;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'critical'; v_err := 'Queue read check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'queue_engine';

  -- Check 4: Appointment booking read check
  v_t0 := clock_timestamp();
  BEGIN
    IF EXISTS (SELECT 1 FROM public.system_module_maintenance WHERE module_key = 'appointment_booking' AND is_enabled = true) THEN
      v_status := 'maintenance'; v_ms := 0; v_err := 'Under scheduled maintenance';
    ELSE
      PERFORM COUNT(*) FROM public.appointments WHERE appointment_start >= v_now - interval '1 day';
      v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
      v_status := CASE WHEN v_ms >= v_cfg.critical_api_ms THEN 'degraded' ELSE 'healthy' END;
      v_err := NULL;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'critical'; v_err := 'Appointments read check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'appointment_engine';

  -- Check 5: Payments & Wallet integrity (negative balance guard!)
  v_t0 := clock_timestamp();
  BEGIN
    IF to_regclass('public.customer_wallets') IS NOT NULL THEN
      SELECT COUNT(*)::integer INTO v_count FROM public.customer_wallets WHERE cash_balance_paise < 0 OR promo_balance_paise < 0;
      v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
      IF v_count > 0 THEN
        v_status := 'critical'; v_err := v_count || ' wallet(s) have negative balance';
      ELSE
        v_status := CASE WHEN v_ms >= v_cfg.critical_api_ms THEN 'degraded' ELSE 'healthy' END;
        v_err := NULL;
      END IF;
    ELSE
      v_ms := NULL; v_status := 'unknown'; v_err := 'Wallet table not deployed yet';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'warning'; v_err := 'Wallet integrity check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'payments_wallets';

  -- Check 6: Staff & Attendance read check
  v_t0 := clock_timestamp();
  BEGIN
    IF to_regclass('public.staff_attendance_sessions') IS NOT NULL THEN
      PERFORM COUNT(*) FROM public.staff_attendance_sessions WHERE check_out_at IS NULL;
      v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
      v_status := 'healthy'; v_err := NULL;
    ELSE
      v_ms := NULL; v_status := 'unknown'; v_err := 'Attendance table not deployed yet';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'warning'; v_err := 'Attendance check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'staff_attendance';

  -- Check 7: Storage buckets availability (metadata only)
  v_t0 := clock_timestamp();
  BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN
      SELECT COUNT(*)::integer INTO v_count FROM storage.buckets WHERE id IN ('salon-logos', 'salon-covers');
      v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
      v_status := CASE WHEN v_count >= 2 THEN 'healthy' WHEN v_count >= 1 THEN 'warning' ELSE 'degraded' END;
      v_err := CASE WHEN v_count < 2 THEN 'Expected salon-logos and salon-covers buckets' ELSE NULL END;
    ELSE
      v_ms := NULL; v_status := 'unknown'; v_err := 'Storage schema unavailable';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'warning'; v_err := 'Storage metadata check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'storage_service';

  -- Check 8: Notifications & Realtime publication check
  v_t0 := clock_timestamp();
  BEGIN
    SELECT COUNT(*)::integer INTO v_count FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public';
    v_ms := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000)::integer);
    v_status := CASE WHEN v_count >= 3 THEN 'healthy' ELSE 'warning' END;
    v_err := CASE WHEN v_count < 3 THEN 'Realtime publication missing tables' ELSE NULL END;
  EXCEPTION WHEN OTHERS THEN
    v_ms := NULL; v_status := 'warning'; v_err := 'Realtime check failed';
  END;
  UPDATE public.system_service_status
  SET status = v_status, last_checked_at = v_now, last_response_ms = v_ms,
      consecutive_failures = CASE WHEN v_status IN ('critical','warning') THEN consecutive_failures + 1 ELSE 0 END,
      consecutive_successes = CASE WHEN v_status = 'healthy' THEN consecutive_successes + 1 ELSE 0 END,
      last_error_summary = v_err, updated_at = v_now
  WHERE service_key = 'notifications_service';

  -- Check 9: Schema & RPC compatibility (no SQL leaked!)
  v_missing := '{}';
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='queue_entry_services' AND column_name='assigned_stylist_id') THEN
    v_missing := array_append(v_missing, 'queue_entry_services.assigned_stylist_id');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='get_professional_profile') THEN
    v_missing := array_append(v_missing, 'rpc:get_professional_profile');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='owner_generate_attendance_qr') THEN
    v_missing := array_append(v_missing, 'rpc:owner_generate_attendance_qr');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='get_effective_workforce_settings') THEN
    v_missing := array_append(v_missing, 'rpc:get_effective_workforce_settings');
  END IF;
  UPDATE public.system_service_status
  SET status = CASE WHEN array_length(v_missing, 1) IS NULL THEN 'healthy' ELSE 'warning' END,
      last_checked_at = v_now,
      last_response_ms = 0,
      last_error_summary = CASE WHEN array_length(v_missing, 1) IS NULL THEN NULL ELSE array_length(v_missing, 1) || ' required object(s) missing' END,
      updated_at = v_now
  WHERE service_key = 'schema_compatibility';

  -- Check 10: Scheduler heartbeat
  UPDATE public.system_scheduler_heartbeats
  SET last_started_at = v_start, last_completed_at = v_now, last_status = 'healthy',
      last_duration_ms = GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_start)) * 1000)::integer),
      consecutive_failures = 0, last_error = NULL, updated_at = v_now
  WHERE scheduler_name = 'internal_health_check';

  UPDATE public.system_service_status
  SET status = 'healthy', last_checked_at = v_now, last_response_ms = 0, last_error_summary = NULL, updated_at = v_now
  WHERE service_key = 'scheduler_heartbeat';

  -- Compute weighted overall health score (excludes unknown & maintenance from denominator; shows coverage separately!)
  FOR v_svc IN SELECT * FROM public.system_service_status LOOP
    IF v_svc.weight_pct > 0 THEN
      v_total_weight := v_total_weight + v_svc.weight_pct;
      IF v_svc.status NOT IN ('unknown', 'maintenance') THEN
        v_active_weight := v_active_weight + v_svc.weight_pct;
        v_weighted_sum := v_weighted_sum + v_svc.weight_pct * CASE v_svc.status
          WHEN 'healthy' THEN 1.0
          WHEN 'degraded' THEN 0.7
          WHEN 'warning' THEN 0.45
          ELSE 0.0
        END;
      END IF;
    END IF;
    IF v_svc.status <> 'unknown' THEN
      v_checked := v_checked + 1;
    END IF;
    IF v_svc.status = 'healthy' THEN
      v_healthy := v_healthy + 1;
    END IF;
    IF v_svc.is_essential AND v_svc.status = 'critical' THEN
      v_essential_down := true;
    END IF;

    -- Auto-incident creation & auto-recovery
    IF v_cfg.auto_incidents_enabled THEN
      IF v_svc.status IN ('critical', 'warning') AND v_svc.consecutive_failures >= v_cfg.failed_checks_before_incident THEN
        SELECT id INTO v_inc_id FROM public.system_incidents
        WHERE service_key = v_svc.service_key AND status NOT IN ('resolved') LIMIT 1;
        IF NOT FOUND THEN
          INSERT INTO public.system_incidents (title, app_name, module_name, service_key, severity, status, summary, recommended_action)
          VALUES (
            v_svc.display_name || ' ' || upper(v_svc.status),
            v_svc.app_scope,
            v_svc.category,
            v_svc.service_key,
            CASE WHEN v_svc.status = 'critical' THEN 'critical' ELSE 'high' END,
            'new',
            COALESCE(v_svc.last_error_summary, 'Consecutive health checks failed.'),
            'Run a full health check, inspect recent error logs, and verify Supabase service health.'
          )
          RETURNING id INTO v_inc_id;

          INSERT INTO public.system_incident_history (incident_id, actor_name, action, new_status, note)
          VALUES (v_inc_id, 'Trimly Health Monitor', 'AUTO_CREATED', 'new', COALESCE(v_svc.last_error_summary, 'Failure threshold reached'));

          IF v_cfg.critical_alerts_enabled AND NOT EXISTS (
            SELECT 1 FROM public.system_monitoring_alerts
            WHERE service_key = v_svc.service_key AND created_at >= v_now - make_interval(mins => v_cfg.alert_cooldown_minutes)
          ) THEN
            INSERT INTO public.system_monitoring_alerts (service_key, incident_id, app_name, module_name, severity, title, message)
            VALUES (
              v_svc.service_key, v_inc_id, v_svc.app_scope, v_svc.category,
              CASE WHEN v_svc.status = 'critical' THEN 'critical' ELSE 'high' END,
              v_svc.display_name || ' Issue Detected',
              COALESCE(v_svc.last_error_summary, 'Repeated check failures detected.')
            );
          END IF;
        END IF;
      ELSIF v_svc.status = 'healthy' AND v_svc.consecutive_successes >= v_cfg.success_checks_before_recovery THEN
        FOR v_inc_id IN
          SELECT id FROM public.system_incidents
          WHERE service_key = v_svc.service_key AND status NOT IN ('resolved')
        LOOP
          UPDATE public.system_incidents
          SET status = 'resolved', resolved_at = v_now,
              downtime_seconds = GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_now - detected_at)))::integer),
              updated_at = v_now
          WHERE id = v_inc_id;
          INSERT INTO public.system_incident_history (incident_id, actor_name, action, new_status, note)
          VALUES (v_inc_id, 'Trimly Health Monitor', 'AUTO_RECOVERED', 'resolved', 'Service passed required consecutive healthy checks.');
        END LOOP;
      END IF;
    END IF;
  END LOOP;

  IF v_total_weight > 0 THEN
    v_coverage := ROUND((v_active_weight / v_total_weight) * 100, 1);
  END IF;
  IF v_active_weight > 0 THEN
    v_score := ROUND((v_weighted_sum / v_active_weight) * 100, 1);
  ELSE
    v_score := NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM public.system_module_maintenance WHERE module_key = 'global_platform' AND is_enabled = true) THEN
    v_overall := 'maintenance';
  ELSIF v_essential_down THEN
    v_overall := 'critical';
  ELSIF v_score IS NULL THEN
    v_overall := 'unknown';
  ELSIF v_score >= 95 THEN
    v_overall := 'healthy';
  ELSIF v_score >= 75 THEN
    v_overall := 'degraded';
  ELSIF v_score >= 50 THEN
    v_overall := 'warning';
  ELSE
    v_overall := 'critical';
  END IF;

  INSERT INTO public.system_health_checks (
    trigger_type, overall_status, health_score, coverage_pct,
    checked_services, healthy_services, duration_ms, details, created_by
  ) VALUES (
    p_trigger_type, v_overall, v_score, v_coverage,
    v_checked, v_healthy,
    GREATEST(0, ROUND(EXTRACT(EPOCH FROM (clock_timestamp() - v_start)) * 1000)::integer),
    jsonb_build_object('missing_objects_count', COALESCE(array_length(v_missing, 1), 0)),
    v_uid
  );

  -- Update daily aggregate row
  INSERT INTO public.system_daily_aggregates (metric_date, total_checks, successful_checks, uptime_pct, updated_at)
  VALUES (
    CURRENT_DATE, 1,
    CASE WHEN v_overall IN ('healthy','degraded','maintenance') THEN 1 ELSE 0 END,
    CASE WHEN v_overall IN ('healthy','degraded','maintenance') THEN 100.0 ELSE 0.0 END,
    v_now
  )
  ON CONFLICT (metric_date) DO UPDATE SET
    total_checks = public.system_daily_aggregates.total_checks + 1,
    successful_checks = public.system_daily_aggregates.successful_checks + CASE WHEN v_overall IN ('healthy','degraded','maintenance') THEN 1 ELSE 0 END,
    uptime_pct = ROUND(
      ((public.system_daily_aggregates.successful_checks + CASE WHEN v_overall IN ('healthy','degraded','maintenance') THEN 1 ELSE 0 END)::numeric
        / GREATEST(1, public.system_daily_aggregates.total_checks + 1)) * 100, 2
    ),
    updated_at = v_now;

  RETURN jsonb_build_object(
    'success', true,
    'overall_status', v_overall,
    'health_score', v_score,
    'coverage_pct', v_coverage,
    'checked_services', v_checked,
    'healthy_services', v_healthy,
    'checked_at', v_now
  );
END;
$$;

-- ============================================================================
-- 7. BATCHED CLIENT ERROR & PERFORMANCE INGESTION (RATE-LIMITED & REDACTED)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.report_client_system_error(p_events JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cfg public.system_health_settings%ROWTYPE;
  v_ev JSONB;
  v_idx INTEGER := 0;
  v_accepted INTEGER := 0;
  v_fp TEXT;
  v_app TEXT;
  v_mod TEXT;
  v_msg TEXT;
  v_sev TEXT;
  v_gid UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;

  SELECT * INTO v_cfg FROM public.system_health_settings WHERE id = 1;
  IF NOT COALESCE(v_cfg.monitoring_enabled, true) OR NOT COALESCE(v_cfg.error_collection_enabled, true) THEN
    RETURN jsonb_build_object('success', true, 'accepted', 0, 'skipped', 'monitoring_disabled');
  END IF;

  IF p_events IS NULL OR jsonb_typeof(p_events) <> 'array' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_PAYLOAD');
  END IF;

  FOR v_ev IN SELECT * FROM jsonb_array_elements(p_events) LOOP
    v_idx := v_idx + 1;
    EXIT WHEN v_idx > 20; -- Strict batch cap to protect DB storage

    v_app := lower(COALESCE(v_ev->>'app_name', 'customer'));
    IF v_app NOT IN ('customer', 'owner', 'staff', 'admin', 'backend') THEN
      CONTINUE;
    END IF;
    v_mod := left(COALESCE(NULLIF(trim(v_ev->>'module_name'), ''), 'general'), 80);
    v_msg := left(COALESCE(NULLIF(trim(v_ev->>'sanitized_message'), ''), 'Unexpected error'), 400);
    v_sev := lower(COALESCE(v_ev->>'severity', 'medium'));
    IF v_sev NOT IN ('critical', 'high', 'medium', 'low') THEN v_sev := 'medium'; END IF;
    v_fp := left(COALESCE(NULLIF(trim(v_ev->>'fingerprint'), ''), md5(v_app || ':' || v_mod || ':' || v_msg)), 120);

    INSERT INTO public.system_error_groups (
      fingerprint, app_name, module_name, screen_name, operation_name,
      error_category, sanitized_message, sanitized_code, latest_stack,
      app_version, os_version, severity, status, occurrence_count, affected_sessions
    ) VALUES (
      v_fp, v_app, v_mod, left(v_ev->>'screen_name', 80), left(v_ev->>'operation_name', 80),
      left(COALESCE(v_ev->>'error_category', 'runtime'), 40), v_msg, left(v_ev->>'sanitized_code', 60),
      left(v_ev->>'sanitized_stack', 1500), left(v_ev->>'app_version', 30), left(v_ev->>'os_version', 40),
      v_sev, 'unresolved', 1, 1
    )
    ON CONFLICT (fingerprint) DO UPDATE SET
      occurrence_count = public.system_error_groups.occurrence_count + 1,
      last_seen_at = timezone('utc'::text, now()),
      status = CASE WHEN public.system_error_groups.status = 'resolved' THEN 'unresolved' ELSE public.system_error_groups.status END,
      latest_stack = COALESCE(EXCLUDED.latest_stack, public.system_error_groups.latest_stack)
    RETURNING id INTO v_gid;

    INSERT INTO public.system_error_logs (
      group_id, app_name, module_name, screen_name, operation_name,
      error_category, severity, sanitized_message, sanitized_code, sanitized_stack,
      session_hash, app_version, build_number, os_version
    ) VALUES (
      v_gid, v_app, v_mod, left(v_ev->>'screen_name', 80), left(v_ev->>'operation_name', 80),
      left(COALESCE(v_ev->>'error_category', 'runtime'), 40), v_sev, v_msg,
      left(v_ev->>'sanitized_code', 60), left(v_ev->>'sanitized_stack', 1500),
      left(v_ev->>'session_hash', 64), left(v_ev->>'app_version', 30),
      left(v_ev->>'build_number', 20), left(v_ev->>'os_version', 40)
    );

    v_accepted := v_accepted + 1;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'accepted', v_accepted);
END;
$$;

CREATE OR REPLACE FUNCTION public.report_client_perf_sample(p_samples JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_cfg public.system_health_settings%ROWTYPE;
  v_s JSONB;
  v_idx INTEGER := 0;
  v_accepted INTEGER := 0;
  v_app TEXT;
  v_dur INTEGER;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;
  SELECT * INTO v_cfg FROM public.system_health_settings WHERE id = 1;
  IF NOT COALESCE(v_cfg.monitoring_enabled, true) OR NOT COALESCE(v_cfg.performance_monitoring_enabled, true) THEN
    RETURN jsonb_build_object('success', true, 'accepted', 0);
  END IF;
  IF p_samples IS NULL OR jsonb_typeof(p_samples) <> 'array' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_PAYLOAD');
  END IF;

  FOR v_s IN SELECT * FROM jsonb_array_elements(p_samples) LOOP
    v_idx := v_idx + 1;
    EXIT WHEN v_idx > 20;
    v_app := lower(COALESCE(v_s->>'app_name', 'customer'));
    IF v_app NOT IN ('customer', 'owner', 'staff', 'admin', 'backend') THEN CONTINUE; END IF;
    v_dur := LEAST(120000, GREATEST(0, COALESCE((v_s->>'duration_ms')::integer, 0)));
    INSERT INTO public.system_performance_metrics (app_name, module_name, operation_name, duration_ms, succeeded, app_version)
    VALUES (v_app, left(COALESCE(v_s->>'module_name', 'general'), 60), left(COALESCE(v_s->>'operation_name', 'op'), 60), v_dur, COALESCE((v_s->>'succeeded')::boolean, true), left(v_s->>'app_version', 30));
    v_accepted := v_accepted + 1;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'accepted', v_accepted);
END;
$$;

-- ============================================================================
-- 8. ADMIN DASHBOARD, INCIDENTS, MAINTENANCE, SETTINGS & CLEANUP RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_get_system_health_dashboard(
  p_date_from DATE DEFAULT NULL,
  p_date_to DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
  v_from DATE := COALESCE(p_date_from, CURRENT_DATE - 7);
  v_to DATE := COALESCE(p_date_to, CURRENT_DATE);
  v_cfg public.system_health_settings%ROWTYPE;
  v_latest JSONB;
  v_services JSONB;
  v_errors JSONB;
  v_incidents JSONB;
  v_alerts JSONB;
  v_heartbeats JSONB;
  v_maintenance JSONB;
  v_aggregates JSONB;
  v_audit JSONB;
  v_perf JSONB;
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('health.view')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;

  SELECT * INTO v_cfg FROM public.system_health_settings WHERE id = 1;
  SELECT to_jsonb(c) INTO v_latest FROM (
    SELECT * FROM public.system_health_checks ORDER BY created_at DESC LIMIT 1
  ) c;
  SELECT COALESCE(jsonb_agg(row_to_json(s)::jsonb ORDER BY weight_pct DESC, display_name ASC), '[]'::jsonb)
    INTO v_services FROM public.system_service_status s;
  SELECT COALESCE(jsonb_agg(row_to_json(e)::jsonb), '[]'::jsonb) INTO v_errors FROM (
    SELECT * FROM public.system_error_groups ORDER BY last_seen_at DESC LIMIT 60
  ) e;
  SELECT COALESCE(jsonb_agg(row_to_json(i)::jsonb), '[]'::jsonb) INTO v_incidents FROM (
    SELECT * FROM public.system_incidents ORDER BY detected_at DESC LIMIT 40
  ) i;
  SELECT COALESCE(jsonb_agg(row_to_json(a)::jsonb), '[]'::jsonb) INTO v_alerts FROM (
    SELECT * FROM public.system_monitoring_alerts WHERE acknowledged_at IS NULL ORDER BY created_at DESC LIMIT 20
  ) a;
  SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_heartbeats FROM public.system_scheduler_heartbeats h;
  SELECT COALESCE(jsonb_agg(row_to_json(m)::jsonb ORDER BY module_key), '[]'::jsonb) INTO v_maintenance FROM public.system_module_maintenance m;
  SELECT COALESCE(jsonb_agg(row_to_json(g)::jsonb ORDER BY metric_date ASC), '[]'::jsonb) INTO v_aggregates FROM (
    SELECT * FROM public.system_daily_aggregates WHERE metric_date BETWEEN v_from AND v_to
  ) g;
  SELECT COALESCE(jsonb_agg(row_to_json(l)::jsonb), '[]'::jsonb) INTO v_audit FROM (
    SELECT * FROM public.system_monitoring_audit_logs ORDER BY created_at DESC LIMIT 40
  ) l;

  SELECT jsonb_build_object(
    'sample_count', COUNT(*)::integer,
    'avg_ms', ROUND(AVG(duration_ms))::integer,
    'median_ms', ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms))::integer,
    'p95_ms', ROUND(percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms))::integer,
    'max_ms', MAX(duration_ms)::integer,
    'error_rate_pct', CASE WHEN COUNT(*) > 0 THEN ROUND((COUNT(*) FILTER (WHERE NOT succeeded)::numeric / COUNT(*)) * 100, 2) ELSE NULL END
  ) INTO v_perf
  FROM public.system_performance_metrics
  WHERE recorded_at::date BETWEEN v_from AND v_to;

  RETURN jsonb_build_object(
    'success', true,
    'is_super_admin', (v_scope = 'super_admin'),
    'can_configure', (v_scope = 'super_admin'),
    'can_manage_incidents', (v_scope = 'super_admin' OR public.has_admin_permission('health.manage_incidents')),
    'can_manage_maintenance', (v_scope = 'super_admin'),
    'settings', to_jsonb(v_cfg),
    'latest_check', v_latest,
    'services', v_services,
    'error_groups', v_errors,
    'incidents', v_incidents,
    'alerts', v_alerts,
    'heartbeats', v_heartbeats,
    'maintenance', v_maintenance,
    'daily_aggregates', v_aggregates,
    'perf_summary', v_perf,
    'audit_logs', v_audit,
    'kpi', jsonb_build_object(
      'errors_today', (SELECT COALESCE(SUM(occurrence_count), 0)::integer FROM public.system_error_groups WHERE last_seen_at::date = CURRENT_DATE),
      'critical_errors', (SELECT COUNT(*)::integer FROM public.system_error_groups WHERE severity = 'critical' AND status = 'unresolved'),
      'active_incidents', (SELECT COUNT(*)::integer FROM public.system_incidents WHERE status <> 'resolved'),
      'resolved_incidents', (SELECT COUNT(*)::integer FROM public.system_incidents WHERE status = 'resolved'),
      'measured_uptime_pct', (SELECT ROUND(AVG(uptime_pct), 2) FROM public.system_daily_aggregates WHERE metric_date BETWEEN v_from AND v_to AND total_checks > 0)
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_incident_status(
  p_incident_id UUID,
  p_status TEXT,
  p_severity TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_name TEXT;
  v_inc public.system_incidents%ROWTYPE;
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('health.manage_incidents')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;
  IF p_status NOT IN ('new', 'acknowledged', 'investigating', 'fix_in_progress', 'monitoring', 'resolved', 'reopened') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATUS');
  END IF;
  SELECT * INTO v_inc FROM public.system_incidents WHERE id = p_incident_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND'); END IF;

  UPDATE public.system_incidents
  SET status = p_status,
      severity = COALESCE(p_severity, severity),
      acknowledged_at = CASE WHEN p_status = 'acknowledged' AND acknowledged_at IS NULL THEN timezone('utc'::text, now()) ELSE acknowledged_at END,
      resolved_at = CASE WHEN p_status = 'resolved' THEN timezone('utc'::text, now()) WHEN p_status = 'reopened' THEN NULL ELSE resolved_at END,
      downtime_seconds = CASE WHEN p_status = 'resolved' THEN GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (timezone('utc'::text, now()) - detected_at)))::integer) ELSE downtime_seconds END,
      updated_at = timezone('utc'::text, now())
  WHERE id = p_incident_id;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_name FROM public.profiles WHERE id = v_uid;
  INSERT INTO public.system_incident_history (incident_id, actor_id, actor_name, action, previous_status, new_status, note)
  VALUES (p_incident_id, v_uid, v_name, 'STATUS_UPDATED', v_inc.status, p_status, NULLIF(left(trim(COALESCE(p_note, '')), 400), ''));

  RETURN jsonb_build_object('success', true, 'status', p_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_error_group_status(
  p_group_id UUID,
  p_status TEXT,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('health.manage_incidents')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;
  IF p_status NOT IN ('unresolved', 'acknowledged', 'investigating', 'resolved', 'ignored') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATUS');
  END IF;
  UPDATE public.system_error_groups
  SET status = p_status,
      resolution_notes = COALESCE(NULLIF(left(trim(COALESCE(p_note, '')), 400), ''), resolution_notes)
  WHERE id = p_group_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_acknowledge_health_alert(p_alert_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('health.manage_incidents')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;
  UPDATE public.system_monitoring_alerts
  SET acknowledged_by = v_uid, acknowledged_at = timezone('utc'::text, now())
  WHERE id = p_alert_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_system_health_settings(
  p_settings JSONB,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_name TEXT;
  v_old public.system_health_settings%ROWTYPE;
  v_warn INTEGER;
  v_crit INTEGER;
  v_reason TEXT := NULLIF(left(trim(COALESCE(p_reason, '')), 300), '');
BEGIN
  IF v_scope <> 'super_admin' THEN
    RETURN jsonb_build_object('success', false, 'error', 'SUPER_ADMIN_ONLY', 'message', 'Only Super Admin can change global monitoring settings.');
  END IF;
  SELECT * INTO v_old FROM public.system_health_settings WHERE id = 1 FOR UPDATE;
  v_warn := LEAST(30000, GREATEST(200, COALESCE((p_settings->>'slow_api_warning_ms')::integer, v_old.slow_api_warning_ms)));
  v_crit := GREATEST(v_warn, LEAST(60000, GREATEST(500, COALESCE((p_settings->>'critical_api_ms')::integer, v_old.critical_api_ms))));

  UPDATE public.system_health_settings
  SET monitoring_enabled = COALESCE((p_settings->>'monitoring_enabled')::boolean, monitoring_enabled),
      auto_health_checks_enabled = COALESCE((p_settings->>'auto_health_checks_enabled')::boolean, auto_health_checks_enabled),
      customer_monitoring_enabled = COALESCE((p_settings->>'customer_monitoring_enabled')::boolean, customer_monitoring_enabled),
      owner_monitoring_enabled = COALESCE((p_settings->>'owner_monitoring_enabled')::boolean, owner_monitoring_enabled),
      staff_monitoring_enabled = COALESCE((p_settings->>'staff_monitoring_enabled')::boolean, staff_monitoring_enabled),
      admin_monitoring_enabled = COALESCE((p_settings->>'admin_monitoring_enabled')::boolean, admin_monitoring_enabled),
      database_monitoring_enabled = COALESCE((p_settings->>'database_monitoring_enabled')::boolean, database_monitoring_enabled),
      auth_monitoring_enabled = COALESCE((p_settings->>'auth_monitoring_enabled')::boolean, auth_monitoring_enabled),
      queue_monitoring_enabled = COALESCE((p_settings->>'queue_monitoring_enabled')::boolean, queue_monitoring_enabled),
      booking_monitoring_enabled = COALESCE((p_settings->>'booking_monitoring_enabled')::boolean, booking_monitoring_enabled),
      wallet_monitoring_enabled = COALESCE((p_settings->>'wallet_monitoring_enabled')::boolean, wallet_monitoring_enabled),
      payment_monitoring_enabled = COALESCE((p_settings->>'payment_monitoring_enabled')::boolean, payment_monitoring_enabled),
      storage_monitoring_enabled = COALESCE((p_settings->>'storage_monitoring_enabled')::boolean, storage_monitoring_enabled),
      attendance_monitoring_enabled = COALESCE((p_settings->>'attendance_monitoring_enabled')::boolean, attendance_monitoring_enabled),
      performance_monitoring_enabled = COALESCE((p_settings->>'performance_monitoring_enabled')::boolean, performance_monitoring_enabled),
      error_collection_enabled = COALESCE((p_settings->>'error_collection_enabled')::boolean, error_collection_enabled),
      realtime_updates_enabled = COALESCE((p_settings->>'realtime_updates_enabled')::boolean, realtime_updates_enabled),
      critical_alerts_enabled = COALESCE((p_settings->>'critical_alerts_enabled')::boolean, critical_alerts_enabled),
      recovery_notifications_enabled = COALESCE((p_settings->>'recovery_notifications_enabled')::boolean, recovery_notifications_enabled),
      auto_incidents_enabled = COALESCE((p_settings->>'auto_incidents_enabled')::boolean, auto_incidents_enabled),
      auto_cleanup_enabled = COALESCE((p_settings->>'auto_cleanup_enabled')::boolean, auto_cleanup_enabled),
      check_interval_minutes = CASE WHEN (p_settings->>'check_interval_minutes')::integer IN (1,5,10,15,30,60) THEN (p_settings->>'check_interval_minutes')::integer ELSE check_interval_minutes END,
      slow_api_warning_ms = v_warn,
      critical_api_ms = v_crit,
      failed_checks_before_incident = LEAST(20, GREATEST(1, COALESCE((p_settings->>'failed_checks_before_incident')::integer, failed_checks_before_incident))),
      success_checks_before_recovery = LEAST(20, GREATEST(1, COALESCE((p_settings->>'success_checks_before_recovery')::integer, success_checks_before_recovery))),
      alert_cooldown_minutes = LEAST(180, GREATEST(1, COALESCE((p_settings->>'alert_cooldown_minutes')::integer, alert_cooldown_minutes))),
      raw_error_retention_days = LEAST(365, GREATEST(7, COALESCE((p_settings->>'raw_error_retention_days')::integer, raw_error_retention_days))),
      aggregate_retention_days = LEAST(730, GREATEST(30, COALESCE((p_settings->>'aggregate_retention_days')::integer, aggregate_retention_days))),
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE id = 1;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_name FROM public.profiles WHERE id = v_uid;
  INSERT INTO public.system_monitoring_audit_logs (admin_id, admin_name, action, setting_name, previous_value, new_value, reason)
  VALUES (v_uid, v_name, 'SETTINGS_UPDATED', 'system_health_settings', v_old.monitoring_enabled::text, COALESCE(p_settings->>'monitoring_enabled', v_old.monitoring_enabled::text), v_reason);

  RETURN jsonb_build_object('success', true, 'message', 'System monitoring settings saved.');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_module_maintenance(
  p_module_key TEXT,
  p_enabled BOOLEAN,
  p_message TEXT DEFAULT NULL,
  p_expected_recovery TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_name TEXT;
  v_old BOOLEAN := false;
BEGIN
  IF v_scope <> 'super_admin' THEN
    RETURN jsonb_build_object('success', false, 'error', 'SUPER_ADMIN_ONLY', 'message', 'Only Super Admin can change maintenance mode.');
  END IF;
  SELECT is_enabled INTO v_old FROM public.system_module_maintenance WHERE module_key = p_module_key;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND'); END IF;

  UPDATE public.system_module_maintenance
  SET is_enabled = p_enabled,
      message = COALESCE(NULLIF(left(trim(COALESCE(p_message, '')), 300), ''), message),
      expected_recovery_at = p_expected_recovery,
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE module_key = p_module_key;

  IF p_module_key = 'global_platform' THEN
    UPDATE public.platform_settings SET maintenance_mode = p_enabled, updated_by = v_uid, updated_at = now() WHERE id = 1;
  END IF;

  SELECT COALESCE(NULLIF(trim(full_name), ''), 'Administrator') INTO v_name FROM public.profiles WHERE id = v_uid;
  INSERT INTO public.system_monitoring_audit_logs (admin_id, admin_name, action, setting_name, previous_value, new_value, reason)
  VALUES (v_uid, v_name, 'MAINTENANCE_CHANGED', p_module_key, v_old::text, p_enabled::text, left(COALESCE(p_message, ''), 200));

  RETURN jsonb_build_object('success', true, 'is_enabled', p_enabled);
END;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_expired_monitoring_data()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cfg public.system_health_settings%ROWTYPE;
  v_raw INTEGER := 0;
  v_perf INTEGER := 0;
  v_chk INTEGER := 0;
  v_agg INTEGER := 0;
BEGIN
  SELECT * INTO v_cfg FROM public.system_health_settings WHERE id = 1;
  IF NOT COALESCE(v_cfg.auto_cleanup_enabled, true) THEN
    RETURN jsonb_build_object('success', true, 'skipped', true);
  END IF;

  DELETE FROM public.system_error_logs WHERE created_at < now() - make_interval(days => COALESCE(v_cfg.raw_error_retention_days, 30));
  GET DIAGNOSTICS v_raw = ROW_COUNT;
  DELETE FROM public.system_performance_metrics WHERE recorded_at < now() - make_interval(days => COALESCE(v_cfg.raw_error_retention_days, 30));
  GET DIAGNOSTICS v_perf = ROW_COUNT;
  DELETE FROM public.system_health_checks WHERE created_at < now() - make_interval(days => COALESCE(v_cfg.raw_error_retention_days, 30));
  GET DIAGNOSTICS v_chk = ROW_COUNT;
  DELETE FROM public.system_daily_aggregates WHERE metric_date < CURRENT_DATE - COALESCE(v_cfg.aggregate_retention_days, 90);
  GET DIAGNOSTICS v_agg = ROW_COUNT;

  UPDATE public.system_scheduler_heartbeats
  SET last_completed_at = timezone('utc'::text, now()), last_status = 'healthy', last_error = NULL, updated_at = timezone('utc'::text, now())
  WHERE scheduler_name = 'monitoring_cleanup';

  RETURN jsonb_build_object('success', true, 'deleted_error_logs', v_raw, 'deleted_perf', v_perf, 'deleted_checks', v_chk, 'deleted_aggregates', v_agg);
END;
$$;

-- ============================================================================
-- 9. FUNCTION GRANTS (AUTHENTICATED ONLY; NO ANON/PUBLIC ACCESS)
-- ============================================================================
REVOKE ALL ON FUNCTION public.run_internal_health_check(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.run_internal_health_check(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.report_client_system_error(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_client_system_error(JSONB) TO authenticated;

REVOKE ALL ON FUNCTION public.report_client_perf_sample(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_client_perf_sample(JSONB) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_get_system_health_dashboard(DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_system_health_dashboard(DATE, DATE) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_incident_status(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_incident_status(UUID, TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_error_group_status(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_error_group_status(UUID, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_acknowledge_health_alert(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_acknowledge_health_alert(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_system_health_settings(JSONB, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_system_health_settings(JSONB, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_module_maintenance(TEXT, BOOLEAN, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_module_maintenance(TEXT, BOOLEAN, TEXT, TIMESTAMPTZ) TO authenticated;

REVOKE ALL ON FUNCTION public.cleanup_expired_monitoring_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_monitoring_data() TO service_role;

-- Optional pg_cron schedule (safe no-op if extension not enabled on project)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('trimly-health-check-5m', '*/5 * * * *', $job$SELECT public.run_internal_health_check('cron');$job$);
    PERFORM cron.schedule('trimly-monitoring-cleanup-daily', '15 3 * * *', $job$SELECT public.cleanup_expired_monitoring_data();$job$);
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

NOTIFY pgrst, 'reload schema';
