-- ============================================================================
-- TRIMLY PRODUCTION (hoalmucoxcnvoplhfdcr) — SECURE INITIAL SUPER ADMIN SETUP
--
-- HOW TO USE:
-- 1. First, create your personal admin user inside Supabase Dashboard:
--    Authentication → Users → Add User (use your verified email & a strong
--    unique password stored in your password manager).
-- 2. Confirm "Auto Confirm User" is checked (or verify via email link).
-- 3. Replace 'REPLACE_WITH_VERIFIED_ADMIN_EMAIL' below with that exact email.
-- 4. Run this script ONCE in the Supabase SQL Editor for hoalmucoxcnvoplhfdcr.
-- 5. NEVER hardcode or commit passwords or emails into Git.
-- ============================================================================

DO $$
DECLARE
  v_target_email TEXT := 'REPLACE_WITH_VERIFIED_ADMIN_EMAIL';
  v_user_id UUID;
BEGIN
  IF v_target_email = 'REPLACE_WITH_VERIFIED_ADMIN_EMAIL' THEN
    RAISE EXCEPTION 'Replace REPLACE_WITH_VERIFIED_ADMIN_EMAIL with your verified Auth user email before running.';
  END IF;

  SELECT id INTO v_user_id
  FROM auth.users
  WHERE lower(email) = lower(v_target_email)
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'No auth.users record found for %. Create the user in Authentication → Users first.', v_target_email;
  END IF;

  INSERT INTO public.profiles (id, role, full_name, admin_scope, account_state)
  VALUES (v_user_id, 'admin', 'Platform Super Admin', 'super_admin', 'active')
  ON CONFLICT (id) DO UPDATE
  SET
    role = 'admin',
    admin_scope = 'super_admin',
    account_state = 'active',
    updated_at = timezone('utc'::text, now());

  RAISE NOTICE 'Super Admin promoted successfully for user id %', v_user_id;
END $$;

-- Read-only confirmation
SELECT id, role, admin_scope, account_state
FROM public.profiles
WHERE role = 'admin';
