-- Add optional private gender field to profiles for personalized customer salon recommendations
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gender TEXT
    CHECK (gender IS NULL OR gender IN ('male', 'female', 'prefer_not_to_say'));

-- Allow authenticated users to update their own gender column (profiles uses column-level UPDATE grants)
GRANT UPDATE (gender) ON public.profiles TO authenticated;

-- Update handle_new_user() to safely store optional signup gender metadata without exposing or forcing it
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_name TEXT;
    v_referral_code TEXT;
    v_raw_gender TEXT;
    v_gender TEXT := NULL;
BEGIN
    v_name := COALESCE(
        NEW.raw_user_meta_data->>'full_name',
        NEW.raw_user_meta_data->>'name',
        split_part(NEW.email, '@', 1)
    );

    v_raw_gender := NULLIF(LOWER(TRIM(COALESCE(NEW.raw_user_meta_data->>'gender', ''))), '');
    IF v_raw_gender IN ('male', 'female') THEN
        v_gender := v_raw_gender;
    END IF;

    INSERT INTO public.profiles (id, role, full_name, phone, avatar_url, gender)
    VALUES (
        NEW.id,
        'customer'::user_role,
        v_name,
        NEW.raw_user_meta_data->>'phone',
        NEW.raw_user_meta_data->>'avatar_url',
        v_gender
    )
    ON CONFLICT (id) DO UPDATE SET
        full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
        gender = COALESCE(EXCLUDED.gender, public.profiles.gender),
        updated_at = timezone('utc'::text, now());

    v_referral_code := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data->>'referral_code', '')), '');
    IF v_referral_code IS NOT NULL THEN
        BEGIN
            PERFORM public._apply_referral_for(NEW.id, v_referral_code);
        EXCEPTION WHEN OTHERS THEN
            NULL;
        END;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
