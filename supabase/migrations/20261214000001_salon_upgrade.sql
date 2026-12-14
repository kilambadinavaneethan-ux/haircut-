-- Phase 1: QuickCut Men's, Women's & Unisex Smart Salon Platform Upgrade
-- Preserves all existing shops, bookings, financial ledger entries, and RLS isolation.
-- Existing shops remain temporarily unclassified (salon_type IS NULL) until confirmed by owner/admin.

-- ============================================================================
-- 1. Shops Extensions (Salon Classification, Capabilities & Appointment Rules)
-- ============================================================================
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS salon_type TEXT
    CHECK (salon_type IS NULL OR salon_type IN ('men', 'women', 'unisex')),
  ADD COLUMN IF NOT EXISTS pending_salon_type TEXT
    CHECK (pending_salon_type IS NULL OR pending_salon_type IN ('men', 'women', 'unisex')),
  ADD COLUMN IF NOT EXISTS salon_description TEXT,
  ADD COLUMN IF NOT EXISTS supports_live_queue BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS supports_appointments BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS supports_walkins BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS number_of_chairs INTEGER NOT NULL DEFAULT 1
    CHECK (number_of_chairs >= 1),
  ADD COLUMN IF NOT EXISTS number_of_stylists INTEGER NOT NULL DEFAULT 1
    CHECK (number_of_stylists >= 0),
  ADD COLUMN IF NOT EXISTS private_room_available BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS accepts_cash BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS accepts_upi BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS salon_type_confirmed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS salon_type_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS advance_booking_days INTEGER NOT NULL DEFAULT 14
    CHECK (advance_booking_days >= 1 AND advance_booking_days <= 90),
  ADD COLUMN IF NOT EXISTS slot_interval_minutes INTEGER NOT NULL DEFAULT 30
    CHECK (slot_interval_minutes IN (15, 20, 30, 45, 60)),
  ADD COLUMN IF NOT EXISTS min_prep_minutes INTEGER NOT NULL DEFAULT 15
    CHECK (min_prep_minutes >= 0 AND min_prep_minutes <= 240),
  ADD COLUMN IF NOT EXISTS cancellation_window_minutes INTEGER NOT NULL DEFAULT 60
    CHECK (cancellation_window_minutes >= 0 AND cancellation_window_minutes <= 1440),
  ADD COLUMN IF NOT EXISTS arrival_grace_minutes INTEGER NOT NULL DEFAULT 15
    CHECK (arrival_grace_minutes >= 5 AND arrival_grace_minutes <= 120),
  ADD COLUMN IF NOT EXISTS max_daily_appointments INTEGER
    CHECK (max_daily_appointments IS NULL OR max_daily_appointments >= 1);

CREATE INDEX IF NOT EXISTS idx_shops_salon_type_status
  ON public.shops(salon_type, status);

-- ============================================================================
-- 2. Service Categories & Services Extensions
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.service_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  name_tamil TEXT,
  description TEXT,
  audience TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('men', 'women', 'all')),
  icon TEXT NOT NULL DEFAULT 'sparkles-outline',
  image_url TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(audience, name)
);

ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_categories FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_categories TO authenticated;

DROP POLICY IF EXISTS active_service_categories ON public.service_categories;
CREATE POLICY active_service_categories ON public.service_categories
  AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));

DROP POLICY IF EXISTS read_service_categories ON public.service_categories;
CREATE POLICY read_service_categories ON public.service_categories
  FOR SELECT TO authenticated USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS manage_service_categories ON public.service_categories;
CREATE POLICY manage_service_categories ON public.service_categories
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

INSERT INTO public.service_categories (name, name_tamil, description, audience, icon, display_order)
VALUES
  ('Men Haircut & Styling', 'ஆண்கள் முடி வெட்டு & ஸ்டைலிங்', 'Classic, fade, layer, kids cuts & styling', 'men', 'cut-outline', 10),
  ('Beard & Shave', 'தாடி & ஷேவிங்', 'Trimming, shaping, clean & premium shaves', 'men', 'man-outline', 20),
  ('Men Hair Care', 'ஆண்கள் முடி பராமரிப்பு', 'Wash, hair spa, colouring & head massage', 'men', 'water-outline', 30),
  ('Men Skin Care', 'ஆண்கள் சரும பராமரிப்பு', 'Facial, cleanup, face massage & de-tan', 'men', 'sunny-outline', 40),
  ('Groom & Men Packages', 'மணமகன் & ஆண்கள் தொகுப்பு', 'Combo grooming & groom packages', 'men', 'gift-outline', 50),
  ('Women Haircut & Styling', 'பெண்கள் முடி வெட்டு & ஸ்டைலிங்', 'Trimming, layer, step, bob, blow dry & styling', 'women', 'woman-outline', 60),
  ('Women Hair Care', 'பெண்கள் முடி பராமரிப்பு', 'Wash, spa, highlight, smoothing, keratin', 'women', 'sparkles-outline', 70),
  ('Beauty & Threading', 'அழகு & த்ரெடிங்', 'Eyebrow/face threading, facial, de-tan & makeup', 'women', 'flower-outline', 80),
  ('Waxing', 'வாக்சிங்', 'Hand, leg & salon-configured waxing', 'women', 'body-outline', 90),
  ('Nail Care', 'நகம் பராமரிப்பு', 'Manicure, pedicure, nail art & extensions', 'women', 'color-palette-outline', 100),
  ('Bridal & Occasion', 'மணப்பெண் அலங்காரம்', 'Bridal, engagement, reception makeup & saree draping', 'women', 'ribbon-outline', 110),
  ('Common & Unisex Services', 'அனைவருக்குமான சேவைகள்', 'Common hair care, spa & family packages', 'all', 'people-outline', 120)
ON CONFLICT (audience, name) DO NOTHING;

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.service_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS service_audience TEXT NOT NULL DEFAULT 'all'
    CHECK (service_audience IN ('men', 'women', 'all')),
  ADD COLUMN IF NOT EXISTS service_description TEXT,
  ADD COLUMN IF NOT EXISTS supports_live_queue BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS supports_appointments BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS required_resource TEXT,
  ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS package_service_ids UUID[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_services_shop_audience
  ON public.services(shop_id, is_active, service_audience, display_order);

-- ============================================================================
-- 3. Stylists (Barbers) Extensions, Staff Services & Staff Schedules
-- ============================================================================
ALTER TABLE public.barbers
  ADD COLUMN IF NOT EXISTS gender TEXT
    CHECK (gender IS NULL OR gender IN ('male', 'female', 'non_binary', 'prefer_not_to_say')),
  ADD COLUMN IF NOT EXISTS specialization TEXT,
  ADD COLUMN IF NOT EXISTS years_experience INTEGER
    CHECK (years_experience IS NULL OR years_experience >= 0),
  ADD COLUMN IF NOT EXISTS display_name TEXT,
  ADD COLUMN IF NOT EXISTS bio TEXT,
  ADD COLUMN IF NOT EXISTS shift_start TIME,
  ADD COLUMN IF NOT EXISTS shift_end TIME;

CREATE TABLE IF NOT EXISTS public.staff_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  custom_duration_minutes INTEGER CHECK (custom_duration_minutes IS NULL OR custom_duration_minutes > 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(barber_id, service_id)
);

CREATE INDEX IF NOT EXISTS idx_staff_services_shop_service
  ON public.staff_services(shop_id, service_id, is_active);

CREATE OR REPLACE FUNCTION public.fn_guard_staff_service_same_shop()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_barber_shop UUID;
  v_service_shop UUID;
BEGIN
  SELECT shop_id INTO v_barber_shop FROM public.barbers WHERE id = NEW.barber_id;
  SELECT shop_id INTO v_service_shop FROM public.services WHERE id = NEW.service_id;
  IF v_barber_shop IS NULL OR v_service_shop IS NULL THEN
    RAISE EXCEPTION 'Stylist or service not found';
  END IF;
  IF v_barber_shop <> NEW.shop_id OR v_service_shop <> NEW.shop_id THEN
    RAISE EXCEPTION 'Cross-salon stylist/service assignment is forbidden';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_staff_service_same_shop ON public.staff_services;
CREATE TRIGGER trg_guard_staff_service_same_shop
  BEFORE INSERT OR UPDATE ON public.staff_services
  FOR EACH ROW EXECUTE FUNCTION public.fn_guard_staff_service_same_shop();

ALTER TABLE public.staff_services ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_services FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_services TO authenticated;

DROP POLICY IF EXISTS active_staff_services ON public.staff_services;
CREATE POLICY active_staff_services ON public.staff_services
  AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));

DROP POLICY IF EXISTS read_staff_services ON public.staff_services;
CREATE POLICY read_staff_services ON public.staff_services
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR EXISTS (SELECT 1 FROM public.shops s WHERE s.id = staff_services.shop_id AND s.status = 'approved')
  );

DROP POLICY IF EXISTS manage_staff_services ON public.staff_services;
CREATE POLICY manage_staff_services ON public.staff_services
  FOR ALL TO authenticated
  USING (public.is_shop_owner(shop_id) OR public.is_admin())
  WITH CHECK (public.is_shop_owner(shop_id) OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.staff_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL CHECK (day_of_week >= 0 AND day_of_week <= 6),
  start_time TIME NOT NULL DEFAULT TIME '09:00:00',
  end_time TIME NOT NULL DEFAULT TIME '21:00:00',
  is_working BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(barber_id, day_of_week),
  CHECK (end_time > start_time)
);

ALTER TABLE public.staff_schedules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_schedules FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_schedules TO authenticated;

DROP POLICY IF EXISTS active_staff_schedules ON public.staff_schedules;
CREATE POLICY active_staff_schedules ON public.staff_schedules
  AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));

DROP POLICY IF EXISTS read_staff_schedules ON public.staff_schedules;
CREATE POLICY read_staff_schedules ON public.staff_schedules
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR EXISTS (SELECT 1 FROM public.shops s WHERE s.id = staff_schedules.shop_id AND s.status = 'approved')
  );

DROP POLICY IF EXISTS manage_staff_schedules ON public.staff_schedules;
CREATE POLICY manage_staff_schedules ON public.staff_schedules
  FOR ALL TO authenticated
  USING (public.is_shop_owner(shop_id) OR public.is_admin())
  WITH CHECK (public.is_shop_owner(shop_id) OR public.is_admin());

-- ============================================================================
-- 4. Salon Facilities & Resources
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.salon_facilities (
  shop_id UUID PRIMARY KEY REFERENCES public.shops(id) ON DELETE CASCADE,
  air_conditioning BOOLEAN NOT NULL DEFAULT false,
  parking BOOLEAN NOT NULL DEFAULT false,
  wifi BOOLEAN NOT NULL DEFAULT false,
  drinking_water BOOLEAN NOT NULL DEFAULT false,
  waiting_area BOOLEAN NOT NULL DEFAULT true,
  private_service_room BOOLEAN NOT NULL DEFAULT false,
  bridal_makeup_room BOOLEAN NOT NULL DEFAULT false,
  hair_wash_station BOOLEAN NOT NULL DEFAULT false,
  female_stylist_available BOOLEAN NOT NULL DEFAULT false,
  male_stylist_available BOOLEAN NOT NULL DEFAULT false,
  childrens_services BOOLEAN NOT NULL DEFAULT false,
  wheelchair_accessible BOOLEAN NOT NULL DEFAULT false,
  upi_payment BOOLEAN NOT NULL DEFAULT true,
  cash_payment BOOLEAN NOT NULL DEFAULT true,
  appointment_booking BOOLEAN NOT NULL DEFAULT true,
  walkin_service BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.salon_facilities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.salon_facilities FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salon_facilities TO authenticated;

DROP POLICY IF EXISTS active_salon_facilities ON public.salon_facilities;
CREATE POLICY active_salon_facilities ON public.salon_facilities
  AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));

DROP POLICY IF EXISTS read_salon_facilities ON public.salon_facilities;
CREATE POLICY read_salon_facilities ON public.salon_facilities
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR EXISTS (SELECT 1 FROM public.shops s WHERE s.id = salon_facilities.shop_id AND s.status = 'approved')
  );

DROP POLICY IF EXISTS manage_salon_facilities ON public.salon_facilities;
CREATE POLICY manage_salon_facilities ON public.salon_facilities
  FOR ALL TO authenticated
  USING (public.is_shop_owner(shop_id) OR public.is_admin())
  WITH CHECK (public.is_shop_owner(shop_id) OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.salon_resources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('chair', 'private_room', 'bridal_room', 'wash_station', 'facial_room', 'nail_station')),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.salon_resources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.salon_resources FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.salon_resources TO authenticated;

DROP POLICY IF EXISTS active_salon_resources ON public.salon_resources;
CREATE POLICY active_salon_resources ON public.salon_resources
  AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));

DROP POLICY IF EXISTS read_salon_resources ON public.salon_resources;
CREATE POLICY read_salon_resources ON public.salon_resources
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR EXISTS (SELECT 1 FROM public.shops s WHERE s.id = salon_resources.shop_id AND s.status = 'approved')
  );

DROP POLICY IF EXISTS manage_salon_resources ON public.salon_resources;
CREATE POLICY manage_salon_resources ON public.salon_resources
  FOR ALL TO authenticated
  USING (public.is_shop_owner(shop_id) OR public.is_admin())
  WITH CHECK (public.is_shop_owner(shop_id) OR public.is_admin());

-- ============================================================================
-- 5. Appointments, Multi-Service Bookings & Reservations
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  queue_id UUID REFERENCES public.queue_entries(id) ON DELETE SET NULL,
  selected_stylist_id UUID REFERENCES public.barbers(id) ON DELETE SET NULL,
  preferred_stylist_gender TEXT CHECK (preferred_stylist_gender IS NULL OR preferred_stylist_gender IN ('any', 'male', 'female')),
  appointment_date DATE NOT NULL,
  appointment_start TIMESTAMPTZ NOT NULL,
  appointment_end TIMESTAMPTZ NOT NULL,
  total_duration_minutes INTEGER NOT NULL CHECK (total_duration_minutes > 0),
  total_service_amount_paise INTEGER NOT NULL CHECK (total_service_amount_paise >= 0),
  convenience_fee_paise INTEGER NOT NULL DEFAULT 0 CHECK (convenience_fee_paise >= 0),
  appointment_status TEXT NOT NULL DEFAULT 'confirmed'
    CHECK (appointment_status IN ('pending_payment', 'confirmed', 'checked_in', 'in_service', 'completed', 'cancelled', 'no_show', 'rescheduled')),
  payment_status TEXT NOT NULL DEFAULT 'not_required'
    CHECK (payment_status IN ('not_required', 'pending', 'paid', 'refunded', 'failed')),
  qr_code_token UUID NOT NULL DEFAULT gen_random_uuid(),
  customer_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CHECK (appointment_end > appointment_start)
);

CREATE INDEX IF NOT EXISTS idx_appointments_shop_date
  ON public.appointments(shop_id, appointment_date, appointment_start);
CREATE INDEX IF NOT EXISTS idx_appointments_stylist_window
  ON public.appointments(selected_stylist_id, appointment_start, appointment_end)
  WHERE appointment_status IN ('pending_payment', 'confirmed', 'checked_in', 'in_service');
CREATE INDEX IF NOT EXISTS idx_appointments_customer
  ON public.appointments(customer_id, appointment_start DESC);

CREATE OR REPLACE FUNCTION public.fn_prevent_overlapping_appointment()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_conflict_id UUID;
BEGIN
  IF NEW.appointment_status NOT IN ('pending_payment', 'confirmed', 'checked_in', 'in_service') THEN
    RETURN NEW;
  END IF;

  IF NEW.selected_stylist_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext(NEW.selected_stylist_id::text));
    SELECT id INTO v_conflict_id
    FROM public.appointments
    WHERE id <> NEW.id
      AND selected_stylist_id = NEW.selected_stylist_id
      AND appointment_status IN ('pending_payment', 'confirmed', 'checked_in', 'in_service')
      AND appointment_start < NEW.appointment_end
      AND appointment_end > NEW.appointment_start
    LIMIT 1;
    IF v_conflict_id IS NOT NULL THEN
      RAISE EXCEPTION 'Selected stylist already has an overlapping appointment for this time slot';
    END IF;
  END IF;

  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_overlapping_appointment ON public.appointments;
CREATE TRIGGER trg_prevent_overlapping_appointment
  BEFORE INSERT OR UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_overlapping_appointment();

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.appointments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.appointments TO authenticated;

DROP POLICY IF EXISTS active_appointments ON public.appointments;
CREATE POLICY active_appointments ON public.appointments
  AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));

DROP POLICY IF EXISTS read_appointments ON public.appointments;
CREATE POLICY read_appointments ON public.appointments
  FOR SELECT TO authenticated
  USING (
    customer_id = (SELECT auth.uid())
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR public.is_admin()
  );

CREATE TABLE IF NOT EXISTS public.appointment_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  service_name_snapshot TEXT NOT NULL,
  service_audience_snapshot TEXT NOT NULL DEFAULT 'all' CHECK (service_audience_snapshot IN ('men', 'women', 'all')),
  price_snapshot_paise INTEGER NOT NULL CHECK (price_snapshot_paise >= 0),
  duration_snapshot_minutes INTEGER NOT NULL CHECK (duration_snapshot_minutes > 0),
  assigned_stylist_id UUID REFERENCES public.barbers(id) ON DELETE SET NULL,
  sequence_number INTEGER NOT NULL DEFAULT 1,
  service_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (service_status IN ('pending', 'ready', 'in_progress', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_appointment_services_appt
  ON public.appointment_services(appointment_id, sequence_number);

ALTER TABLE public.appointment_services ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.appointment_services FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.appointment_services TO authenticated;

DROP POLICY IF EXISTS active_appointment_services ON public.appointment_services;
CREATE POLICY active_appointment_services ON public.appointment_services
  AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));

DROP POLICY IF EXISTS read_appointment_services ON public.appointment_services;
CREATE POLICY read_appointment_services ON public.appointment_services
  FOR SELECT TO authenticated
  USING (
    public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.id = appointment_services.appointment_id
        AND a.customer_id = (SELECT auth.uid())
    )
  );

CREATE TABLE IF NOT EXISTS public.appointment_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  stylist_id UUID REFERENCES public.barbers(id) ON DELETE SET NULL,
  slot_start TIMESTAMPTZ NOT NULL,
  slot_end TIMESTAMPTZ NOT NULL,
  payment_order_id UUID REFERENCES public.payment_orders(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'confirmed', 'released', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()) + interval '10 minutes',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CHECK (slot_end > slot_start)
);

ALTER TABLE public.appointment_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.appointment_reservations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.appointment_reservations TO authenticated;

DROP POLICY IF EXISTS active_appointment_reservations ON public.appointment_reservations;
CREATE POLICY active_appointment_reservations ON public.appointment_reservations
  AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));

DROP POLICY IF EXISTS read_own_appointment_reservations ON public.appointment_reservations;
CREATE POLICY read_own_appointment_reservations ON public.appointment_reservations
  FOR SELECT TO authenticated
  USING (customer_id = (SELECT auth.uid()) OR public.is_shop_owner(shop_id) OR public.is_admin());

ALTER TABLE public.queue_entries
  ADD COLUMN IF NOT EXISTS total_price_paise INTEGER,
  ADD COLUMN IF NOT EXISTS total_duration_minutes INTEGER,
  ADD COLUMN IF NOT EXISTS booking_type TEXT NOT NULL DEFAULT 'live_queue'
    CHECK (booking_type IN ('live_queue', 'appointment')),
  ADD COLUMN IF NOT EXISTS preferred_stylist_gender TEXT
    CHECK (preferred_stylist_gender IS NULL OR preferred_stylist_gender IN ('any', 'male', 'female')),
  ADD COLUMN IF NOT EXISTS customer_notes TEXT,
  ADD COLUMN IF NOT EXISTS appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL;

ALTER TABLE public.payment_orders
  ADD COLUMN IF NOT EXISTS service_ids UUID[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS preferred_stylist_gender TEXT,
  ADD COLUMN IF NOT EXISTS customer_notes TEXT;

CREATE TABLE IF NOT EXISTS public.queue_entry_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_entry_id UUID NOT NULL REFERENCES public.queue_entries(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  service_name_snapshot TEXT NOT NULL,
  service_audience_snapshot TEXT NOT NULL DEFAULT 'all' CHECK (service_audience_snapshot IN ('men', 'women', 'all')),
  price_snapshot_paise INTEGER NOT NULL CHECK (price_snapshot_paise >= 0),
  duration_snapshot_minutes INTEGER NOT NULL CHECK (duration_snapshot_minutes > 0),
  assigned_stylist_id UUID REFERENCES public.barbers(id) ON DELETE SET NULL,
  sequence_number INTEGER NOT NULL DEFAULT 1,
  service_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (service_status IN ('pending', 'ready', 'in_progress', 'completed', 'cancelled')),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_queue_entry_services_entry
  ON public.queue_entry_services(queue_entry_id, sequence_number);

ALTER TABLE public.queue_entry_services ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.queue_entry_services FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.queue_entry_services TO authenticated;

DROP POLICY IF EXISTS active_queue_entry_services ON public.queue_entry_services;
CREATE POLICY active_queue_entry_services ON public.queue_entry_services
  AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));

DROP POLICY IF EXISTS read_queue_entry_services ON public.queue_entry_services;
CREATE POLICY read_queue_entry_services ON public.queue_entry_services
  FOR SELECT TO authenticated
  USING (
    public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.queue_entries qe
      WHERE qe.id = queue_entry_services.queue_entry_id
        AND qe.customer_id = (SELECT auth.uid())
    )
  );

-- ============================================================================
-- 6. Customer Salon Preferences & Stylist Reviews
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.customer_salon_preferences (
  customer_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  preferred_salon_type TEXT NOT NULL DEFAULT 'all' CHECK (preferred_salon_type IN ('all', 'men', 'women', 'unisex')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.customer_salon_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_salon_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.customer_salon_preferences TO authenticated;

DROP POLICY IF EXISTS active_customer_salon_preferences ON public.customer_salon_preferences;
CREATE POLICY active_customer_salon_preferences ON public.customer_salon_preferences
  AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));

DROP POLICY IF EXISTS own_customer_salon_preferences ON public.customer_salon_preferences;
CREATE POLICY own_customer_salon_preferences ON public.customer_salon_preferences
  FOR ALL TO authenticated
  USING (customer_id = (SELECT auth.uid()))
  WITH CHECK (customer_id = (SELECT auth.uid()));

CREATE TABLE IF NOT EXISTS public.stylist_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_id UUID REFERENCES public.queue_entries(id) ON DELETE CASCADE,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE(queue_id, barber_id, customer_id)
);

ALTER TABLE public.stylist_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stylist_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.stylist_reviews TO authenticated;

DROP POLICY IF EXISTS active_stylist_reviews ON public.stylist_reviews;
CREATE POLICY active_stylist_reviews ON public.stylist_reviews
  AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));

DROP POLICY IF EXISTS read_stylist_reviews ON public.stylist_reviews;
CREATE POLICY read_stylist_reviews ON public.stylist_reviews
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS write_own_stylist_reviews ON public.stylist_reviews;
CREATE POLICY write_own_stylist_reviews ON public.stylist_reviews
  FOR ALL TO authenticated
  USING (customer_id = (SELECT auth.uid()))
  WITH CHECK (customer_id = (SELECT auth.uid()));

-- ============================================================================
-- 7. Server-Controlled Multi-Service Queue, Appointments, Staff Stages & Admin RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.join_multi_service_zero_fee_queue(
  p_shop_id UUID,
  p_service_ids UUID[],
  p_barber_id UUID DEFAULT NULL,
  p_preferred_gender TEXT DEFAULT NULL,
  p_customer_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_fee INTEGER;
  v_shop RECORD;
  v_local_date DATE;
  v_active_count INTEGER;
  v_primary_service UUID;
  v_svc_id UUID;
  v_svc RECORD;
  v_seq INTEGER := 0;
  v_total_original_paise INTEGER := 0;
  v_total_discount_paise INTEGER := 0;
  v_total_final_paise INTEGER := 0;
  v_total_duration INTEGER := 0;
  v_ticket_id UUID;
  v_queue_number INTEGER;
BEGIN
  IF v_actor IS NULL OR NOT public.account_active() THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  IF p_service_ids IS NULL OR array_length(p_service_ids, 1) IS NULL OR array_length(p_service_ids, 1) = 0 THEN
    RAISE EXCEPTION 'Select at least one service';
  END IF;

  SELECT CASE WHEN COALESCE(fees_enabled, false) AND online_fee_enabled THEN online_paise ELSE 0 END
    INTO STRICT v_fee
    FROM public.platform_settings WHERE id = 1;

  IF v_fee <> 0 THEN
    RAISE EXCEPTION 'Verified checkout required';
  END IF;

  SELECT
    id, status, is_queue_paused, COALESCE(emergency_closed, false) AS emergency_closed,
    COALESCE(weekly_holidays, '{}') AS weekly_holidays,
    COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata') AS tz,
    opening_time, closing_time, queue_capacity,
    COALESCE(supports_live_queue, true) AS supports_live_queue
  INTO v_shop
  FROM public.shops WHERE id = p_shop_id FOR SHARE;

  IF NOT FOUND OR v_shop.status <> 'approved' THEN
    RAISE EXCEPTION 'Shop unavailable';
  END IF;
  IF NOT v_shop.supports_live_queue THEN
    RAISE EXCEPTION 'Live queue is disabled for this salon; please book an appointment';
  END IF;
  IF v_shop.is_queue_paused OR v_shop.emergency_closed THEN
    RAISE EXCEPTION 'Shop paused';
  END IF;

  v_local_date := (timezone(v_shop.tz, now()))::DATE;
  IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_shop.weekly_holidays)
     OR EXISTS (SELECT 1 FROM public.shop_holidays WHERE shop_id = p_shop_id AND holiday_date = v_local_date) THEN
    RAISE EXCEPTION 'Shop closed for holiday';
  END IF;
  IF NOT public.is_shop_currently_open(v_shop.opening_time, v_shop.closing_time, v_shop.tz) THEN
    RAISE EXCEPTION 'Shop closed';
  END IF;

  IF v_shop.queue_capacity IS NOT NULL THEN
    SELECT count(*) INTO v_active_count
    FROM public.queue_entries
    WHERE shop_id = p_shop_id AND status::text IN ('waiting', 'called', 'in_service');
    IF v_active_count >= v_shop.queue_capacity THEN
      RAISE EXCEPTION 'Queue full';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.queue_entries
    WHERE customer_id = v_actor AND status::text IN ('waiting', 'called', 'in_service', 'skipped')
  ) THEN
    RAISE EXCEPTION 'Already queued';
  END IF;

  IF p_barber_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.barbers WHERE id = p_barber_id AND shop_id = p_shop_id AND is_active
  ) THEN
    RAISE EXCEPTION 'Unavailable stylist';
  END IF;

  v_primary_service := p_service_ids[1];
  FOR v_svc_id IN SELECT unnest(p_service_ids) LOOP
    SELECT id, price, COALESCE(discount_paise, 0) AS discount_paise, avg_minutes, COALESCE(supports_live_queue, true) AS supports_live_queue
    INTO v_svc
    FROM public.services
    WHERE id = v_svc_id AND shop_id = p_shop_id AND is_active = true;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Service unavailable';
    END IF;
    IF NOT v_svc.supports_live_queue THEN
      RAISE EXCEPTION 'One or more selected services require advance appointment booking';
    END IF;

    v_total_original_paise := v_total_original_paise + GREATEST(0, round(v_svc.price * 100)::integer);
    v_total_discount_paise := v_total_discount_paise + LEAST(GREATEST(0, round(v_svc.price * 100)::integer), v_svc.discount_paise);
    v_total_duration := v_total_duration + GREATEST(1, v_svc.avg_minutes);
  END LOOP;

  v_total_final_paise := GREATEST(0, v_total_original_paise - v_total_discount_paise);

  INSERT INTO public.queue_entries (
    shop_id, customer_id, service_id, barber_id, is_walkin, status,
    original_price_paise, discount_paise,
    total_price_paise, total_duration_minutes, booking_type,
    preferred_stylist_gender, customer_notes, fee_paise
  ) VALUES (
    p_shop_id, v_actor, v_primary_service, p_barber_id, false, 'waiting',
    v_total_original_paise, v_total_discount_paise,
    v_total_final_paise, v_total_duration, 'live_queue',
    p_preferred_gender, NULLIF(trim(COALESCE(p_customer_notes, '')), ''), 0
  ) RETURNING id, queue_number INTO v_ticket_id, v_queue_number;

  FOREACH v_svc_id IN ARRAY p_service_ids LOOP
    v_seq := v_seq + 1;
    SELECT id, name, service_audience, price, COALESCE(discount_paise, 0) AS discount_paise, avg_minutes
    INTO v_svc FROM public.services WHERE id = v_svc_id;

    INSERT INTO public.queue_entry_services (
      queue_entry_id, shop_id, service_id, service_name_snapshot,
      service_audience_snapshot, price_snapshot_paise, duration_snapshot_minutes,
      assigned_stylist_id, sequence_number, service_status
    ) VALUES (
      v_ticket_id, p_shop_id, v_svc.id, v_svc.name,
      COALESCE(v_svc.service_audience, 'all'),
      GREATEST(0, GREATEST(0, round(v_svc.price * 100)::integer) - v_svc.discount_paise),
      GREATEST(1, v_svc.avg_minutes),
      p_barber_id, v_seq, CASE WHEN v_seq = 1 THEN 'ready' ELSE 'pending' END
    );
  END LOOP;

  RETURN jsonb_build_object(
    'ticket', v_ticket_id,
    'queue_number', v_queue_number,
    'total_price_paise', v_total_final_paise,
    'total_duration_minutes', v_total_duration,
    'service_count', v_seq,
    'convenience_fee_paise', 0,
    'test_mode', true
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.book_salon_appointment(
  p_shop_id UUID,
  p_service_ids UUID[],
  p_appointment_start TIMESTAMPTZ,
  p_stylist_id UUID DEFAULT NULL,
  p_preferred_gender TEXT DEFAULT NULL,
  p_customer_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_fee INTEGER;
  v_shop RECORD;
  v_svc_id UUID;
  v_svc RECORD;
  v_total_paise INTEGER := 0;
  v_total_duration INTEGER := 0;
  v_appt_end TIMESTAMPTZ;
  v_local_start TIMESTAMPTZ;
  v_local_date DATE;
  v_local_start_time TIME;
  v_local_end_time TIME;
  v_appt_id UUID;
  v_seq INTEGER := 0;
  v_daily_count INTEGER;
  v_needs_private_room BOOLEAN := false;
BEGIN
  IF v_actor IS NULL OR NOT public.account_active() THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;
  IF p_appointment_start IS NULL OR p_appointment_start <= now() THEN
    RAISE EXCEPTION 'Cannot book appointments in the past';
  END IF;
  IF p_service_ids IS NULL OR array_length(p_service_ids, 1) IS NULL OR array_length(p_service_ids, 1) = 0 THEN
    RAISE EXCEPTION 'Select at least one service';
  END IF;

  SELECT
    id, status, COALESCE(supports_appointments, true) AS supports_appointments,
    COALESCE(emergency_closed, false) AS emergency_closed,
    COALESCE(weekly_holidays, '{}') AS weekly_holidays,
    COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata') AS tz,
    opening_time, closing_time,
    COALESCE(advance_booking_days, 14) AS advance_booking_days,
    max_daily_appointments,
    COALESCE(private_room_available, false) AS private_room_available
  INTO v_shop
  FROM public.shops WHERE id = p_shop_id FOR SHARE;

  IF NOT FOUND OR v_shop.status <> 'approved' THEN
    RAISE EXCEPTION 'Salon unavailable';
  END IF;
  IF NOT v_shop.supports_appointments THEN
    RAISE EXCEPTION 'Appointments are not enabled for this salon';
  END IF;
  IF v_shop.emergency_closed THEN
    RAISE EXCEPTION 'Salon temporarily closed';
  END IF;

  v_local_start := timezone(v_shop.tz, p_appointment_start);
  v_local_date := v_local_start::DATE;

  IF v_local_date > ((timezone(v_shop.tz, now()))::DATE + v_shop.advance_booking_days) THEN
    RAISE EXCEPTION 'Selected date exceeds salon advance booking limit';
  END IF;
  IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_shop.weekly_holidays)
     OR EXISTS (SELECT 1 FROM public.shop_holidays WHERE shop_id = p_shop_id AND holiday_date = v_local_date) THEN
    RAISE EXCEPTION 'Salon is closed on selected holiday';
  END IF;

  IF v_shop.max_daily_appointments IS NOT NULL THEN
    SELECT count(*) INTO v_daily_count
    FROM public.appointments
    WHERE shop_id = p_shop_id
      AND appointment_date = v_local_date
      AND appointment_status IN ('pending_payment', 'confirmed', 'checked_in', 'in_service');
    IF v_daily_count >= v_shop.max_daily_appointments THEN
      RAISE EXCEPTION 'Maximum appointments reached for selected date';
    END IF;
  END IF;

  IF p_stylist_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.barbers WHERE id = p_stylist_id AND shop_id = p_shop_id AND is_active
  ) THEN
    RAISE EXCEPTION 'Selected stylist unavailable';
  END IF;

  FOR v_svc_id IN SELECT unnest(p_service_ids) LOOP
    SELECT id, price, COALESCE(discount_paise, 0) AS discount_paise, avg_minutes,
           COALESCE(supports_appointments, true) AS supports_appointments, required_resource
    INTO v_svc
    FROM public.services
    WHERE id = v_svc_id AND shop_id = p_shop_id AND is_active = true;
    IF NOT FOUND OR NOT v_svc.supports_appointments THEN
      RAISE EXCEPTION 'Selected service unavailable for appointment booking';
    END IF;
    IF v_svc.required_resource IN ('private_room', 'bridal_room') THEN
      v_needs_private_room := true;
    END IF;
    v_total_paise := v_total_paise + GREATEST(0, round(v_svc.price * 100)::integer - v_svc.discount_paise);
    v_total_duration := v_total_duration + GREATEST(1, v_svc.avg_minutes);
  END LOOP;

  IF v_needs_private_room AND NOT v_shop.private_room_available THEN
    RAISE EXCEPTION 'Private or bridal room required for this service is unavailable';
  END IF;

  v_appt_end := p_appointment_start + make_interval(mins => v_total_duration);
  v_local_start_time := v_local_start::TIME;
  v_local_end_time := (timezone(v_shop.tz, v_appt_end))::TIME;

  IF v_shop.opening_time IS NOT NULL AND v_shop.closing_time IS NOT NULL AND v_shop.closing_time > v_shop.opening_time THEN
    IF v_local_start_time < v_shop.opening_time OR v_local_end_time > v_shop.closing_time THEN
      RAISE EXCEPTION 'Appointment exceeds salon operating hours';
    END IF;
  END IF;

  SELECT CASE WHEN COALESCE(fees_enabled, false) AND online_fee_enabled THEN online_paise ELSE 0 END
    INTO STRICT v_fee
    FROM public.platform_settings WHERE id = 1;

  INSERT INTO public.appointments (
    customer_id, shop_id, selected_stylist_id, preferred_stylist_gender,
    appointment_date, appointment_start, appointment_end,
    total_duration_minutes, total_service_amount_paise, convenience_fee_paise,
    appointment_status, payment_status, customer_notes
  ) VALUES (
    v_actor, p_shop_id, p_stylist_id, p_preferred_gender,
    v_local_date, p_appointment_start, v_appt_end,
    v_total_duration, v_total_paise, v_fee,
    CASE WHEN v_fee = 0 THEN 'confirmed' ELSE 'pending_payment' END,
    CASE WHEN v_fee = 0 THEN 'not_required' ELSE 'pending' END,
    NULLIF(trim(COALESCE(p_customer_notes, '')), '')
  ) RETURNING id INTO v_appt_id;

  FOREACH v_svc_id IN ARRAY p_service_ids LOOP
    v_seq := v_seq + 1;
    SELECT id, name, service_audience, price, COALESCE(discount_paise, 0) AS discount_paise, avg_minutes
    INTO v_svc FROM public.services WHERE id = v_svc_id;

    INSERT INTO public.appointment_services (
      appointment_id, shop_id, service_id, service_name_snapshot,
      service_audience_snapshot, price_snapshot_paise, duration_snapshot_minutes,
      assigned_stylist_id, sequence_number, service_status
    ) VALUES (
      v_appt_id, p_shop_id, v_svc.id, v_svc.name,
      COALESCE(v_svc.service_audience, 'all'),
      GREATEST(0, round(v_svc.price * 100)::integer - v_svc.discount_paise),
      GREATEST(1, v_svc.avg_minutes),
      p_stylist_id, v_seq, 'pending'
    );
  END LOOP;

  RETURN jsonb_build_object(
    'appointment_id', v_appt_id,
    'appointment_status', CASE WHEN v_fee = 0 THEN 'confirmed' ELSE 'pending_payment' END,
    'total_service_amount_paise', v_total_paise,
    'convenience_fee_paise', v_fee,
    'total_duration_minutes', v_total_duration,
    'requires_payment', (v_fee > 0)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_salon_appointment(
  p_appointment_id UUID,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_appt public.appointments%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR NOT public.account_active() THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  SELECT * INTO STRICT v_appt FROM public.appointments WHERE id = p_appointment_id FOR UPDATE;
  IF NOT (v_appt.customer_id = v_actor OR public.is_shop_owner(v_appt.shop_id) OR public.is_shop_staff(v_appt.shop_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_appt.appointment_status IN ('completed', 'cancelled') THEN
    RETURN jsonb_build_object('appointment_id', v_appt.id, 'appointment_status', v_appt.appointment_status);
  END IF;

  UPDATE public.appointments
  SET appointment_status = 'cancelled',
      payment_status = CASE WHEN payment_status = 'paid' THEN 'refunded' ELSE payment_status END,
      customer_notes = COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), customer_notes),
      updated_at = timezone('utc'::text, now())
  WHERE id = v_appt.id;

  UPDATE public.appointment_services
  SET service_status = 'cancelled'
  WHERE appointment_id = v_appt.id AND service_status <> 'completed';

  RETURN jsonb_build_object('success', true, 'appointment_id', v_appt.id, 'appointment_status', 'cancelled');
END;
$$;

CREATE OR REPLACE FUNCTION public.update_booking_service_stage(
  p_entry_service_id UUID,
  p_status TEXT,
  p_next_stylist_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_line public.queue_entry_services%ROWTYPE;
  v_pending_count INTEGER;
BEGIN
  IF p_status NOT IN ('pending', 'ready', 'in_progress', 'completed', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid stage status';
  END IF;

  SELECT * INTO STRICT v_line FROM public.queue_entry_services WHERE id = p_entry_service_id FOR UPDATE;
  IF NOT (public.is_shop_owner(v_line.shop_id) OR public.is_shop_staff(v_line.shop_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_next_stylist_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.barbers WHERE id = p_next_stylist_id AND shop_id = v_line.shop_id AND is_active
  ) THEN
    RAISE EXCEPTION 'Target stylist must belong to the same salon';
  END IF;

  UPDATE public.queue_entry_services
  SET service_status = p_status,
      assigned_stylist_id = COALESCE(p_next_stylist_id, assigned_stylist_id),
      started_at = CASE WHEN p_status = 'in_progress' AND started_at IS NULL THEN timezone('utc'::text, now()) ELSE started_at END,
      completed_at = CASE WHEN p_status = 'completed' THEN timezone('utc'::text, now()) ELSE completed_at END
  WHERE id = p_entry_service_id;

  IF p_status = 'completed' THEN
    UPDATE public.queue_entry_services
    SET service_status = 'ready',
        assigned_stylist_id = COALESCE(p_next_stylist_id, assigned_stylist_id)
    WHERE id = (
      SELECT id FROM public.queue_entry_services
      WHERE queue_entry_id = v_line.queue_entry_id AND service_status = 'pending'
      ORDER BY sequence_number ASC LIMIT 1
    );
  END IF;

  SELECT count(*) INTO v_pending_count
  FROM public.queue_entry_services
  WHERE queue_entry_id = v_line.queue_entry_id AND service_status IN ('pending', 'ready', 'in_progress');

  RETURN jsonb_build_object(
    'success', true,
    'entry_service_id', p_entry_service_id,
    'remaining_stages', v_pending_count,
    'ready_to_complete_booking', (v_pending_count = 0)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_set_salon_profile_and_facilities(
  p_shop_id UUID,
  p_payload JSONB
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_shop public.shops%ROWTYPE;
  v_requested_type TEXT := NULLIF(trim(COALESCE(p_payload->>'salon_type', '')), '');
  v_approved_type TEXT;
  v_pending_type TEXT;
  v_confirmed BOOLEAN;
BEGIN
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Shop owner or admin access required';
  END IF;

  SELECT * INTO STRICT v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF v_requested_type IS NOT NULL AND v_requested_type NOT IN ('men', 'women', 'unisex') THEN
    RAISE EXCEPTION 'Invalid salon type';
  END IF;

  IF v_requested_type IS NULL THEN
    v_approved_type := v_shop.salon_type;
    v_pending_type := v_shop.pending_salon_type;
    v_confirmed := v_shop.salon_type_confirmed;
  ELSIF v_shop.salon_type IS NULL OR v_shop.salon_type_confirmed = false OR public.is_admin() OR v_shop.status = 'pending' THEN
    v_approved_type := v_requested_type;
    v_pending_type := NULL;
    v_confirmed := true;
  ELSIF v_requested_type <> v_shop.salon_type THEN
    v_approved_type := v_shop.salon_type;
    v_pending_type := v_requested_type;
    v_confirmed := true;
  ELSE
    v_approved_type := v_shop.salon_type;
    v_pending_type := NULL;
    v_confirmed := true;
  END IF;

  UPDATE public.shops
  SET salon_type = v_approved_type,
      pending_salon_type = v_pending_type,
      salon_type_confirmed = v_confirmed,
      salon_type_updated_at = timezone('utc'::text, now()),
      salon_description = COALESCE(p_payload->>'salon_description', salon_description),
      supports_live_queue = COALESCE((p_payload->>'supports_live_queue')::boolean, supports_live_queue),
      supports_appointments = COALESCE((p_payload->>'supports_appointments')::boolean, supports_appointments),
      supports_walkins = COALESCE((p_payload->>'supports_walkins')::boolean, supports_walkins),
      number_of_chairs = GREATEST(1, COALESCE((p_payload->>'number_of_chairs')::integer, number_of_chairs)),
      number_of_stylists = GREATEST(0, COALESCE((p_payload->>'number_of_stylists')::integer, number_of_stylists)),
      private_room_available = COALESCE((p_payload->>'private_room_available')::boolean, private_room_available),
      accepts_cash = COALESCE((p_payload->>'accepts_cash')::boolean, accepts_cash),
      accepts_upi = COALESCE((p_payload->>'accepts_upi')::boolean, accepts_upi),
      updated_at = timezone('utc'::text, now())
  WHERE id = p_shop_id;

  INSERT INTO public.salon_facilities (
    shop_id, air_conditioning, parking, wifi, drinking_water, waiting_area,
    private_service_room, bridal_makeup_room, hair_wash_station,
    female_stylist_available, male_stylist_available, childrens_services,
    wheelchair_accessible, upi_payment, cash_payment, appointment_booking, walkin_service, updated_at
  ) VALUES (
    p_shop_id,
    COALESCE((p_payload->'facilities'->>'air_conditioning')::boolean, false),
    COALESCE((p_payload->'facilities'->>'parking')::boolean, false),
    COALESCE((p_payload->'facilities'->>'wifi')::boolean, false),
    COALESCE((p_payload->'facilities'->>'drinking_water')::boolean, false),
    COALESCE((p_payload->'facilities'->>'waiting_area')::boolean, true),
    COALESCE((p_payload->'facilities'->>'private_service_room')::boolean, false),
    COALESCE((p_payload->'facilities'->>'bridal_makeup_room')::boolean, false),
    COALESCE((p_payload->'facilities'->>'hair_wash_station')::boolean, false),
    COALESCE((p_payload->'facilities'->>'female_stylist_available')::boolean, false),
    COALESCE((p_payload->'facilities'->>'male_stylist_available')::boolean, false),
    COALESCE((p_payload->'facilities'->>'childrens_services')::boolean, false),
    COALESCE((p_payload->'facilities'->>'wheelchair_accessible')::boolean, false),
    COALESCE((p_payload->>'accepts_upi')::boolean, true),
    COALESCE((p_payload->>'accepts_cash')::boolean, true),
    COALESCE((p_payload->>'supports_appointments')::boolean, true),
    COALESCE((p_payload->>'supports_walkins')::boolean, true),
    timezone('utc'::text, now())
  )
  ON CONFLICT (shop_id) DO UPDATE SET
    air_conditioning = EXCLUDED.air_conditioning,
    parking = EXCLUDED.parking,
    wifi = EXCLUDED.wifi,
    drinking_water = EXCLUDED.drinking_water,
    waiting_area = EXCLUDED.waiting_area,
    private_service_room = EXCLUDED.private_service_room,
    bridal_makeup_room = EXCLUDED.bridal_makeup_room,
    hair_wash_station = EXCLUDED.hair_wash_station,
    female_stylist_available = EXCLUDED.female_stylist_available,
    male_stylist_available = EXCLUDED.male_stylist_available,
    childrens_services = EXCLUDED.childrens_services,
    wheelchair_accessible = EXCLUDED.wheelchair_accessible,
    upi_payment = EXCLUDED.upi_payment,
    cash_payment = EXCLUDED.cash_payment,
    appointment_booking = EXCLUDED.appointment_booking,
    walkin_service = EXCLUDED.walkin_service,
    updated_at = EXCLUDED.updated_at;

  RETURN jsonb_build_object(
    'success', true,
    'salon_type', v_approved_type,
    'pending_salon_type', v_pending_type,
    'salon_type_confirmed', v_confirmed
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_approve_salon_type(
  p_shop_id UUID,
  p_approved BOOLEAN,
  p_salon_type TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_shop public.shops%ROWTYPE;
  v_final_type TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;
  SELECT * INTO STRICT v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  v_final_type := COALESCE(NULLIF(trim(COALESCE(p_salon_type, '')), ''), v_shop.pending_salon_type, v_shop.salon_type);
  IF v_final_type IS NOT NULL AND v_final_type NOT IN ('men', 'women', 'unisex') THEN
    RAISE EXCEPTION 'Invalid salon type';
  END IF;

  IF p_approved THEN
    UPDATE public.shops
    SET salon_type = v_final_type,
        pending_salon_type = NULL,
        salon_type_confirmed = (v_final_type IS NOT NULL),
        salon_type_updated_at = timezone('utc'::text, now())
    WHERE id = p_shop_id;
  ELSE
    UPDATE public.shops
    SET pending_salon_type = NULL,
        salon_type_updated_at = timezone('utc'::text, now())
    WHERE id = p_shop_id;
  END IF;

  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
  VALUES (
    auth.uid(),
    CASE WHEN p_approved THEN 'SALON_TYPE_APPROVED' ELSE 'SALON_TYPE_REJECTED' END,
    'shops',
    p_shop_id::text,
    jsonb_build_object('final_salon_type', v_final_type, 'previous_pending', v_shop.pending_salon_type, 'note', p_note)
  );

  RETURN jsonb_build_object('success', true, 'salon_type', CASE WHEN p_approved THEN v_final_type ELSE v_shop.salon_type END);
END;
$$;

CREATE OR REPLACE FUNCTION public.add_walkin_multi_service_customer(
  p_shop_id UUID,
  p_service_ids UUID[],
  p_guest_name TEXT DEFAULT NULL,
  p_customer_id UUID DEFAULT NULL,
  p_barber_id UUID DEFAULT NULL,
  p_preferred_gender TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_caller UUID := (SELECT auth.uid());
  v_cust RECORD;
  v_final_name TEXT;
  v_final_phone TEXT := NULL;
  v_new_id UUID;
  v_queue_number INTEGER;
  v_primary_service UUID;
  v_svc_id UUID;
  v_svc RECORD;
  v_seq INTEGER := 0;
  v_total_original_paise INTEGER := 0;
  v_total_discount_paise INTEGER := 0;
  v_total_final_paise INTEGER := 0;
  v_total_duration INTEGER := 0;
  v_walkin_fee_paise INTEGER := 0;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF p_shop_id IS NULL OR NOT (public.is_admin() OR public.is_shop_owner(p_shop_id) OR public.is_shop_staff(p_shop_id)) THEN
    RAISE EXCEPTION 'Unauthorized: Only authorized shop owners or staff can add walk-in customers.';
  END IF;
  IF p_service_ids IS NULL OR array_length(p_service_ids, 1) IS NULL OR array_length(p_service_ids, 1) = 0 THEN
    RAISE EXCEPTION 'Select at least one service.';
  END IF;

  IF p_customer_id IS NOT NULL THEN
    SELECT id, full_name, phone, hide_name_from_shop, hide_phone_from_shop
    INTO v_cust FROM public.profiles WHERE id = p_customer_id AND role = 'customer'::user_role;
    IF NOT FOUND THEN RAISE EXCEPTION 'Customer account not found for the selected Customer ID.'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.queue_entries
      WHERE customer_id = p_customer_id AND status::text IN ('waiting', 'called', 'in_service', 'skipped')
    ) THEN
      RAISE EXCEPTION 'This customer already holds an active queue ticket.';
    END IF;
    v_final_name := CASE WHEN v_cust.hide_name_from_shop THEN 'Private Customer' ELSE COALESCE(NULLIF(TRIM(p_guest_name), ''), v_cust.full_name) END;
    v_final_phone := CASE WHEN v_cust.hide_phone_from_shop THEN NULL ELSE v_cust.phone END;
  ELSE
    v_final_name := TRIM(COALESCE(p_guest_name, ''));
    IF v_final_name = '' THEN RAISE EXCEPTION 'Please enter a customer name or select a Customer ID.'; END IF;
    IF v_final_name !~* '\(walk-in\)$' THEN v_final_name := v_final_name || ' (Walk-in)'; END IF;
  END IF;

  SELECT CASE WHEN COALESCE(fees_enabled, false) AND walkin_fee_enabled THEN walkin_paise ELSE 0 END
  INTO STRICT v_walkin_fee_paise FROM public.platform_settings WHERE id = 1;

  v_primary_service := p_service_ids[1];
  FOR v_svc_id IN SELECT unnest(p_service_ids) LOOP
    SELECT id, price, COALESCE(discount_paise, 0) AS discount_paise, avg_minutes
    INTO v_svc FROM public.services WHERE id = v_svc_id AND shop_id = p_shop_id AND is_active = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Selected service unavailable.'; END IF;
    v_total_original_paise := v_total_original_paise + GREATEST(0, round(v_svc.price * 100)::integer);
    v_total_discount_paise := v_total_discount_paise + LEAST(GREATEST(0, round(v_svc.price * 100)::integer), v_svc.discount_paise);
    v_total_duration := v_total_duration + GREATEST(1, v_svc.avg_minutes);
  END LOOP;
  v_total_final_paise := GREATEST(0, v_total_original_paise - v_total_discount_paise);

  INSERT INTO public.queue_entries (
    shop_id, customer_id, service_id, barber_id, guest_name, guest_phone,
    is_walkin, is_billable, checked_in_at, status,
    original_price_paise, discount_paise,
    total_price_paise, total_duration_minutes, booking_type,
    preferred_stylist_gender, fee_paise
  ) VALUES (
    p_shop_id, p_customer_id, v_primary_service, p_barber_id, v_final_name, v_final_phone,
    true, false, timezone('utc'::text, now()), 'waiting',
    v_total_original_paise, v_total_discount_paise,
    v_total_final_paise, v_total_duration, 'live_queue',
    p_preferred_gender, v_walkin_fee_paise
  ) RETURNING id, queue_number INTO v_new_id, v_queue_number;

  FOREACH v_svc_id IN ARRAY p_service_ids LOOP
    v_seq := v_seq + 1;
    SELECT id, name, service_audience, price, COALESCE(discount_paise, 0) AS discount_paise, avg_minutes
    INTO v_svc FROM public.services WHERE id = v_svc_id;
    INSERT INTO public.queue_entry_services (
      queue_entry_id, shop_id, service_id, service_name_snapshot,
      service_audience_snapshot, price_snapshot_paise, duration_snapshot_minutes,
      assigned_stylist_id, sequence_number, service_status
    ) VALUES (
      v_new_id, p_shop_id, v_svc.id, v_svc.name,
      COALESCE(v_svc.service_audience, 'all'),
      GREATEST(0, GREATEST(0, round(v_svc.price * 100)::integer) - v_svc.discount_paise),
      GREATEST(1, v_svc.avg_minutes),
      p_barber_id, v_seq, CASE WHEN v_seq = 1 THEN 'ready' ELSE 'pending' END
    );
  END LOOP;

  RETURN jsonb_build_object(
    'id', v_new_id,
    'queue_number', v_queue_number,
    'total_price_paise', v_total_final_paise,
    'convenience_fee_paise', v_walkin_fee_paise,
    'total_duration_minutes', v_total_duration
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.reschedule_salon_appointment(
  p_appointment_id UUID,
  p_new_start TIMESTAMPTZ,
  p_new_stylist_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_appt public.appointments%ROWTYPE;
  v_shop RECORD;
  v_new_end TIMESTAMPTZ;
  v_local_start TIMESTAMPTZ;
  v_local_date DATE;
BEGIN
  IF v_actor IS NULL OR NOT public.account_active() THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF p_new_start IS NULL OR p_new_start <= now() THEN RAISE EXCEPTION 'Cannot reschedule into the past'; END IF;

  SELECT * INTO STRICT v_appt FROM public.appointments WHERE id = p_appointment_id FOR UPDATE;
  IF NOT (v_appt.customer_id = v_actor OR public.is_shop_owner(v_appt.shop_id) OR public.is_shop_staff(v_appt.shop_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_appt.appointment_status IN ('completed', 'cancelled') THEN
    RAISE EXCEPTION 'Cannot reschedule closed appointment';
  END IF;

  SELECT COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata') AS tz, opening_time, closing_time, COALESCE(weekly_holidays, '{}') AS weekly_holidays
  INTO v_shop FROM public.shops WHERE id = v_appt.shop_id;

  v_local_start := timezone(v_shop.tz, p_new_start);
  v_local_date := v_local_start::DATE;
  v_new_end := p_new_start + make_interval(mins => v_appt.total_duration_minutes);

  IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_shop.weekly_holidays)
     OR EXISTS (SELECT 1 FROM public.shop_holidays WHERE shop_id = v_appt.shop_id AND holiday_date = v_local_date) THEN
    RAISE EXCEPTION 'Salon is closed on selected holiday';
  END IF;
  IF v_shop.opening_time IS NOT NULL AND v_shop.closing_time IS NOT NULL AND v_shop.closing_time > v_shop.opening_time THEN
    IF v_local_start::TIME < v_shop.opening_time OR (timezone(v_shop.tz, v_new_end))::TIME > v_shop.closing_time THEN
      RAISE EXCEPTION 'Appointment exceeds salon operating hours';
    END IF;
  END IF;

  UPDATE public.appointments
  SET appointment_date = v_local_date,
      appointment_start = p_new_start,
      appointment_end = v_new_end,
      selected_stylist_id = COALESCE(p_new_stylist_id, selected_stylist_id),
      updated_at = timezone('utc'::text, now())
  WHERE id = p_appointment_id;

  RETURN jsonb_build_object(
    'success', true,
    'appointment_id', p_appointment_id,
    'appointment_start', p_new_start,
    'appointment_end', v_new_end
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_manage_service_category(
  p_action TEXT,
  p_payload JSONB
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_id UUID := NULLIF(trim(COALESCE(p_payload->>'id', '')), '')::uuid;
  v_row public.service_categories%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Administrator required'; END IF;

  IF p_action = 'upsert' THEN
    IF v_id IS NOT NULL THEN
      UPDATE public.service_categories
      SET name = COALESCE(NULLIF(trim(COALESCE(p_payload->>'name', '')), ''), name),
          name_tamil = COALESCE(p_payload->>'name_tamil', name_tamil),
          description = COALESCE(p_payload->>'description', description),
          audience = COALESCE(NULLIF(trim(COALESCE(p_payload->>'audience', '')), ''), audience),
          icon = COALESCE(NULLIF(trim(COALESCE(p_payload->>'icon', '')), ''), icon),
          image_url = COALESCE(p_payload->>'image_url', image_url),
          display_order = COALESCE((p_payload->>'display_order')::integer, display_order),
          is_active = COALESCE((p_payload->>'is_active')::boolean, is_active),
          updated_at = timezone('utc'::text, now())
      WHERE id = v_id
      RETURNING * INTO v_row;
    ELSE
      INSERT INTO public.service_categories (name, name_tamil, description, audience, icon, image_url, display_order, is_active)
      VALUES (
        trim(p_payload->>'name'),
        NULLIF(trim(COALESCE(p_payload->>'name_tamil', '')), ''),
        NULLIF(trim(COALESCE(p_payload->>'description', '')), ''),
        COALESCE(NULLIF(trim(COALESCE(p_payload->>'audience', '')), ''), 'all'),
        COALESCE(NULLIF(trim(COALESCE(p_payload->>'icon', '')), ''), 'sparkles-outline'),
        NULLIF(trim(COALESCE(p_payload->>'image_url', '')), ''),
        COALESCE((p_payload->>'display_order')::integer, 0),
        COALESCE((p_payload->>'is_active')::boolean, true)
      )
      RETURNING * INTO v_row;
    END IF;
    RETURN to_jsonb(v_row);
  ELSIF p_action = 'toggle' AND v_id IS NOT NULL THEN
    UPDATE public.service_categories
    SET is_active = COALESCE((p_payload->>'is_active')::boolean, NOT is_active),
        updated_at = timezone('utc'::text, now())
    WHERE id = v_id
    RETURNING * INTO v_row;
    RETURN to_jsonb(v_row);
  END IF;

  RAISE EXCEPTION 'Unsupported action';
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_assign_staff_services(
  p_shop_id UUID,
  p_barber_id UUID,
  p_service_ids UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_svc_id UUID;
BEGIN
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Shop owner or admin required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.barbers WHERE id = p_barber_id AND shop_id = p_shop_id) THEN
    RAISE EXCEPTION 'Stylist does not belong to this salon';
  END IF;

  DELETE FROM public.staff_services WHERE barber_id = p_barber_id AND shop_id = p_shop_id;
  IF p_service_ids IS NOT NULL THEN
    FOREACH v_svc_id IN ARRAY p_service_ids LOOP
      INSERT INTO public.staff_services (shop_id, barber_id, service_id, is_active)
      VALUES (p_shop_id, p_barber_id, v_svc_id, true)
      ON CONFLICT (barber_id, service_id) DO UPDATE SET is_active = true;
    END LOOP;
  END IF;
  RETURN jsonb_build_object('success', true, 'barber_id', p_barber_id, 'service_count', COALESCE(array_length(p_service_ids, 1), 0));
END;
$$;

REVOKE ALL ON FUNCTION public.add_walkin_multi_service_customer(UUID, UUID[], TEXT, UUID, UUID, TEXT),
  public.reschedule_salon_appointment(UUID, TIMESTAMPTZ, UUID),
  public.admin_manage_service_category(TEXT, JSONB),
  public.owner_assign_staff_services(UUID, UUID, UUID[]) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.add_walkin_multi_service_customer(UUID, UUID[], TEXT, UUID, UUID, TEXT),
  public.reschedule_salon_appointment(UUID, TIMESTAMPTZ, UUID),
  public.admin_manage_service_category(TEXT, JSONB),
  public.owner_assign_staff_services(UUID, UUID, UUID[]) TO authenticated;

REVOKE ALL ON FUNCTION public.join_multi_service_zero_fee_queue(UUID, UUID[], UUID, TEXT, TEXT),
  public.book_salon_appointment(UUID, UUID[], TIMESTAMPTZ, UUID, TEXT, TEXT),
  public.cancel_salon_appointment(UUID, TEXT),
  public.update_booking_service_stage(UUID, TEXT, UUID),
  public.owner_set_salon_profile_and_facilities(UUID, JSONB),
  public.admin_approve_salon_type(UUID, BOOLEAN, TEXT, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.join_multi_service_zero_fee_queue(UUID, UUID[], UUID, TEXT, TEXT),
  public.book_salon_appointment(UUID, UUID[], TIMESTAMPTZ, UUID, TEXT, TEXT),
  public.cancel_salon_appointment(UUID, TEXT),
  public.update_booking_service_stage(UUID, TEXT, UUID),
  public.owner_set_salon_profile_and_facilities(UUID, JSONB),
  public.admin_approve_salon_type(UUID, BOOLEAN, TEXT, TEXT) TO authenticated;

DO $$
DECLARE tbl text;
BEGIN
  FOR tbl IN VALUES ('appointments'), ('queue_entry_services'), ('salon_facilities') LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
