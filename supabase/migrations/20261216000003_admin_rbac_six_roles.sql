-- Backward-compatible migration: 6-role Admin RBAC, centralized permissions, and Super Admin protection
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_admin_scope_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_admin_scope_check
  CHECK (
    admin_scope IN (
      'super_admin',
      'operations_admin',
      'finance_admin',
      'support_admin',
      'account_admin',
      'analytics_admin',
      'verification_admin',
      'regional_manager'
    )
  );

CREATE TABLE IF NOT EXISTS public.admin_role_permissions (
  admin_scope TEXT NOT NULL,
  permission TEXT NOT NULL,
  PRIMARY KEY (admin_scope, permission)
);

INSERT INTO public.admin_role_permissions (admin_scope, permission)
VALUES
  -- Super Admin
  ('super_admin', 'shops.view'), ('super_admin', 'shops.approve'), ('super_admin', 'shops.suspend'),
  ('super_admin', 'queues.manage'), ('super_admin', 'accounts.view'), ('super_admin', 'accounts.create'),
  ('super_admin', 'accounts.suspend'), ('super_admin', 'admins.manage'), ('super_admin', 'payments.view'),
  ('super_admin', 'settlements.verify'), ('super_admin', 'refunds.process'), ('super_admin', 'fees.configure'),
  ('super_admin', 'support.manage'), ('super_admin', 'analytics.view'), ('super_admin', 'locations.view'),
  ('super_admin', 'audit.view'), ('super_admin', 'platform.manage'),
  -- Operations Admin
  ('operations_admin', 'shops.view'), ('operations_admin', 'shops.approve'),
  ('operations_admin', 'shops.suspend'), ('operations_admin', 'queues.manage'),
  -- Finance Admin
  ('finance_admin', 'payments.view'), ('finance_admin', 'settlements.verify'), ('finance_admin', 'refunds.process'),
  -- Support Admin
  ('support_admin', 'support.manage'), ('support_admin', 'accounts.view'),
  ('support_admin', 'payments.view'), ('support_admin', 'audit.view'),
  -- Account Admin
  ('account_admin', 'accounts.view'), ('account_admin', 'accounts.create'),
  ('account_admin', 'accounts.suspend'), ('account_admin', 'audit.view'),
  -- Analytics Admin
  ('analytics_admin', 'analytics.view')
ON CONFLICT (admin_scope, permission) DO NOTHING;

ALTER TABLE public.admin_role_permissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_role_permissions FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.admin_role_permissions TO authenticated;
DROP POLICY IF EXISTS admin_role_permissions_read ON public.admin_role_permissions;
CREATE POLICY admin_role_permissions_read ON public.admin_role_permissions
  FOR SELECT TO authenticated USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.has_admin_permission(p_permission TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT;
  v_role TEXT;
  v_state TEXT;
BEGIN
  SELECT role, admin_scope, account_state
  INTO v_role, v_scope, v_state
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_role IS DISTINCT FROM 'admin' OR v_state IS DISTINCT FROM 'active' THEN
    RETURN FALSE;
  END IF;

  IF v_scope IN ('verification_admin', 'regional_manager') THEN
    v_scope := 'operations_admin';
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.admin_role_permissions
    WHERE admin_scope = v_scope AND permission = p_permission
  );
END;
$$;

REVOKE ALL ON FUNCTION public.has_admin_permission(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_admin_permission(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_admin_scope(p_user_id UUID, p_scope TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_scope TEXT;
  v_target public.profiles%ROWTYPE;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;

  SELECT admin_scope INTO v_caller_scope FROM public.profiles WHERE id = auth.uid();
  IF v_caller_scope IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Super Admin scope required to change administrative roles';
  END IF;

  IF p_scope NOT IN (
    'super_admin',
    'operations_admin',
    'finance_admin',
    'support_admin',
    'account_admin',
    'analytics_admin'
  ) THEN
    RAISE EXCEPTION 'Invalid admin role: %', p_scope;
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_target.role <> 'admin' THEN
    RAISE EXCEPTION 'Target account is not an administrator';
  END IF;

  IF v_target.id = auth.uid() AND p_scope <> 'super_admin' THEN
    RAISE EXCEPTION 'Cannot demote your own Super Admin role';
  END IF;

  IF v_target.admin_scope = 'super_admin' AND p_scope <> 'super_admin' THEN
    PERFORM pg_advisory_xact_lock(19870221);
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE role = 'admin' AND account_state = 'active' AND admin_scope = 'super_admin' AND id <> v_target.id
    ) THEN
      RAISE EXCEPTION 'Cannot demote the last active Super Admin';
    END IF;
  END IF;

  UPDATE public.profiles
  SET admin_scope = p_scope, updated_at = NOW()
  WHERE id = p_user_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    auth.uid(),
    'ADMIN_SCOPE_UPDATED',
    'profiles',
    p_user_id::TEXT,
    jsonb_build_object(
      'previous_scope', v_target.admin_scope,
      'new_scope', p_scope
    )
  );

  RETURN jsonb_build_object('success', TRUE, 'user_id', p_user_id, 'admin_scope', p_scope);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_admin_scope(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_admin_scope(UUID, TEXT) TO authenticated;

-- Controlled Super Admin bootstrap helper (requires verified administrator UUID; never auto-promotes all admins)
-- Usage in SQL Editor: SELECT public.bootstrap_super_admin('<verified-admin-uuid>');
CREATE OR REPLACE FUNCTION public.bootstrap_super_admin(p_admin_uuid UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.profiles
  SET role = 'admin', admin_scope = 'super_admin', account_state = 'active', updated_at = NOW()
  WHERE id = p_admin_uuid;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile % not found', p_admin_uuid;
  END IF;

  RETURN jsonb_build_object('success', TRUE, 'super_admin_id', p_admin_uuid);
END;
$$;

REVOKE ALL ON FUNCTION public.bootstrap_super_admin(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bootstrap_super_admin(UUID) TO service_role;
