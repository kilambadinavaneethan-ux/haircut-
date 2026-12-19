-- Fix Admin Registration Role Bug & Harden 6-Role RBAC
-- Migration: 20261219000001_fix_admin_role_assignment_and_rbac.sql
-- Backward-compatible additive migration; does NOT modify existing production accounts.

-- 1. Remove dangerous DEFAULT 'super_admin' from profiles.admin_scope
ALTER TABLE public.profiles
  ALTER COLUMN admin_scope DROP NOT NULL;

ALTER TABLE public.profiles
  ALTER COLUMN admin_scope DROP DEFAULT;

-- 2. Ensure all 6 canonical admin roles + legacy compatibility scopes are valid
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_admin_scope_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_admin_scope_check
  CHECK (
    admin_scope IS NULL OR admin_scope IN (
      'super_admin',
      'operations_admin',
      'finance_admin',
      'support_admin',
      'account_admin',
      'analytics_admin',
      'review_admin',
      'read_only_analyst',
      'verification_admin',
      'regional_manager'
    )
  );

-- 3. Atomic RPC to promote a user to admin WITH an explicit validated admin_scope
-- Eliminates any possibility of defaulting to super_admin during registration.
CREATE OR REPLACE FUNCTION public.admin_provision_admin_role(
  p_user_id UUID,
  p_scope TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_role TEXT;
  v_caller_scope TEXT;
  v_caller_state TEXT;
  v_target public.profiles%ROWTYPE;
BEGIN
  SELECT role, admin_scope, account_state
  INTO v_caller_role, v_caller_scope, v_caller_state
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_caller_role IS DISTINCT FROM 'admin'
     OR v_caller_state IS DISTINCT FROM 'active'
     OR v_caller_scope IS DISTINCT FROM 'super_admin' THEN
    INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES (
      auth.uid(),
      'ADMIN_PROVISION_DENIED',
      'profiles',
      p_user_id::text,
      jsonb_build_object('requested_scope', p_scope, 'caller_scope', v_caller_scope)
    );
    RAISE EXCEPTION 'Active Super Admin privileges required to create or assign administrator roles';
  END IF;

  IF p_scope IS NULL OR p_scope NOT IN (
    'super_admin',
    'operations_admin',
    'finance_admin',
    'support_admin',
    'account_admin',
    'analytics_admin'
  ) THEN
    RAISE EXCEPTION 'Invalid or missing administrator role: %', COALESCE(p_scope, 'NULL');
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user profile not found';
  END IF;

  UPDATE public.profiles
  SET role = 'admin',
      admin_scope = p_scope,
      updated_at = now()
  WHERE id = p_user_id;

  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
  VALUES (
    auth.uid(),
    'ADMIN_ROLE_PROVISIONED',
    'profiles',
    p_user_id::text,
    jsonb_build_object(
      'previous_role', v_target.role,
      'new_role', 'admin',
      'previous_scope', v_target.admin_scope,
      'new_scope', p_scope,
      'result', 'success'
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'user_id', p_user_id,
    'role', 'admin',
    'previous_scope', v_target.admin_scope,
    'admin_scope', p_scope
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_provision_admin_role(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_provision_admin_role(UUID, TEXT) TO authenticated;

-- 4. Hardened admin_set_admin_scope RPC with last-Super-Admin protection & full audit trail
CREATE OR REPLACE FUNCTION public.admin_set_admin_scope(p_user_id UUID, p_scope TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_role TEXT;
  v_caller_scope TEXT;
  v_caller_state TEXT;
  v_target public.profiles%ROWTYPE;
  v_other_super_admins INTEGER;
BEGIN
  SELECT role, admin_scope, account_state
  INTO v_caller_role, v_caller_scope, v_caller_state
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_caller_role IS DISTINCT FROM 'admin'
     OR v_caller_state IS DISTINCT FROM 'active'
     OR v_caller_scope IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Active Super Admin scope required to change administrative roles';
  END IF;

  IF p_scope IS NULL OR p_scope NOT IN (
    'super_admin',
    'operations_admin',
    'finance_admin',
    'support_admin',
    'account_admin',
    'analytics_admin',
    'review_admin',
    'read_only_analyst'
  ) THEN
    RAISE EXCEPTION 'Invalid admin role: %', COALESCE(p_scope, 'NULL');
  END IF;

  PERFORM pg_advisory_xact_lock(19870221);

  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_target.role <> 'admin' THEN
    RAISE EXCEPTION 'Target administrator not found';
  END IF;

  IF p_user_id = auth.uid() AND p_scope <> 'super_admin' THEN
    RAISE EXCEPTION 'You cannot downgrade your own Super Admin role';
  END IF;

  IF v_target.admin_scope = 'super_admin' AND v_target.account_state = 'active' AND p_scope <> 'super_admin' THEN
    SELECT COUNT(*)::integer INTO v_other_super_admins
    FROM public.profiles
    WHERE role = 'admin'
      AND account_state = 'active'
      AND admin_scope = 'super_admin'
      AND id <> p_user_id;

    IF v_other_super_admins < 1 THEN
      RAISE EXCEPTION 'Cannot downgrade the last active Super Admin';
    END IF;
  END IF;

  UPDATE public.profiles
  SET admin_scope = p_scope,
      updated_at = now()
  WHERE id = p_user_id;

  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
  VALUES (
    auth.uid(),
    'ADMIN_SCOPE_CHANGED',
    'profiles',
    p_user_id::text,
    jsonb_build_object(
      'previous_scope', v_target.admin_scope,
      'new_scope', p_scope,
      'result', 'success'
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'user_id', p_user_id,
    'previous_scope', v_target.admin_scope,
    'admin_scope', p_scope
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_admin_scope(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_admin_scope(UUID, TEXT) TO authenticated;

-- 5. Safe read-only diagnostic query (do NOT auto-modify existing production accounts):
-- Run manually in SQL Editor to review any admins provisioned as super_admin when a different scope was requested:
--
-- SELECT
--   p.id,
--   p.full_name,
--   p.admin_scope AS current_scope,
--   p.account_state,
--   al.payload->>'admin_scope' AS requested_scope_in_audit,
--   al.created_at AS provisioned_at
-- FROM public.profiles p
-- LEFT JOIN public.audit_logs al
--   ON al.entity_id = p.id::text
--  AND al.action IN ('ACCOUNT_PROVISIONED_BY_ADMIN', 'ADMIN_ROLE_PROVISIONED')
-- WHERE p.role = 'admin'
-- ORDER BY p.created_at DESC;
