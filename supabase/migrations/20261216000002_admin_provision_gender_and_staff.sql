-- Backward-compatible migration: server-enforced first-login password change & admin staff assignment
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION public.mark_password_changed()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.profiles
  SET must_change_password = FALSE, updated_at = NOW()
  WHERE id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.mark_password_changed() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_password_changed() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_assign_staff_to_shop(
  p_user_id UUID,
  p_shop_id UUID,
  p_designation TEXT DEFAULT 'barber'
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_role TEXT := COALESCE(NULLIF(TRIM(LOWER(p_designation)), ''), 'barber');
BEGIN
  IF public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.shops WHERE id = p_shop_id) THEN
    RAISE EXCEPTION 'Selected salon does not exist';
  END IF;

  INSERT INTO public.shop_staff (shop_id, user_id, role)
  VALUES (p_shop_id, p_user_id, v_clean_role)
  ON CONFLICT (shop_id, user_id) DO UPDATE
    SET role = EXCLUDED.role;

  RETURN jsonb_build_object('success', TRUE, 'shop_id', p_shop_id, 'role', v_clean_role);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_assign_staff_to_shop(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_assign_staff_to_shop(UUID, UUID, TEXT) TO authenticated;
