-- CONSOLIDATED PLATFORM SETUP SNAPSHOT (20261022000001 through 20261221000004).
-- Note: Includes optional development seed data cleanly before lifecycle/transaction upgrades. Use numbered supabase/migrations/ for incremental CLI deployments.
-- Trimly Platform - Initial Schema
-- Migration: 20261022000001_initial_schema.sql

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Custom Types
DO $$ BEGIN
    CREATE TYPE user_role AS ENUM ('customer', 'staff', 'owner', 'admin');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE shop_status AS ENUM ('pending', 'approved', 'suspended');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE queue_status AS ENUM ('waiting', 'called', 'skipped', 'in_service', 'completed', 'cancelled', 'no_show');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

ALTER TYPE public.queue_status ADD VALUE IF NOT EXISTS 'called';
ALTER TYPE public.queue_status ADD VALUE IF NOT EXISTS 'skipped';

DO $$ BEGIN
    CREATE TYPE fee_status AS ENUM ('pending', 'paid', 'disputed', 'waived');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE ticket_status AS ENUM ('open', 'in_progress', 'resolved', 'closed');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- 1. Profiles Table (Extends Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role user_role NOT NULL DEFAULT 'customer',
    full_name TEXT NOT NULL,
    phone TEXT,
    avatar_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 2. Shops Table
CREATE TABLE IF NOT EXISTS public.shops (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    phone TEXT,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    status shop_status NOT NULL DEFAULT 'pending',
    opening_time TIME NOT NULL DEFAULT '09:00:00',
    closing_time TIME NOT NULL DEFAULT '21:00:00',
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 3. Shop Staff Table (Maps staff profiles to shops)
CREATE TABLE IF NOT EXISTS public.shop_staff (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'barber',
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_shop_staff UNIQUE (shop_id, user_id)
);

-- 4. Barbers Table (Barber chairs / personnel in shop)
CREATE TABLE IF NOT EXISTS public.barbers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 5. Services Table
CREATE TABLE IF NOT EXISTS public.services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    avg_minutes INTEGER NOT NULL CHECK (avg_minutes > 0),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 6. Queue Entries Table
CREATE TABLE IF NOT EXISTS public.queue_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    barber_id UUID REFERENCES public.barbers(id) ON DELETE SET NULL,
    service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
    guest_name TEXT,
    guest_phone TEXT,
    queue_number INTEGER NOT NULL,
    status queue_status NOT NULL DEFAULT 'waiting',
    qr_code_token UUID NOT NULL DEFAULT gen_random_uuid(),
    checked_in_at TIMESTAMPTZ,
    called_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    is_walkin BOOLEAN NOT NULL DEFAULT false,
    is_billable BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 7. Fee Records Table
CREATE TABLE IF NOT EXISTS public.fee_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
    month TEXT NOT NULL, -- Format: YYYY-MM
    billable_count INTEGER NOT NULL DEFAULT 0 CHECK (billable_count >= 0),
    rate_per_service NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00 CHECK (amount >= 0),
    status fee_status NOT NULL DEFAULT 'pending',
    disputed_until TIMESTAMPTZ NOT NULL,
    dispute_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_shop_fee_month UNIQUE (shop_id, month)
);

-- 8. Payments Table
CREATE TABLE IF NOT EXISTS public.payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    fee_record_id UUID REFERENCES public.fee_records(id) ON DELETE SET NULL,
    shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
    amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'completed',
    payment_method TEXT NOT NULL DEFAULT 'UPI',
    transaction_ref TEXT,
    paid_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 9. Notifications Table
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'queue_update',
    read BOOLEAN NOT NULL DEFAULT false,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 10. Support Tickets Table
CREATE TABLE IF NOT EXISTS public.support_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    shop_id UUID REFERENCES public.shops(id) ON DELETE SET NULL,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status ticket_status NOT NULL DEFAULT 'open',
    priority TEXT NOT NULL DEFAULT 'medium',
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 11. Audit Logs Table
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    payload JSONB DEFAULT '{}'::jsonb,
    ip_address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Create Indexes for performance
CREATE INDEX IF NOT EXISTS idx_shops_status ON public.shops(status);
CREATE INDEX IF NOT EXISTS idx_shops_owner ON public.shops(owner_id);
CREATE INDEX IF NOT EXISTS idx_shop_staff_shop ON public.shop_staff(shop_id);
CREATE INDEX IF NOT EXISTS idx_shop_staff_user ON public.shop_staff(user_id);
CREATE INDEX IF NOT EXISTS idx_barbers_shop ON public.barbers(shop_id);
CREATE INDEX IF NOT EXISTS idx_services_shop ON public.services(shop_id);
CREATE INDEX IF NOT EXISTS idx_queue_entries_shop_status ON public.queue_entries(shop_id, status);
CREATE INDEX IF NOT EXISTS idx_queue_entries_customer ON public.queue_entries(customer_id);
CREATE INDEX IF NOT EXISTS idx_queue_entries_token ON public.queue_entries(qr_code_token);
CREATE INDEX IF NOT EXISTS idx_fee_records_shop ON public.fee_records(shop_id);
CREATE INDEX IF NOT EXISTS idx_payments_shop ON public.payments(shop_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON public.notifications(user_id, read);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON public.support_tickets(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON public.audit_logs(user_id);

-- Enable Realtime for live queue updates and notifications (Idempotent)
DO $$ 
DECLARE
    tbl text;
BEGIN
    FOR tbl IN VALUES ('queue_entries'), ('notifications'), ('shops') LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables 
            WHERE pubname = 'supabase_realtime' 
              AND schemaname = 'public' 
              AND tablename = tbl
        ) THEN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
        END IF;
    END LOOP;
END $$;
-- QuickCut Platform - Row Level Security (RLS) Policies
-- Migration: 20261022000002_rls_policies.sql

-- Enable RLS on all 11 tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barbers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.queue_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper security functions
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS user_role AS $$
    SELECT role FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin'
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_shop_owner(target_shop_id UUID)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.shops
        WHERE id = target_shop_id AND owner_id = auth.uid()
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_shop_staff(target_shop_id UUID)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.shop_staff
        WHERE shop_id = target_shop_id AND user_id = auth.uid()
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- =========================================================================
-- 1. Profiles Policies
-- =========================================================================
DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
CREATE POLICY "profiles_select_policy" ON public.profiles
FOR SELECT USING (
    id = auth.uid()
    OR public.is_admin()
    OR EXISTS (
        -- Shop staff/owner can view customer profiles who have queue entries in their shop
        SELECT 1 FROM public.queue_entries qe
        WHERE qe.customer_id = profiles.id
        AND (public.is_shop_owner(qe.shop_id) OR public.is_shop_staff(qe.shop_id))
    )
    OR role IN ('owner', 'staff') -- Basic visibility of providers
);

DROP POLICY IF EXISTS "profiles_insert_policy" ON public.profiles;
CREATE POLICY "profiles_insert_policy" ON public.profiles
FOR INSERT WITH CHECK (
    id = auth.uid() OR public.is_admin()
);

DROP POLICY IF EXISTS "profiles_update_policy" ON public.profiles;
CREATE POLICY "profiles_update_policy" ON public.profiles
FOR UPDATE USING (
    id = auth.uid() OR public.is_admin()
) WITH CHECK (
    (id = auth.uid() AND (role = public.current_user_role() OR public.is_admin()))
    OR public.is_admin()
);

-- =========================================================================
-- 2. Shops Policies
-- =========================================================================
DROP POLICY IF EXISTS "shops_select_policy" ON public.shops;
CREATE POLICY "shops_select_policy" ON public.shops
FOR SELECT USING (
    public.is_admin()
    OR owner_id = auth.uid()
    OR public.is_shop_staff(id)
    OR status = 'approved'
);

DROP POLICY IF EXISTS "shops_insert_policy" ON public.shops;
CREATE POLICY "shops_insert_policy" ON public.shops
FOR INSERT WITH CHECK (
    public.is_admin() OR (auth.uid() = owner_id AND public.current_user_role() = 'owner')
);

DROP POLICY IF EXISTS "shops_update_policy" ON public.shops;
CREATE POLICY "shops_update_policy" ON public.shops
FOR UPDATE USING (
    public.is_admin() OR owner_id = auth.uid()
) WITH CHECK (
    public.is_admin()
    OR (
        owner_id = auth.uid()
        -- Regular owners cannot unilaterally change their own status to 'approved'
        AND (status = (SELECT s.status FROM public.shops s WHERE s.id = shops.id))
    )
);

DROP POLICY IF EXISTS "shops_delete_policy" ON public.shops;
CREATE POLICY "shops_delete_policy" ON public.shops
FOR DELETE USING (
    public.is_admin() OR owner_id = auth.uid()
);

-- =========================================================================
-- 3. Shop Staff Policies
-- =========================================================================
DROP POLICY IF EXISTS "shop_staff_select_policy" ON public.shop_staff;
CREATE POLICY "shop_staff_select_policy" ON public.shop_staff
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR user_id = auth.uid()
    OR public.is_shop_staff(shop_id)
);

DROP POLICY IF EXISTS "shop_staff_insert_policy" ON public.shop_staff;
CREATE POLICY "shop_staff_insert_policy" ON public.shop_staff
FOR INSERT WITH CHECK (
    public.is_admin() OR public.is_shop_owner(shop_id)
);

DROP POLICY IF EXISTS "shop_staff_update_policy" ON public.shop_staff;
CREATE POLICY "shop_staff_update_policy" ON public.shop_staff
FOR UPDATE USING (
    public.is_admin() OR public.is_shop_owner(shop_id)
);

DROP POLICY IF EXISTS "shop_staff_delete_policy" ON public.shop_staff;
CREATE POLICY "shop_staff_delete_policy" ON public.shop_staff
FOR DELETE USING (
    public.is_admin() OR public.is_shop_owner(shop_id)
);

-- =========================================================================
-- 4. Barbers Policies
-- =========================================================================
DROP POLICY IF EXISTS "barbers_select_policy" ON public.barbers;
CREATE POLICY "barbers_select_policy" ON public.barbers
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR (
        is_active = true
        AND EXISTS (SELECT 1 FROM public.shops s WHERE s.id = barbers.shop_id AND s.status = 'approved')
    )
);

DROP POLICY IF EXISTS "barbers_insert_policy" ON public.barbers;
CREATE POLICY "barbers_insert_policy" ON public.barbers
FOR INSERT WITH CHECK (
    public.is_admin() OR public.is_shop_owner(shop_id)
);

DROP POLICY IF EXISTS "barbers_update_policy" ON public.barbers;
CREATE POLICY "barbers_update_policy" ON public.barbers
FOR UPDATE USING (
    public.is_admin() OR public.is_shop_owner(shop_id)
);

DROP POLICY IF EXISTS "barbers_delete_policy" ON public.barbers;
CREATE POLICY "barbers_delete_policy" ON public.barbers
FOR DELETE USING (
    public.is_admin() OR public.is_shop_owner(shop_id)
);

-- =========================================================================
-- 5. Services Policies
-- =========================================================================
DROP POLICY IF EXISTS "services_select_policy" ON public.services;
CREATE POLICY "services_select_policy" ON public.services
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR (
        is_active = true
        AND EXISTS (SELECT 1 FROM public.shops s WHERE s.id = services.shop_id AND s.status = 'approved')
    )
);

DROP POLICY IF EXISTS "services_insert_policy" ON public.services;
CREATE POLICY "services_insert_policy" ON public.services
FOR INSERT WITH CHECK (
    public.is_admin() OR public.is_shop_owner(shop_id)
);

DROP POLICY IF EXISTS "services_update_policy" ON public.services;
CREATE POLICY "services_update_policy" ON public.services
FOR UPDATE USING (
    public.is_admin() OR public.is_shop_owner(shop_id)
);

DROP POLICY IF EXISTS "services_delete_policy" ON public.services;
CREATE POLICY "services_delete_policy" ON public.services
FOR DELETE USING (
    public.is_admin() OR public.is_shop_owner(shop_id)
);

-- =========================================================================
-- 6. Queue Entries Policies
-- Customers see only their own data; staff only assigned shop; owner only their shop; admin everything.
-- =========================================================================
DROP POLICY IF EXISTS "queue_entries_select_policy" ON public.queue_entries;
CREATE POLICY "queue_entries_select_policy" ON public.queue_entries
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR customer_id = auth.uid()
);

DROP POLICY IF EXISTS "queue_entries_insert_policy" ON public.queue_entries;
CREATE POLICY "queue_entries_insert_policy" ON public.queue_entries
FOR INSERT WITH CHECK (
    public.is_admin()
    OR (customer_id = auth.uid() AND is_walkin = false)
    OR ((public.is_shop_owner(shop_id) OR public.is_shop_staff(shop_id)) AND is_walkin = true)
);

DROP POLICY IF EXISTS "queue_entries_update_policy" ON public.queue_entries;
CREATE POLICY "queue_entries_update_policy" ON public.queue_entries
FOR UPDATE USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR (customer_id = auth.uid() AND status = 'waiting')
) WITH CHECK (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR (customer_id = auth.uid() AND status IN ('waiting', 'cancelled'))
);

DROP POLICY IF EXISTS "queue_entries_delete_policy" ON public.queue_entries;
CREATE POLICY "queue_entries_delete_policy" ON public.queue_entries
FOR DELETE USING (
    public.is_admin()
);

-- =========================================================================
-- 7. Fee Records Policies
-- =========================================================================
DROP POLICY IF EXISTS "fee_records_select_policy" ON public.fee_records;
CREATE POLICY "fee_records_select_policy" ON public.fee_records
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
);

DROP POLICY IF EXISTS "fee_records_insert_policy" ON public.fee_records;
CREATE POLICY "fee_records_insert_policy" ON public.fee_records
FOR INSERT WITH CHECK (
    public.is_admin()
);

DROP POLICY IF EXISTS "fee_records_update_policy" ON public.fee_records;
CREATE POLICY "fee_records_update_policy" ON public.fee_records
FOR UPDATE USING (
    public.is_admin()
    OR (
        public.is_shop_owner(shop_id)
        AND timezone('utc'::text, now()) <= disputed_until
    )
) WITH CHECK (
    public.is_admin()
    OR (
        public.is_shop_owner(shop_id)
        AND timezone('utc'::text, now()) <= disputed_until
        AND status = 'disputed'
    )
);

-- =========================================================================
-- 8. Payments Policies
-- =========================================================================
DROP POLICY IF EXISTS "payments_select_policy" ON public.payments;
CREATE POLICY "payments_select_policy" ON public.payments
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
);

DROP POLICY IF EXISTS "payments_insert_policy" ON public.payments;
CREATE POLICY "payments_insert_policy" ON public.payments
FOR INSERT WITH CHECK (
    public.is_admin() OR public.is_shop_owner(shop_id)
);

-- =========================================================================
-- 9. Notifications Policies
-- =========================================================================
DROP POLICY IF EXISTS "notifications_select_policy" ON public.notifications;
CREATE POLICY "notifications_select_policy" ON public.notifications
FOR SELECT USING (
    public.is_admin() OR user_id = auth.uid()
);

DROP POLICY IF EXISTS "notifications_update_policy" ON public.notifications;
CREATE POLICY "notifications_update_policy" ON public.notifications
FOR UPDATE USING (
    public.is_admin() OR user_id = auth.uid()
) WITH CHECK (
    public.is_admin() OR user_id = auth.uid()
);

DROP POLICY IF EXISTS "notifications_delete_policy" ON public.notifications;
CREATE POLICY "notifications_delete_policy" ON public.notifications
FOR DELETE USING (
    public.is_admin() OR user_id = auth.uid()
);

-- =========================================================================
-- 10. Support Tickets Policies
-- =========================================================================
DROP POLICY IF EXISTS "support_tickets_select_policy" ON public.support_tickets;
CREATE POLICY "support_tickets_select_policy" ON public.support_tickets
FOR SELECT USING (
    public.is_admin()
    OR user_id = auth.uid()
    OR (shop_id IS NOT NULL AND public.is_shop_owner(shop_id))
);

DROP POLICY IF EXISTS "support_tickets_insert_policy" ON public.support_tickets;
CREATE POLICY "support_tickets_insert_policy" ON public.support_tickets
FOR INSERT WITH CHECK (
    public.is_admin() OR user_id = auth.uid()
);

DROP POLICY IF EXISTS "support_tickets_update_policy" ON public.support_tickets;
CREATE POLICY "support_tickets_update_policy" ON public.support_tickets
FOR UPDATE USING (
    public.is_admin() OR (user_id = auth.uid() AND status = 'open')
);

-- =========================================================================
-- 11. Audit Logs Policies
-- =========================================================================
DROP POLICY IF EXISTS "audit_logs_select_policy" ON public.audit_logs;
CREATE POLICY "audit_logs_select_policy" ON public.audit_logs
FOR SELECT USING (
    public.is_admin()
    OR (
        user_id = auth.uid()
    )
    OR (
        entity_type = 'shops'
        AND EXISTS (SELECT 1 FROM public.shops WHERE id::text = audit_logs.entity_id AND owner_id = auth.uid())
    )
);

DROP POLICY IF EXISTS "audit_logs_insert_policy" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_policy" ON public.audit_logs
FOR INSERT WITH CHECK (
    auth.role() = 'authenticated' OR public.is_admin()
);
-- QuickCut Platform - Business Logic Triggers and Helper Functions
-- Migration: 20261022000003_functions_and_triggers.sql

-- 1. Automatic User Profile Creation on Signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_role user_role := 'customer';
    v_name TEXT;
BEGIN
    -- Check if metadata specifies role (e.g. during onboarding invite or registration)
    IF NEW.raw_user_meta_data->>'role' IS NOT NULL THEN
        BEGIN
            v_role := (NEW.raw_user_meta_data->>'role')::user_role;
        EXCEPTION WHEN OTHERS THEN
            v_role := 'customer';
        END;
    END IF;

    v_name := COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1));

    INSERT INTO public.profiles (id, role, full_name, phone, avatar_url)
    VALUES (
        NEW.id,
        v_role,
        v_name,
        NEW.raw_user_meta_data->>'phone',
        NEW.raw_user_meta_data->>'avatar_url'
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. Billable Computation Trigger
-- Rule: A queue entry is billable ONLY IF:
-- - customer QR check-in exists (checked_in_at IS NOT NULL)
-- - AND staff completion exists (completed_at IS NOT NULL)
-- - AND status = 'completed'
-- QuickCut operates at ₹0 platform fee. No queue entry is billable.
CREATE OR REPLACE FUNCTION public.fn_compute_queue_entry_billable()
RETURNS TRIGGER AS $$
BEGIN
    NEW.is_billable := false;
    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_compute_queue_entry_billable ON public.queue_entries;
CREATE TRIGGER trg_compute_queue_entry_billable
BEFORE INSERT OR UPDATE ON public.queue_entries
FOR EACH ROW
EXECUTE FUNCTION public.fn_compute_queue_entry_billable();

-- 3. Automatic Queue Number Assigner
CREATE OR REPLACE FUNCTION public.fn_assign_queue_number()
RETURNS TRIGGER AS $$
DECLARE
    v_next_number INTEGER;
BEGIN
    IF NEW.queue_number IS NULL OR NEW.queue_number = 0 THEN
        SELECT COALESCE(MAX(queue_number), 0) + 1
        INTO v_next_number
        FROM public.queue_entries
        WHERE shop_id = NEW.shop_id
          AND created_at::DATE = CURRENT_DATE;

        NEW.queue_number := v_next_number;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_assign_queue_number ON public.queue_entries;
CREATE TRIGGER trg_assign_queue_number
BEFORE INSERT ON public.queue_entries
FOR EACH ROW
EXECUTE FUNCTION public.fn_assign_queue_number();

-- 4. Estimated Wait Time Function for Target Queue Entry
-- Rule: Estimated wait = sum of avg_minutes of services ahead in the queue. Show it as an estimate.
CREATE OR REPLACE FUNCTION public.get_estimated_wait_time(target_queue_entry_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_shop_id UUID;
    v_created_at TIMESTAMPTZ;
    v_status queue_status;
    v_service_id UUID;
    v_total_wait_minutes INTEGER := 0;
    v_people_ahead INTEGER := 0;
BEGIN
    SELECT shop_id, created_at, status, service_id
    INTO v_shop_id, v_created_at, v_status, v_service_id
    FROM public.queue_entries
    WHERE id = target_queue_entry_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'estimated_minutes', 0,
            'people_ahead', 0,
            'status', 'not_found',
            'is_estimate', true
        );
    END IF;

    IF v_status != 'waiting' THEN
        RETURN jsonb_build_object(
            'estimated_minutes', 0,
            'people_ahead', 0,
            'status', v_status,
            'is_estimate', true
        );
    END IF;

    -- Calculate sum of avg_minutes for entries ahead:
    -- 1. All entries with status = 'waiting' created before target
    -- 2. All entries currently 'in_service' in the same shop
    SELECT 
        COALESCE(SUM(s.avg_minutes), 0),
        COUNT(qe.id)
    INTO v_total_wait_minutes, v_people_ahead
    FROM public.queue_entries qe
    JOIN public.services s ON qe.service_id = s.id
    WHERE qe.shop_id = v_shop_id
      AND (
          (qe.status = 'waiting' AND qe.created_at < v_created_at)
          OR (qe.status = 'in_service')
      );

    RETURN jsonb_build_object(
        'estimated_minutes', v_total_wait_minutes,
        'people_ahead', v_people_ahead,
        'status', 'waiting',
        'is_estimate', true,
        'disclaimer', 'Estimated wait time is dynamic and may vary based on service complexity.'
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

-- 5. Estimated Wait Time for New Customers Joining a Shop
CREATE OR REPLACE FUNCTION public.get_shop_current_wait(target_shop_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_total_minutes INTEGER := 0;
    v_waiting_count INTEGER := 0;
    v_in_service_count INTEGER := 0;
BEGIN
    SELECT 
        COALESCE(SUM(s.avg_minutes), 0),
        COUNT(CASE WHEN qe.status = 'waiting' THEN 1 END),
        COUNT(CASE WHEN qe.status = 'in_service' THEN 1 END)
    INTO v_total_minutes, v_waiting_count, v_in_service_count
    FROM public.queue_entries qe
    JOIN public.services s ON qe.service_id = s.id
    WHERE qe.shop_id = target_shop_id
      AND qe.status IN ('waiting', 'in_service');

    RETURN jsonb_build_object(
        'estimated_minutes', v_total_minutes,
        'waiting_count', v_waiting_count,
        'in_service_count', v_in_service_count,
        'is_estimate', true
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

-- 6. Monthly Fee Aggregator Function (Deactivated - ₹0 Platform Fee Model)
CREATE OR REPLACE FUNCTION public.generate_monthly_fee_record(p_shop_id UUID, p_month TEXT)
RETURNS UUID AS $$
BEGIN
    -- QuickCut operates at ₹0 platform fee. No fee invoices are generated.
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;
-- QuickCut Platform - Seed Script
-- File: supabase/seed.sql

-- Security & Invariants Protection Triggers (Pre-seed definition)
CREATE OR REPLACE FUNCTION public.fn_prevent_profile_role_escalation()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        -- Non-admins cannot insert any role other than customer
        IF NEW.role != 'customer' AND NOT (auth.uid() IS NULL OR public.is_admin()) THEN
            NEW.role := 'customer'::user_role;
        END IF;
    ELSIF TG_OP = 'UPDATE' THEN
        -- If role is changing, only a verified platform administrator or superuser can authorize it
        IF NEW.role IS DISTINCT FROM OLD.role THEN
            IF NOT (auth.uid() IS NULL OR public.is_admin()) THEN
                RAISE EXCEPTION 'Unauthorized: Only platform administrators can change account roles.';
            END IF;
        END IF;
    END IF;

    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_prevent_profile_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_role_escalation
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.fn_prevent_profile_role_escalation();

CREATE OR REPLACE FUNCTION public.fn_handle_shop_status_change()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.status = 'approved' AND (OLD.status IS NULL OR OLD.status != 'approved') THEN
        IF auth.uid() IS NULL OR public.is_admin() THEN
            UPDATE public.profiles
            SET role = 'owner'::user_role, updated_at = timezone('utc'::text, now())
            WHERE id = NEW.owner_id AND role = 'customer';
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_handle_shop_status_change ON public.shops;
CREATE TRIGGER trg_handle_shop_status_change
AFTER UPDATE OF status ON public.shops
FOR EACH ROW
EXECUTE FUNCTION public.fn_handle_shop_status_change();

-- Decouple staff assignment from mutating global profile role.
-- Staff access is shop-scoped via public.shop_staff and public.is_shop_staff(shop_id).
DROP TRIGGER IF EXISTS trg_handle_staff_assignment ON public.shop_staff;
DROP FUNCTION IF EXISTS public.fn_handle_staff_assignment();

-- Fix NULL token columns in auth.users by converting NULLs to empty strings ('')
-- Supabase GoTrue crashes scanning SQL NULL into Go string variables.
UPDATE auth.users 
SET 
    confirmation_token = COALESCE(confirmation_token, ''),
    recovery_token = COALESCE(recovery_token, ''),
    email_change_token_new = COALESCE(email_change_token_new, ''),
    email_change_token_current = COALESCE(email_change_token_current, ''),
    email_change = COALESCE(email_change, ''),
    phone_change = COALESCE(phone_change, ''),
    phone_change_token = COALESCE(phone_change_token, ''),
    reauthentication_token = COALESCE(reauthentication_token, '');

-- ============================================================================
-- SECTION 3: MOCK DATA & DEVELOPMENT TEST FIXTURES
-- ============================================================================
-- ⚠️  CRITICAL PRODUCTION PROTECTION GUARD:
-- The records below are mock evaluation fixtures with fixed credentials ('Password123!').
-- On remote or production databases, this section is blocked by default.
-- To override intentionally for a disposable staging database, execute:
--   SET quickcut.allow_destructive_dev_seed = 'on';
-- ============================================================================

DO $$
DECLARE
    v_allow_seed TEXT := current_setting('quickcut.allow_destructive_dev_seed', true);
    v_server_ip INET := inet_server_addr();
BEGIN
    IF v_allow_seed NOT IN ('on', 'true', 'yes', '1') AND v_server_ip IS NOT NULL AND v_server_ip != '127.0.0.1'::inet AND v_server_ip != '::1'::inet THEN
        RAISE EXCEPTION 'CRITICAL SECURITY VIOLATION: Blocked insertion of mock seed accounts and Password123! on remote server (IP: %). To override intentionally for staging, execute `SET quickcut.allow_destructive_dev_seed = ''on'';` before running.', v_server_ip;
    END IF;
END $$;

-- 1. Create Auth Users (Pre-registered test accounts with password: Password123!)
-- Admin
INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
) VALUES (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-0000-0000-000000000001',
    'authenticated',
    'authenticated',
    'admin@quickcut.com',
    crypt('Password123!', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Platform Administrator","role":"admin"}'::jsonb,
    now(),
    now(),
    '', '', '', '', '', '', '', ''
) ON CONFLICT DO NOTHING;

-- Owner
INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
) VALUES (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-0000-0000-000000000002',
    'authenticated',
    'authenticated',
    'owner.alex@quickcut.com',
    crypt('Password123!', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Alex Miller","role":"owner"}'::jsonb,
    now(),
    now(),
    '', '', '', '', '', '', '', ''
) ON CONFLICT DO NOTHING;

-- Staff
INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
) VALUES (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-0000-0000-000000000003',
    'authenticated',
    'authenticated',
    'staff.sam@quickcut.com',
    crypt('Password123!', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Sam Wilson","role":"staff"}'::jsonb,
    now(),
    now(),
    '', '', '', '', '', '', '', ''
) ON CONFLICT DO NOTHING;

-- Customer 1
INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
) VALUES (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-0000-0000-000000000004',
    'authenticated',
    'authenticated',
    'customer.rahul@quickcut.com',
    crypt('Password123!', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Rahul Sharma","role":"customer"}'::jsonb,
    now(),
    now(),
    '', '', '', '', '', '', '', ''
) ON CONFLICT DO NOTHING;

-- Customer 2
INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
) VALUES (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-0000-0000-000000000005',
    'authenticated',
    'authenticated',
    'customer.priya@quickcut.com',
    crypt('Password123!', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Priya Patel","role":"customer"}'::jsonb,
    now(),
    now(),
    '', '', '', '', '', '', '', ''
) ON CONFLICT DO NOTHING;

-- Ensure auth.identities are mapped for all seeded users
INSERT INTO auth.identities (
    id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
)
SELECT 
    id, id as user_id,
    jsonb_build_object('sub', id::text, 'email', email),
    'email' as provider,
    id::text as provider_id,
    now(), now(), now()
FROM auth.users
ON CONFLICT (provider, provider_id) DO NOTHING;

-- 2. Insert Profiles (Mapped to above auth.users, FK-safe on re-run)
INSERT INTO public.profiles (id, role, full_name, phone, avatar_url)
SELECT v.id, v.role, v.full_name, v.phone, v.avatar_url
FROM (
    VALUES
    (
        '00000000-0000-0000-0000-000000000001'::uuid,
        'admin'::user_role,
        'Platform Administrator',
        '+91 98765 00001',
        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'
    ),
    (
        '00000000-0000-0000-0000-000000000002'::uuid,
        'owner'::user_role,
        'Alex Miller',
        '+91 98765 00002',
        'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150'
    ),
    (
        '00000000-0000-0000-0000-000000000003'::uuid,
        'staff'::user_role,
        'Sam Wilson',
        '+91 98765 00003',
        'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150'
    ),
    (
        '00000000-0000-0000-0000-000000000004'::uuid,
        'customer'::user_role,
        'Rahul Sharma',
        '+91 98765 00004',
        'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=150'
    ),
    (
        '00000000-0000-0000-0000-000000000005'::uuid,
        'customer'::user_role,
        'Priya Patel',
        '+91 98765 00005',
        'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150'
    )
) AS v(id, role, full_name, phone, avatar_url)
WHERE EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v.id)
ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, full_name = EXCLUDED.full_name;

-- Insert Shops
-- 1. Crown & Blade Barbershop (Approved)
INSERT INTO public.shops (id, owner_id, name, address, phone, latitude, longitude, status, opening_time, closing_time)
SELECT
    '10000000-0000-0000-0000-000000000001'::uuid,
    '00000000-0000-0000-0000-000000000002'::uuid,
    'Crown & Blade Barbershop',
    '42 Brigade Road, Indiranagar, Bengaluru',
    '+91 80 4123 4567',
    12.9716,
    77.5946,
    'approved'::shop_status,
    '09:00:00'::time,
    '21:00:00'::time
WHERE EXISTS (SELECT 1 FROM public.profiles WHERE id = '00000000-0000-0000-0000-000000000002')
ON CONFLICT (id) DO NOTHING;

-- 2. Urban Fades Lounge (Pending Admin Approval)
INSERT INTO public.shops (id, owner_id, name, address, phone, latitude, longitude, status, opening_time, closing_time)
SELECT
    '10000000-0000-0000-0000-000000000002'::uuid,
    '00000000-0000-0000-0000-000000000002'::uuid,
    'Urban Fades Lounge',
    '18 Koramangala 5th Block, Bengaluru',
    '+91 80 4987 6543',
    12.9352,
    77.6245,
    'pending'::shop_status,
    '10:00:00'::time,
    '22:00:00'::time
WHERE EXISTS (SELECT 1 FROM public.profiles WHERE id = '00000000-0000-0000-0000-000000000002')
ON CONFLICT (id) DO NOTHING;

-- Insert Staff Assignment
INSERT INTO public.shop_staff (id, shop_id, user_id, role)
SELECT
    '20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000003',
    'senior_barber'
WHERE EXISTS (SELECT 1 FROM public.shops WHERE id = '10000000-0000-0000-0000-000000000001')
  AND EXISTS (SELECT 1 FROM public.profiles WHERE id = '00000000-0000-0000-0000-000000000003')
ON CONFLICT DO NOTHING;

-- Insert Barbers / Chairs
INSERT INTO public.barbers (id, shop_id, user_id, name, is_active)
SELECT v.id, v.shop_id, v.user_id, v.name, v.is_active
FROM (
    VALUES
    (
        '30000000-0000-0000-0000-000000000001'::uuid,
        '10000000-0000-0000-0000-000000000001'::uuid,
        '00000000-0000-0000-0000-000000000003'::uuid,
        'Sam Wilson (Master Stylist)',
        true
    ),
    (
        '30000000-0000-0000-0000-000000000002'::uuid,
        '10000000-0000-0000-0000-000000000001'::uuid,
        NULL::uuid,
        'Leo Gomez (Fade Specialist)',
        true
    ),
    (
        '30000000-0000-0000-0000-000000000003'::uuid,
        '10000000-0000-0000-0000-000000000001'::uuid,
        NULL::uuid,
        'Marco Rossi (Beard Artist)',
        true
    )
) AS v(id, shop_id, user_id, name, is_active)
WHERE EXISTS (SELECT 1 FROM public.shops WHERE id = v.shop_id)
ON CONFLICT DO NOTHING;

-- Insert Services
INSERT INTO public.services (id, shop_id, name, price, avg_minutes, is_active)
SELECT v.id, v.shop_id, v.name, v.price, v.avg_minutes, v.is_active
FROM (
    VALUES
    (
        '40000000-0000-0000-0000-000000000001'::uuid,
        '10000000-0000-0000-0000-000000000001'::uuid,
        'Classic Haircut & Styling',
        350.00::numeric(10, 2),
        25,
        true
    ),
    (
        '40000000-0000-0000-0000-000000000002'::uuid,
        '10000000-0000-0000-0000-000000000001'::uuid,
        'Beard Sculpting & Hot Towel',
        200.00::numeric(10, 2),
        15,
        true
    ),
    (
        '40000000-0000-0000-0000-000000000003'::uuid,
        '10000000-0000-0000-0000-000000000001'::uuid,
        'The Executive Royal Package (Hair + Beard + Wash)',
        650.00::numeric(10, 2),
        45,
        true
    )
) AS v(id, shop_id, name, price, avg_minutes, is_active)
WHERE EXISTS (SELECT 1 FROM public.shops WHERE id = v.shop_id)
ON CONFLICT DO NOTHING;

-- Seed demo queue entries, notifications, support ticket & audit log only once on initial seed
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.shops WHERE id = '10000000-0000-0000-0000-000000000001')
     AND EXISTS (SELECT 1 FROM public.profiles WHERE id = '00000000-0000-0000-0000-000000000004')
     AND NOT EXISTS (SELECT 1 FROM public.queue_entries WHERE shop_id = '10000000-0000-0000-0000-000000000001') THEN
    INSERT INTO public.queue_entries (
        id, shop_id, customer_id, barber_id, service_id, queue_number, status,
        qr_code_token, checked_in_at, called_at, is_walkin, created_at
    )
    VALUES (
        '50000000-0000-0000-0000-000000000001',
        '10000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-000000000004',
        '30000000-0000-0000-0000-000000000001',
        '40000000-0000-0000-0000-000000000001',
        101,
        'in_service',
        'a1111111-1111-1111-1111-111111111111',
        timezone('utc'::text, now() - INTERVAL '15 minutes'),
        timezone('utc'::text, now() - INTERVAL '10 minutes'),
        false,
        timezone('utc'::text, now() - INTERVAL '30 minutes')
    ) ON CONFLICT DO NOTHING;

    INSERT INTO public.queue_entries (
        id, shop_id, customer_id, barber_id, service_id, queue_number, status,
        qr_code_token, is_walkin, created_at
    )
    VALUES (
        '50000000-0000-0000-0000-000000000002',
        '10000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-000000000005',
        '30000000-0000-0000-0000-000000000002',
        '40000000-0000-0000-0000-000000000002',
        102,
        'waiting',
        'b2222222-2222-2222-2222-222222222222',
        false,
        timezone('utc'::text, now() - INTERVAL '10 minutes')
    ) ON CONFLICT DO NOTHING;

    INSERT INTO public.queue_entries (
        id, shop_id, customer_id, barber_id, service_id, queue_number, status,
        qr_code_token, checked_in_at, called_at, completed_at, is_walkin, created_at
    )
    VALUES (
        '50000000-0000-0000-0000-000000000003',
        '10000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-000000000004',
        '30000000-0000-0000-0000-000000000001',
        '40000000-0000-0000-0000-000000000001',
        99,
        'completed',
        'c3333333-3333-3333-3333-333333333333',
        timezone('utc'::text, now() - INTERVAL '2 hours'),
        timezone('utc'::text, now() - INTERVAL '1 hour 45 minutes'),
        timezone('utc'::text, now() - INTERVAL '1 hour 20 minutes'),
        false,
        timezone('utc'::text, now() - INTERVAL '2 hours 15 minutes')
    ) ON CONFLICT DO NOTHING;

    INSERT INTO public.queue_entries (
        id, shop_id, customer_id, barber_id, service_id, guest_name, queue_number, status,
        qr_code_token, completed_at, is_walkin, created_at
    )
    VALUES (
        '50000000-0000-0000-0000-000000000004',
        '10000000-0000-0000-0000-000000000001',
        NULL,
        '30000000-0000-0000-0000-000000000003',
        '40000000-0000-0000-0000-000000000002',
        'Walk-in Guest Dev',
        100,
        'completed',
        'd4444444-4444-4444-4444-444444444444',
        timezone('utc'::text, now() - INTERVAL '40 minutes'),
        true,
        timezone('utc'::text, now() - INTERVAL '1 hour')
    ) ON CONFLICT DO NOTHING;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE user_id = '00000000-0000-0000-0000-000000000004') THEN
    INSERT INTO public.notifications (user_id, title, message, type, read)
    VALUES (
        '00000000-0000-0000-0000-000000000004',
        'Your Turn is Approaching!',
        'Crown & Blade Barbershop: Sam Wilson is ready to welcome you shortly.',
        'queue_update',
        false
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.support_tickets WHERE shop_id = '10000000-0000-0000-0000-000000000001') THEN
    INSERT INTO public.support_tickets (user_id, shop_id, subject, message, status, priority)
    VALUES (
        '00000000-0000-0000-0000-000000000002',
        '10000000-0000-0000-0000-000000000001',
        'Inquiry about QR Scanner Hardware Support',
        'We are planning to add a fixed tablet scanner at our entrance. Does the staff app support continuous camera scan mode?',
        'open',
        'medium'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.audit_logs WHERE entity_id = '10000000-0000-0000-0000-000000000001') THEN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
        '00000000-0000-0000-0000-000000000001',
        'SHOP_APPROVED',
        'shops',
        '10000000-0000-0000-0000-000000000001',
        '{"shop_name": "Crown & Blade Barbershop", "reviewer": "admin"}'::jsonb
    );
  END IF;
END $$;

-- ==========================================================================
-- SECTION: SECURITY, INVARIANTS, CONCURRENCY & RPC HARDENING (MIGRATION 20261023000001)
-- ==========================================================================

-- QuickCut Platform - Security, Invariants and Concurrency Hardening
-- Migration: 20261023000001_security_and_invariants_fix.sql

-- 1. Add queue paused state to shops
ALTER TABLE public.shops 
ADD COLUMN IF NOT EXISTS is_queue_paused BOOLEAN NOT NULL DEFAULT false;

-- 2. Add queue_date column to queue_entries for atomic daily queue numbering
ALTER TABLE public.queue_entries 
ADD COLUMN IF NOT EXISTS queue_date DATE NOT NULL DEFAULT (timezone('utc'::text, now())::DATE);

-- Backfill queue_date for existing entries
UPDATE public.queue_entries 
SET queue_date = created_at::DATE 
WHERE queue_date IS NULL;

-- 3. Prevent duplicate active queue entries per customer (Product Invariant)
-- A customer can only hold one active ('waiting' or 'in_service') ticket at a time across the entire platform
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_customer_queue 
ON public.queue_entries (customer_id) 
WHERE status IN ('waiting', 'in_service');

-- 4. Enforce unique daily queue numbers per shop
CREATE UNIQUE INDEX IF NOT EXISTS uq_shop_daily_queue_number 
ON public.queue_entries (shop_id, queue_date, queue_number);

-- Note: All business functions, triggers, and RLS policies originally drafted in
-- 20261023000001 are modularized, hardened, and authoritatively defined in the
-- dedicated Stage B, Stage C, and Stage D sections below.

-- ==========================================================================
-- SECTION: AUTHENTICATION, ROLES, RLS & FUNCTION PERMISSIONS (MIGRATION 20261023000002)
-- ==========================================================================

-- QuickCut Platform - Stage B: Authentication, Roles, RLS & Function Permissions
-- Migration: 20261023000002_security_auth_roles_rls.sql

-- 1. Ensure timezone column exists on shops
ALTER TABLE public.shops 
ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata';

-- 2. Hardened Helper Security Functions (PL/pgSQL to prevent RLS inlining recursion, safe search_path)
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS user_role AS $$
DECLARE
    v_role user_role := 'customer';
BEGIN
    SELECT role INTO v_role
    FROM public.profiles
    WHERE id = auth.uid();
    
    RETURN COALESCE(v_role, 'customer'::user_role);
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
DECLARE
    v_is_admin BOOLEAN := false;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin'
    ) INTO v_is_admin;
    RETURN v_is_admin;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.is_shop_owner(target_shop_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
    v_is_owner BOOLEAN := false;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM public.shops
        WHERE id = target_shop_id AND owner_id = auth.uid()
    ) INTO v_is_owner;
    RETURN v_is_owner;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.is_shop_staff(target_shop_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
    v_is_staff BOOLEAN := false;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM public.shop_staff
        WHERE shop_id = target_shop_id AND user_id = auth.uid()
    ) INTO v_is_staff;
    RETURN v_is_staff;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- 3. Hardened Automatic User Profile Creation on Signup (Prevent Self-Assigned Roles)
-- Public signups receive 'customer' role strictly. User metadata can NEVER grant privileged roles.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_name TEXT;
BEGIN
    v_name := COALESCE(
        NEW.raw_user_meta_data->>'full_name', 
        NEW.raw_user_meta_data->>'name', 
        split_part(NEW.email, '@', 1)
    );

    INSERT INTO public.profiles (id, role, full_name, phone, avatar_url)
    VALUES (
        NEW.id,
        'customer'::user_role, -- Strict default role
        v_name,
        NEW.raw_user_meta_data->>'phone',
        NEW.raw_user_meta_data->>'avatar_url'
    )
    ON CONFLICT (id) DO UPDATE SET
        full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
        updated_at = timezone('utc'::text, now());
        -- Note: role is strictly NOT modified on conflict

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. Column-Level Permission Hardening on Profiles
-- Explicitly revoke table-level UPDATE from public, anon, and authenticated so column-level restrictions cannot be bypassed
REVOKE UPDATE ON public.profiles FROM authenticated, anon, PUBLIC;
REVOKE UPDATE (role) ON public.profiles FROM authenticated, anon, PUBLIC;
REVOKE ALL ON public.profiles FROM anon;
GRANT SELECT, INSERT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, phone, avatar_url, updated_at) ON public.profiles TO authenticated;

-- 5. Trigger to Prevent Unauthorized Direct Role Changes on Profiles Table (Defense-in-depth)
CREATE OR REPLACE FUNCTION public.fn_prevent_profile_role_escalation()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        -- Non-admins cannot insert any role other than customer
        IF NEW.role != 'customer' AND NOT (auth.uid() IS NULL OR public.is_admin()) THEN
            NEW.role := 'customer'::user_role;
        END IF;
    ELSIF TG_OP = 'UPDATE' THEN
        -- If role is changing, only a verified platform administrator or superuser can authorize it
        IF NEW.role IS DISTINCT FROM OLD.role THEN
            IF NOT (auth.uid() IS NULL OR public.is_admin()) THEN
                RAISE EXCEPTION 'Unauthorized: Only platform administrators can change account roles.';
            END IF;
        END IF;
    END IF;

    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_prevent_profile_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_role_escalation
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.fn_prevent_profile_role_escalation();

-- 6. Shop Approval and Critical Field Protection Triggers
CREATE OR REPLACE FUNCTION public.fn_protect_shop_updates()
RETURNS TRIGGER AS $$
BEGIN
    -- Prevent non-admins from changing shop status (approval/suspension) or owner_id
    IF (OLD.status IS DISTINCT FROM NEW.status) OR (OLD.owner_id IS DISTINCT FROM NEW.owner_id) THEN
        IF NOT public.is_admin() THEN
            RAISE EXCEPTION 'Unauthorized: Only platform administrators can change shop approval status or ownership.';
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_protect_shop_critical_fields ON public.shops;
CREATE TRIGGER trg_protect_shop_critical_fields
BEFORE UPDATE ON public.shops
FOR EACH ROW
EXECUTE FUNCTION public.fn_protect_shop_updates();

CREATE OR REPLACE FUNCTION public.fn_handle_shop_status_change()
RETURNS TRIGGER AS $$
BEGIN
    -- When admin approves a shop, elevate owner profile to 'owner' role
    IF NEW.status = 'approved' AND (OLD.status IS NULL OR OLD.status != 'approved') THEN
        IF auth.uid() IS NULL OR public.is_admin() THEN
            UPDATE public.profiles
            SET role = 'owner'::user_role, updated_at = timezone('utc'::text, now())
            WHERE id = NEW.owner_id AND role = 'customer';
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_handle_shop_status_change ON public.shops;
CREATE TRIGGER trg_handle_shop_status_change
AFTER UPDATE OF status ON public.shops
FOR EACH ROW
EXECUTE FUNCTION public.fn_handle_shop_status_change();

-- 7. Drop Deprecated Staff Global Role Mutation Trigger
-- Staff access is shop-scoped via public.shop_staff rows and public.is_shop_staff(shop_id).
-- Decouple staff membership from mutating global profile roles to eliminate cross-shop pollution.
DROP TRIGGER IF EXISTS trg_handle_staff_assignment ON public.shop_staff;
DROP FUNCTION IF EXISTS public.fn_handle_staff_assignment();

-- 8. Super Admin RPC for Privileged User Role Updates
CREATE OR REPLACE FUNCTION public.admin_set_user_role(
    p_user_id UUID,
    p_new_role user_role
)
RETURNS JSONB AS $$
DECLARE
    v_old_role user_role;
BEGIN
    IF NOT (auth.uid() IS NULL OR public.is_admin()) THEN
        RAISE EXCEPTION 'Access denied: Super Admin privileges required.';
    END IF;

    SELECT role INTO v_old_role FROM public.profiles WHERE id = p_user_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'User profile not found.';
    END IF;

    UPDATE public.profiles
    SET role = p_new_role, updated_at = timezone('utc'::text, now())
    WHERE id = p_user_id;

    -- Audit log
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
        auth.uid(),
        'ADMIN_SET_ROLE',
        'profiles',
        p_user_id::text,
        jsonb_build_object('old_role', v_old_role, 'new_role', p_new_role)
    );

    RETURN jsonb_build_object(
        'success', true,
        'user_id', p_user_id,
        'role', p_new_role
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 7. Hardened Row Level Security (RLS) Policies

-- 7a. Profiles Policies
DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
CREATE POLICY "profiles_select_policy" ON public.profiles
FOR SELECT USING (
    id = auth.uid()
    OR public.is_admin()
    OR EXISTS (
        SELECT 1 FROM public.queue_entries qe
        WHERE qe.customer_id = profiles.id
        AND (public.is_shop_owner(qe.shop_id) OR public.is_shop_staff(qe.shop_id))
    )
    OR EXISTS (
        SELECT 1 FROM public.shop_staff ss
        WHERE ss.user_id = profiles.id
        AND (public.is_shop_owner(ss.shop_id) OR public.is_shop_staff(ss.shop_id))
    )
);

DROP POLICY IF EXISTS "profiles_insert_policy" ON public.profiles;
CREATE POLICY "profiles_insert_policy" ON public.profiles
FOR INSERT WITH CHECK (
    public.is_admin()
    OR (id = auth.uid() AND role = 'customer')
);

DROP POLICY IF EXISTS "profiles_update_policy" ON public.profiles;
CREATE POLICY "profiles_update_policy" ON public.profiles
FOR UPDATE USING (
    id = auth.uid() OR public.is_admin()
) WITH CHECK (
    id = auth.uid() OR public.is_admin()
);

-- 7b. Shops Policies
-- Support owner onboarding: Any authenticated user can create an unapproved ('pending') shop
DROP POLICY IF EXISTS "shops_insert_policy" ON public.shops;
CREATE POLICY "shops_insert_policy" ON public.shops
FOR INSERT WITH CHECK (
    public.is_admin()
    OR (
        auth.uid() = owner_id
        AND status = 'pending'
    )
);

-- Owners and staff can update operational details (status & owner_id changes strictly guarded by trg_protect_shop_critical_fields)
DROP POLICY IF EXISTS "shops_update_policy" ON public.shops;
CREATE POLICY "shops_update_policy" ON public.shops
FOR UPDATE USING (
    public.is_admin() OR owner_id = auth.uid() OR public.is_shop_staff(id)
) WITH CHECK (
    public.is_admin() OR owner_id = auth.uid() OR public.is_shop_staff(id)
);

-- 7c. Shop Staff Policies (Strict Shop-Scoped Membership)
DROP POLICY IF EXISTS "shop_staff_select_policy" ON public.shop_staff;
CREATE POLICY "shop_staff_select_policy" ON public.shop_staff
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR user_id = auth.uid()
    OR public.is_shop_staff(shop_id)
);

DROP POLICY IF EXISTS "shop_staff_insert_policy" ON public.shop_staff;
CREATE POLICY "shop_staff_insert_policy" ON public.shop_staff
FOR INSERT WITH CHECK (
    -- Only an admin or the verified owner of an approved shop can assign staff
    public.is_admin()
    OR (
        public.is_shop_owner(shop_id)
        AND EXISTS (SELECT 1 FROM public.shops s WHERE s.id = shop_staff.shop_id AND s.status = 'approved')
    )
);

DROP POLICY IF EXISTS "shop_staff_update_policy" ON public.shop_staff;
CREATE POLICY "shop_staff_update_policy" ON public.shop_staff
FOR UPDATE USING (
    public.is_admin() OR public.is_shop_owner(shop_id)
) WITH CHECK (
    public.is_admin() OR public.is_shop_owner(shop_id)
);

DROP POLICY IF EXISTS "shop_staff_delete_policy" ON public.shop_staff;
CREATE POLICY "shop_staff_delete_policy" ON public.shop_staff
FOR DELETE USING (
    public.is_admin() OR public.is_shop_owner(shop_id)
);

-- 7d. Queue Entries Policies
-- Customer can ONLY insert for themselves in approved shops
DROP POLICY IF EXISTS "queue_entries_insert_policy" ON public.queue_entries;
CREATE POLICY "queue_entries_insert_policy" ON public.queue_entries
FOR INSERT WITH CHECK (
    public.is_admin()
    OR (
        customer_id = auth.uid()
        AND is_walkin = false
        AND EXISTS (SELECT 1 FROM public.shops s WHERE s.id = queue_entries.shop_id AND s.status = 'approved')
    )
    OR (
        (public.is_shop_owner(shop_id) OR public.is_shop_staff(shop_id))
        AND is_walkin = true
        AND customer_id IS NULL
    )
);

-- 7d. Payments Policies: Owners cannot insert or modify payment records directly
DROP POLICY IF EXISTS "payments_insert_policy" ON public.payments;
CREATE POLICY "payments_insert_policy" ON public.payments
FOR INSERT WITH CHECK (
    public.is_admin()
);

DROP POLICY IF EXISTS "payments_update_policy" ON public.payments;
CREATE POLICY "payments_update_policy" ON public.payments
FOR UPDATE USING (
    public.is_admin()
);

DROP POLICY IF EXISTS "payments_delete_policy" ON public.payments;
CREATE POLICY "payments_delete_policy" ON public.payments
FOR DELETE USING (
    public.is_admin()
);

-- 8. Restrict Privileged Function Permissions (Least Privilege)
REVOKE ALL ON FUNCTION public.admin_set_user_role(UUID, user_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(UUID, user_role) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_shop_owner(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_shop_owner(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_shop_staff(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_shop_staff(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO anon, authenticated, service_role;

-- Revoke direct execution of internal trigger functions from PUBLIC and anon
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_prevent_profile_role_escalation() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.fn_handle_shop_status_change() FROM PUBLIC, anon;

-- ==========================================================================
-- SECTION: ATOMIC QUEUE NUMBERING, QR CHECK-IN & TRANSITIONS (MIGRATION 20261023000003)
-- ==========================================================================

-- QuickCut Platform - Stage C: Atomic Queue Numbering & Queue State Transitions
-- Migration: 20261023000003_atomic_queue_and_transitions.sql

-- 1. Atomic Daily Counter Table
CREATE TABLE IF NOT EXISTS public.shop_daily_counters (
    shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
    queue_date DATE NOT NULL,
    last_number INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (shop_id, queue_date)
);

-- Backfill counters from existing queue entries
INSERT INTO public.shop_daily_counters (shop_id, queue_date, last_number)
SELECT shop_id, queue_date, COALESCE(MAX(queue_number), 0)
FROM public.queue_entries
GROUP BY shop_id, queue_date
ON CONFLICT (shop_id, queue_date) DO UPDATE
SET last_number = GREATEST(public.shop_daily_counters.last_number, EXCLUDED.last_number);

-- 2. Concurrency-Safe Queue Number Assigner
CREATE OR REPLACE FUNCTION public.fn_assign_queue_number()
RETURNS TRIGGER AS $$
DECLARE
    v_next_number INTEGER;
    v_shop_status shop_status;
    v_is_paused BOOLEAN;
    v_shop_tz TEXT;
    v_local_date DATE;
BEGIN
    -- 2a. Fetch shop status, paused state, and local timezone
    SELECT status, is_queue_paused, COALESCE(timezone, 'Asia/Kolkata')
    INTO v_shop_status, v_is_paused, v_shop_tz
    FROM public.shops
    WHERE id = NEW.shop_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Target barber shop does not exist.';
    END IF;

    IF v_shop_status != 'approved' THEN
        RAISE EXCEPTION 'Cannot join queue for unapproved or suspended shop.';
    END IF;

    -- Reject non-walkin joins if queue is paused
    IF v_is_paused AND NEW.is_walkin = false THEN
        RAISE EXCEPTION 'This barber shop has temporarily paused incoming queue entries.';
    END IF;

    -- 2b. Verify service belongs to shop and is active
    IF NOT EXISTS (
        SELECT 1 FROM public.services 
        WHERE id = NEW.service_id AND shop_id = NEW.shop_id AND is_active = true
    ) THEN
        RAISE EXCEPTION 'Selected service does not belong to this shop or is inactive.';
    END IF;

    -- 2c. Verify barber belongs to shop and is active (if specified)
    IF NEW.barber_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.barbers 
        WHERE id = NEW.barber_id AND shop_id = NEW.shop_id AND is_active = true
    ) THEN
        RAISE EXCEPTION 'Selected barber does not belong to this shop or is inactive.';
    END IF;

    -- 2d. Invariant: Only ONE active ticket per customer across the platform
    IF NEW.customer_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.queue_entries
        WHERE customer_id = NEW.customer_id
          AND status IN ('waiting', 'in_service')
          AND id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
    ) THEN
        RAISE EXCEPTION 'Customer already holds an active queue ticket across the platform.';
    END IF;

    -- 2e. Set queue_date based on shop's local timezone (never implicit session timezone or UTC)
    v_local_date := (timezone(v_shop_tz, now()))::DATE;
    NEW.queue_date := v_local_date;

    -- 2f. Atomic queue number generation via shop_daily_counters upsert
    -- Never trust client-supplied queue numbers
    INSERT INTO public.shop_daily_counters (shop_id, queue_date, last_number)
    VALUES (NEW.shop_id, NEW.queue_date, 1)
    ON CONFLICT (shop_id, queue_date) DO UPDATE
    SET last_number = public.shop_daily_counters.last_number + 1
    RETURNING last_number INTO v_next_number;

    NEW.queue_number := v_next_number;

    -- 2g. Guarantee initial queue entry states
    NEW.status := 'waiting';
    NEW.is_billable := false;
    NEW.called_at := NULL;
    NEW.completed_at := NULL;
    NEW.qr_code_token := COALESCE(NEW.qr_code_token, gen_random_uuid());
    NEW.created_at := COALESCE(NEW.created_at, timezone('utc'::text, now()));
    NEW.updated_at := timezone('utc'::text, now());

    IF NEW.is_walkin = true THEN
        NEW.checked_in_at := COALESCE(NEW.checked_in_at, timezone('utc'::text, now()));
    ELSE
        NEW.checked_in_at := NULL; -- Online customers MUST verify via QR check-in
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_assign_queue_number ON public.queue_entries;
CREATE TRIGGER trg_assign_queue_number
BEFORE INSERT ON public.queue_entries
FOR EACH ROW
EXECUTE FUNCTION public.fn_assign_queue_number();

-- 3. Repaired & Hardened QR Check-in Verification RPC
CREATE OR REPLACE FUNCTION public.verify_qr_checkin(
    p_entry_id UUID,
    p_qr_token TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_is_staff BOOLEAN;
    v_is_owner BOOLEAN;
    v_is_admin BOOLEAN;
    v_token_clean TEXT;
    v_json_payload JSONB;
    v_token_matched BOOLEAN := false;
BEGIN
    SELECT * INTO v_entry
    FROM public.queue_entries
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue entry ticket not found.';
    END IF;

    v_is_admin := public.is_admin();
    v_is_staff := public.is_shop_staff(v_entry.shop_id);
    v_is_owner := public.is_shop_owner(v_entry.shop_id);

    -- Caller authorization check
    IF NOT (v_is_admin OR v_is_staff OR v_is_owner OR (auth.uid() = v_entry.customer_id)) THEN
        RAISE EXCEPTION 'Unauthorized: Caller cannot check in this queue entry.';
    END IF;

    -- Idempotent check: If already checked in, return success safely
    IF v_entry.checked_in_at IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', true,
            'entry_id', p_entry_id,
            'queue_number', v_entry.queue_number,
            'checked_in_at', v_entry.checked_in_at,
            'already_checked_in', true
        );
    END IF;

    IF v_entry.status != 'waiting' THEN
        RAISE EXCEPTION 'This queue ticket cannot be checked in because it is no longer in waiting status.';
    END IF;

    v_token_clean := TRIM(p_qr_token);

    -- Check if token is JSON payload from generateQueueQRPayload
    IF v_token_clean LIKE '{%' THEN
        BEGIN
            v_json_payload := v_token_clean::jsonb;
            IF (v_json_payload->>'platform') = 'QuickCut'
               AND (v_json_payload->>'entryId') = v_entry.id::text
               AND (v_json_payload->>'shopId') = v_entry.shop_id::text
               AND (v_json_payload->>'token') = v_entry.qr_code_token::text
            THEN
                v_token_matched := true;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_token_matched := false;
        END;
    END IF;

    -- Direct cryptographic token match
    IF NOT v_token_matched THEN
        IF v_entry.qr_code_token::text = v_token_clean THEN
            v_token_matched := true;
        END IF;
    END IF;

    IF NOT v_token_matched THEN
        RAISE EXCEPTION 'Invalid check-in QR code or token. Cryptographic QR proof of arrival required.';
    END IF;

    -- Record verified arrival check-in using trusted server database time
    UPDATE public.queue_entries
    SET checked_in_at = timezone('utc'::text, now()),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'queue_number', v_entry.queue_number,
        'checked_in_at', timezone('utc'::text, now()),
        'already_checked_in', false
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 4. Queue State Machine & Billing Invariant Protection Trigger
CREATE OR REPLACE FUNCTION public.fn_protect_queue_entry_updates()
RETURNS TRIGGER AS $$
DECLARE
    v_is_admin BOOLEAN;
    v_is_staff BOOLEAN;
    v_is_owner BOOLEAN;
    v_is_customer BOOLEAN;
BEGIN
    v_is_admin := public.is_admin();
    v_is_staff := public.is_shop_staff(OLD.shop_id);
    v_is_owner := public.is_shop_owner(OLD.shop_id);
    v_is_customer := (auth.uid() = OLD.customer_id);

    -- 4a. Terminal State Protection: Once completed, cancelled, or no_show, status is immutable
    IF OLD.status IN ('completed', 'cancelled', 'no_show') AND NEW.status != OLD.status THEN
        IF NOT v_is_admin THEN
            RAISE EXCEPTION 'Ticket #% is in terminal state "%" and cannot be modified.', OLD.queue_number, OLD.status;
        END IF;
    END IF;

    -- 4b. Customer Update Restrictions: Customers can ONLY cancel their waiting ticket
    IF v_is_customer AND NOT (v_is_admin OR v_is_staff OR v_is_owner) THEN
        IF NEW.status != OLD.status THEN
            IF NOT (OLD.status = 'waiting' AND NEW.status = 'cancelled') THEN
                RAISE EXCEPTION 'Customers can only cancel a waiting queue ticket.';
            END IF;
        END IF;

        -- Revert any client tampering on sensitive fields
        NEW.queue_number := OLD.queue_number;
        NEW.queue_date := OLD.queue_date;
        NEW.shop_id := OLD.shop_id;
        NEW.service_id := OLD.service_id;
        NEW.barber_id := OLD.barber_id;
        NEW.is_walkin := OLD.is_walkin;
        NEW.is_billable := OLD.is_billable;
        NEW.completed_at := OLD.completed_at;
        NEW.called_at := OLD.called_at;
        NEW.checked_in_at := OLD.checked_in_at;
        NEW.qr_code_token := OLD.qr_code_token;
    END IF;

    -- 4c. Valid Lifecycle Transitions Enforcement:
    -- waiting -> in_service, cancelled, no_show (or completed if walk-in)
    -- in_service -> completed, cancelled, no_show
    IF NEW.status != OLD.status AND NOT v_is_admin THEN
        IF OLD.status = 'waiting' AND NEW.status = 'completed' AND OLD.is_walkin = false THEN
            RAISE EXCEPTION 'Online ticket #% must be called in_service before completion.', OLD.queue_number;
        END IF;
    END IF;

    -- 4d. Automated Trusted Timestamps
    IF NEW.status = 'in_service' AND OLD.status != 'in_service' AND NEW.called_at IS NULL THEN
        NEW.called_at := timezone('utc'::text, now());
    END IF;

    IF NEW.status = 'completed' AND OLD.status != 'completed' AND NEW.completed_at IS NULL THEN
        NEW.completed_at := timezone('utc'::text, now());
    END IF;

    -- 4e. Core Platform Zero-Fee Invariant:
    -- QuickCut operates at ₹0 platform fee. No queue entry is billable.
    NEW.is_billable := false;

    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_protect_queue_entry_updates ON public.queue_entries;
CREATE TRIGGER trg_protect_queue_entry_updates
BEFORE UPDATE ON public.queue_entries
FOR EACH ROW
EXECUTE FUNCTION public.fn_protect_queue_entry_updates();

-- 5. Atomic Service Start RPC
CREATE OR REPLACE FUNCTION public.start_service_atomic(
    p_entry_id UUID,
    p_barber_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_shop_id UUID;
    v_existing_active_count INTEGER := 0;
    v_barber_count INTEGER := 0;
BEGIN
    SELECT * INTO v_entry
    FROM public.queue_entries
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue entry not found.';
    END IF;

    v_shop_id := v_entry.shop_id;

    IF NOT (public.is_admin() OR public.is_shop_staff(v_shop_id) OR public.is_shop_owner(v_shop_id)) THEN
        RAISE EXCEPTION 'Unauthorized to start service for this shop.';
    END IF;

    IF v_entry.status != 'waiting' THEN
        RAISE EXCEPTION 'Cannot start service: Ticket #% is already "%".', v_entry.queue_number, v_entry.status;
    END IF;

    -- Check chair / barber conflict
    IF p_barber_id IS NOT NULL THEN
        SELECT COUNT(*) INTO v_existing_active_count
        FROM public.queue_entries
        WHERE shop_id = v_shop_id
          AND barber_id = p_barber_id
          AND status = 'in_service';
        
        IF v_existing_active_count > 0 THEN
            RAISE EXCEPTION 'This barber already has an active client in service.';
        END IF;
    ELSE
        SELECT COUNT(*) INTO v_barber_count FROM public.barbers WHERE shop_id = v_shop_id AND is_active = true;
        IF v_barber_count <= 1 THEN
            SELECT COUNT(*) INTO v_existing_active_count
            FROM public.queue_entries
            WHERE shop_id = v_shop_id
              AND status = 'in_service';
            IF v_existing_active_count > 0 THEN
                RAISE EXCEPTION 'Shop chair is currently occupied with an active client.';
            END IF;
        END IF;
    END IF;

    UPDATE public.queue_entries
    SET status = 'in_service',
        called_at = timezone('utc'::text, now()),
        barber_id = COALESCE(p_barber_id, barber_id),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'status', 'in_service',
        'queue_number', v_entry.queue_number
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 6. Atomic Service Completion RPC (Returns authoritative backend billing calculation)
CREATE OR REPLACE FUNCTION public.complete_service_atomic(
    p_entry_id UUID
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_shop_id UUID;
    v_is_billable BOOLEAN;
BEGIN
    SELECT * INTO v_entry
    FROM public.queue_entries
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue entry not found.';
    END IF;

    v_shop_id := v_entry.shop_id;

    IF NOT (public.is_admin() OR public.is_shop_staff(v_shop_id) OR public.is_shop_owner(v_shop_id)) THEN
        RAISE EXCEPTION 'Unauthorized to complete service for this shop.';
    END IF;

    IF v_entry.status = 'completed' THEN
        RETURN jsonb_build_object(
            'success', true,
            'entry_id', p_entry_id,
            'queue_number', v_entry.queue_number,
            'status', 'completed',
            'is_billable', false,
            'platform_fee_inr', 0.00,
            'already_completed', true
        );
    END IF;

    IF v_entry.status NOT IN ('in_service', 'waiting') THEN
        RAISE EXCEPTION 'Cannot complete ticket #% with status "%".', v_entry.queue_number, v_entry.status;
    END IF;

    UPDATE public.queue_entries
    SET status = 'completed',
        completed_at = timezone('utc'::text, now()),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id
    RETURNING is_billable INTO v_is_billable;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'queue_number', v_entry.queue_number,
        'status', 'completed',
        'is_billable', false,
        'platform_fee_inr', 0.00,
        'already_completed', false
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 7. Secure Customer Queue Join RPC
CREATE OR REPLACE FUNCTION public.join_queue(
    p_shop_id UUID,
    p_service_id UUID,
    p_barber_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_new_id UUID;
    v_queue_number INTEGER;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required to join queue.';
    END IF;

    INSERT INTO public.queue_entries (
        shop_id,
        customer_id,
        service_id,
        barber_id,
        is_walkin,
        status
    )
    VALUES (
        p_shop_id,
        auth.uid(),
        p_service_id,
        p_barber_id,
        false,
        'waiting'
    )
    RETURNING id, queue_number INTO v_new_id, v_queue_number;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', v_new_id,
        'queue_number', v_queue_number
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 8. Restrict Function Permissions
REVOKE ALL ON FUNCTION public.verify_qr_checkin(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_qr_checkin(UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.start_service_atomic(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_service_atomic(UUID, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.complete_service_atomic(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_service_atomic(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.join_queue(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_queue(UUID, UUID, UUID) TO authenticated, service_role;

-- ==========================================================================
-- SECTION 6.5: COMPLETE REMOVAL OF PLATFORM FEE (Migration 20261024000001)
-- QuickCut operates with ZERO platform fees (₹0 per service, ₹0 monthly subscription, ₹0 commission).
-- Barber shop owners and customers are never charged any platform fee.
-- ============================================================================

DROP TRIGGER IF EXISTS trg_compute_queue_entry_billable ON public.queue_entries;
DROP TRIGGER IF EXISTS trg_protect_fee_record_updates ON public.fee_records;

CREATE OR REPLACE FUNCTION public.fn_compute_queue_entry_billable()
RETURNS TRIGGER AS $$
BEGIN
    NEW.is_billable := false;
    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION public.complete_service_atomic(
    p_entry_id UUID
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_shop_id UUID;
BEGIN
    SELECT * INTO v_entry
    FROM public.queue_entries
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue entry not found.';
    END IF;

    v_shop_id := v_entry.shop_id;

    IF NOT (public.is_admin() OR public.is_shop_staff(v_shop_id) OR public.is_shop_owner(v_shop_id)) THEN
        RAISE EXCEPTION 'Unauthorized to complete service for this shop.';
    END IF;

    IF v_entry.status = 'completed' THEN
        RETURN jsonb_build_object(
            'success', true,
            'entry_id', p_entry_id,
            'queue_number', v_entry.queue_number,
            'status', 'completed',
            'is_billable', false,
            'platform_fee_inr', 0.00,
            'already_completed', true
        );
    END IF;

    IF v_entry.status NOT IN ('in_service', 'waiting') THEN
        RAISE EXCEPTION 'Cannot complete ticket #% with status "%".', v_entry.queue_number, v_entry.status;
    END IF;

    UPDATE public.queue_entries
    SET status = 'completed',
        completed_at = timezone('utc'::text, now()),
        is_billable = false,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'queue_number', v_entry.queue_number,
        'status', 'completed',
        'is_billable', false,
        'platform_fee_inr', 0.00,
        'already_completed', false
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.generate_monthly_fee_record(
    p_shop_id UUID, 
    p_month TEXT
)
RETURNS UUID AS $$
BEGIN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.process_fee_payment(
    p_fee_record_id UUID,
    p_payment_method TEXT DEFAULT 'UPI',
    p_transaction_ref TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
BEGIN
    RETURN jsonb_build_object(
        'success', true,
        'message', 'Platform fee is ₹0. No fee payment is required.',
        'status', 'zero_fee'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.dispute_fee_record(
    p_fee_record_id UUID,
    p_reason TEXT
)
RETURNS JSONB AS $$
BEGIN
    RETURN jsonb_build_object(
        'success', true,
        'message', 'Platform fee system is deactivated. No fees to dispute.'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.admin_adjust_fee_record(
    p_fee_record_id UUID,
    p_new_status fee_status,
    p_adjusted_amount NUMERIC(10, 2),
    p_admin_note TEXT
)
RETURNS JSONB AS $$
BEGIN
    RETURN jsonb_build_object(
        'success', true,
        'message', 'Platform fee system is deactivated.'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

ALTER TABLE public.fee_records ALTER COLUMN rate_per_service SET DEFAULT 0.00;

DO $$
BEGIN
    -- Only run legacy zero-fee cleanup if Stage L (platform_settings) has not been applied yet
    IF to_regclass('public.platform_settings') IS NULL THEN
        UPDATE public.fee_records
        SET amount = 0.00,
            rate_per_service = 0.00,
            status = 'waived',
            updated_at = timezone('utc'::text, now())
        WHERE status IN ('pending', 'disputed');

        UPDATE public.queue_entries
        SET is_billable = false
        WHERE is_billable = true;

        DELETE FROM public.notifications
        WHERE type = 'billing' OR title ILIKE '%fee%' OR message ILIKE '%billable%' OR message ILIKE '%platform fee%';
    END IF;
END $$;

-- ============================================================================
-- SECTION 6.6: QUEUE AGGREGATES, MULTI-BARBER WAIT TIME & SECURITY HARDENING (Migration 20261024000002)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_shops_queue_summary()
RETURNS TABLE (
    shop_id UUID,
    waiting_count BIGINT,
    in_service_count BIGINT,
    active_barbers_count BIGINT,
    estimated_wait_minutes BIGINT
) AS $$
BEGIN
    RETURN QUERY
    WITH active_barbers_per_shop AS (
        SELECT b.shop_id AS b_shop_id, COUNT(b.id)::BIGINT AS barber_count
        FROM public.barbers b
        WHERE b.is_active = true
        GROUP BY b.shop_id
    ),
    queue_counts AS (
        SELECT 
            qe.shop_id AS q_shop_id,
            COUNT(CASE WHEN qe.status = 'waiting' THEN 1 END)::BIGINT AS waiting_cnt,
            COUNT(CASE WHEN qe.status = 'in_service' THEN 1 END)::BIGINT AS in_service_cnt,
            COALESCE(SUM(s.avg_minutes), 0)::BIGINT AS total_duration
        FROM public.queue_entries qe
        JOIN public.services s ON qe.service_id = s.id
        WHERE qe.status IN ('waiting', 'in_service')
        GROUP BY qe.shop_id
    )
    SELECT 
        sh.id AS shop_id,
        COALESCE(qc.waiting_cnt, 0)::BIGINT AS waiting_count,
        COALESCE(qc.in_service_cnt, 0)::BIGINT AS in_service_count,
        GREATEST(COALESCE(ab.barber_count, 1), 1)::BIGINT AS active_barbers_count,
        (CEIL(COALESCE(qc.total_duration, 0)::NUMERIC / GREATEST(COALESCE(ab.barber_count, 1), 1)))::BIGINT AS estimated_wait_minutes
    FROM public.shops sh
    LEFT JOIN queue_counts qc ON sh.id = qc.q_shop_id
    LEFT JOIN active_barbers_per_shop ab ON sh.id = ab.b_shop_id
    WHERE sh.status = 'approved';
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.get_shops_queue_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shops_queue_summary() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_estimated_wait_time(target_queue_entry_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_shop_id UUID;
    v_created_at TIMESTAMPTZ;
    v_status queue_status;
    v_active_barbers INTEGER := 1;
    v_total_wait_minutes INTEGER := 0;
    v_people_ahead INTEGER := 0;
    v_estimated_minutes INTEGER := 0;
BEGIN
    SELECT shop_id, created_at, status
    INTO v_shop_id, v_created_at, v_status
    FROM public.queue_entries
    WHERE id = target_queue_entry_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'estimated_minutes', 0,
            'people_ahead', 0,
            'status', 'not_found',
            'is_estimate', true
        );
    END IF;

    IF v_status != 'waiting' THEN
        RETURN jsonb_build_object(
            'estimated_minutes', 0,
            'people_ahead', 0,
            'status', v_status,
            'is_estimate', true
        );
    END IF;

    SELECT GREATEST(COUNT(*), 1)
    INTO v_active_barbers
    FROM public.barbers
    WHERE shop_id = v_shop_id AND is_active = true;

    SELECT 
        COALESCE(SUM(s.avg_minutes), 0),
        COUNT(qe.id)
    INTO v_total_wait_minutes, v_people_ahead
    FROM public.queue_entries qe
    JOIN public.services s ON qe.service_id = s.id
    WHERE qe.shop_id = v_shop_id
      AND (
          (qe.status = 'waiting' AND qe.created_at < v_created_at)
          OR (qe.status = 'in_service')
      );

    v_estimated_minutes := CEIL(v_total_wait_minutes::NUMERIC / v_active_barbers);

    RETURN jsonb_build_object(
        'estimated_minutes', v_estimated_minutes,
        'people_ahead', v_people_ahead,
        'active_barbers', v_active_barbers,
        'status', 'waiting',
        'is_estimate', true,
        'disclaimer', 'Estimated wait time is dynamically calculated based on queue progress and active barbers.'
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.get_estimated_wait_time(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_estimated_wait_time(UUID) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.verify_qr_checkin(
    p_entry_id UUID,
    p_qr_token TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_is_staff BOOLEAN;
    v_is_owner BOOLEAN;
    v_is_admin BOOLEAN;
    v_token_clean TEXT;
    v_json_payload JSONB;
    v_token_matched BOOLEAN := false;
BEGIN
    SELECT * INTO v_entry
    FROM public.queue_entries
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue entry ticket not found.';
    END IF;

    v_is_admin := public.is_admin();
    v_is_staff := public.is_shop_staff(v_entry.shop_id);
    v_is_owner := public.is_shop_owner(v_entry.shop_id);

    IF NOT (v_is_admin OR v_is_staff OR v_is_owner) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop staff, shop owners, or platform administrators can verify arrival check-in.';
    END IF;

    IF v_entry.checked_in_at IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', true,
            'entry_id', p_entry_id,
            'queue_number', v_entry.queue_number,
            'checked_in_at', v_entry.checked_in_at,
            'already_checked_in', true
        );
    END IF;

    IF v_entry.status != 'waiting' THEN
        RAISE EXCEPTION 'This queue ticket cannot be checked in because it is no longer in waiting status.';
    END IF;

    v_token_clean := TRIM(p_qr_token);

    IF v_token_clean LIKE '{%' THEN
        BEGIN
            v_json_payload := v_token_clean::jsonb;
            IF (v_json_payload->>'platform') = 'QuickCut'
               AND (v_json_payload->>'entryId') = v_entry.id::text
               AND (v_json_payload->>'shopId') = v_entry.shop_id::text
               AND (v_json_payload->>'token') = v_entry.qr_code_token::text
            THEN
                v_token_matched := true;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_token_matched := false;
        END;
    END IF;

    IF NOT v_token_matched THEN
        IF v_entry.qr_code_token::text = v_token_clean THEN
            v_token_matched := true;
        END IF;
    END IF;

    IF NOT v_token_matched THEN
        RAISE EXCEPTION 'Invalid check-in QR code or token. Cryptographic QR proof of arrival required.';
    END IF;

    UPDATE public.queue_entries
    SET checked_in_at = timezone('utc'::text, now()),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'queue_number', v_entry.queue_number,
        'checked_in_at', timezone('utc'::text, now()),
        'already_checked_in', false
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.verify_qr_checkin(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_qr_checkin(UUID, TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.start_service_atomic(
    p_entry_id UUID,
    p_barber_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_shop_id UUID;
    v_existing_active_count INTEGER := 0;
    v_barber_count INTEGER := 0;
BEGIN
    SELECT * INTO v_entry
    FROM public.queue_entries
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue entry not found.';
    END IF;

    v_shop_id := v_entry.shop_id;

    IF NOT (public.is_admin() OR public.is_shop_staff(v_shop_id) OR public.is_shop_owner(v_shop_id)) THEN
        RAISE EXCEPTION 'Unauthorized to start service for this shop.';
    END IF;

    IF v_entry.status != 'waiting' THEN
        RAISE EXCEPTION 'Cannot start service: Ticket #% is already "%".', v_entry.queue_number, v_entry.status;
    END IF;

    SELECT COUNT(*) INTO v_barber_count FROM public.barbers WHERE shop_id = v_shop_id AND is_active = true;

    IF p_barber_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.barbers 
            WHERE id = p_barber_id AND shop_id = v_shop_id AND is_active = true
        ) THEN
            RAISE EXCEPTION 'Selected barber does not belong to this shop or is inactive.';
        END IF;

        SELECT COUNT(*) INTO v_existing_active_count
        FROM public.queue_entries
        WHERE shop_id = v_shop_id
          AND barber_id = p_barber_id
          AND status = 'in_service';
        
        IF v_existing_active_count > 0 THEN
            RAISE EXCEPTION 'This barber already has an active client in service.';
        END IF;
    ELSE
        SELECT COUNT(*) INTO v_existing_active_count
        FROM public.queue_entries
        WHERE shop_id = v_shop_id
          AND status = 'in_service';

        IF v_existing_active_count >= GREATEST(v_barber_count, 1) THEN
            RAISE EXCEPTION 'All chairs in this shop are currently occupied with active clients.';
        END IF;
    END IF;

    UPDATE public.queue_entries
    SET status = 'in_service',
        called_at = timezone('utc'::text, now()),
        barber_id = COALESCE(p_barber_id, barber_id),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'status', 'in_service',
        'queue_number', v_entry.queue_number
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.start_service_atomic(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_service_atomic(UUID, UUID) TO authenticated, service_role;

DROP POLICY IF EXISTS "audit_logs_insert_policy" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_policy" ON public.audit_logs
FOR INSERT WITH CHECK (
    public.is_admin()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_shop_status ON public.support_tickets(shop_id, status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created ON public.audit_logs(action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_queue_entries_wait_calc ON public.queue_entries(shop_id, status, created_at);

-- ============================================================================
-- SECTION 6.7: QR HARDENING, QUEUE JOIN DEFENSE-IN-DEPTH & PRIVACY ISOLATION
-- (Migration 20261024000003)
-- ============================================================================

-- 1. SEC-09: Defense-in-Depth Validation in join_queue() RPC
CREATE OR REPLACE FUNCTION public.join_queue(
    p_shop_id UUID,
    p_service_id UUID,
    p_barber_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_new_id UUID;
    v_queue_number INTEGER;
    v_qr_token UUID;
    v_shop_status shop_status;
    v_is_paused BOOLEAN;
    v_shop_tz TEXT;
BEGIN
    -- 1a. Authentication validation
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentication required to join queue.';
    END IF;

    -- 1b. Customer profile existence check
    IF NOT EXISTS (
        SELECT 1 FROM public.profiles WHERE id = auth.uid()
    ) THEN
        RAISE EXCEPTION 'Customer profile does not exist. Please complete profile setup.';
    END IF;

    -- 1c. Shop existence, approval status & queue paused state
    SELECT status, is_queue_paused, COALESCE(timezone, 'Asia/Kolkata')
    INTO v_shop_status, v_is_paused, v_shop_tz
    FROM public.shops
    WHERE id = p_shop_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Target barber shop does not exist.';
    END IF;

    IF v_shop_status != 'approved' THEN
        RAISE EXCEPTION 'Cannot join queue: Barber shop is not active or approved.';
    END IF;

    IF v_is_paused THEN
        RAISE EXCEPTION 'This barber shop has temporarily paused incoming queue entries.';
    END IF;

    -- 1d. Service belongs to selected shop and is active
    IF NOT EXISTS (
        SELECT 1 FROM public.services 
        WHERE id = p_service_id AND shop_id = p_shop_id AND is_active = true
    ) THEN
        RAISE EXCEPTION 'Selected service does not belong to this shop or is inactive.';
    END IF;

    -- 1e. Barber belongs to selected shop and is active (if specified)
    IF p_barber_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.barbers 
        WHERE id = p_barber_id AND shop_id = p_shop_id AND is_active = true
    ) THEN
        RAISE EXCEPTION 'Selected barber does not belong to this shop or is inactive.';
    END IF;

    -- 1f. Invariant: Only ONE active ticket per customer globally
    IF EXISTS (
        SELECT 1 FROM public.queue_entries
        WHERE customer_id = auth.uid()
          AND status IN ('waiting', 'in_service')
    ) THEN
        RAISE EXCEPTION 'Customer already holds an active queue ticket across the platform.';
    END IF;

    -- 1g. Atomic insert (queue number and QR token generated by server)
    INSERT INTO public.queue_entries (
        shop_id,
        customer_id,
        service_id,
        barber_id,
        is_walkin,
        status
    )
    VALUES (
        p_shop_id,
        auth.uid(),
        p_service_id,
        p_barber_id,
        false,
        'waiting'
    )
    RETURNING id, queue_number, qr_code_token INTO v_new_id, v_queue_number, v_qr_token;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', v_new_id,
        'queue_number', v_queue_number,
        'qr_token', v_qr_token
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.join_queue(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_queue(UUID, UUID, UUID) TO authenticated, service_role;

-- 2. SEC-08: Cryptographic QR Check-in Hardening (verify_qr_checkin)
CREATE OR REPLACE FUNCTION public.verify_qr_checkin(
    p_entry_id UUID,
    p_qr_token TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_shop_tz TEXT;
    v_current_local_date DATE;
    v_is_staff BOOLEAN;
    v_is_owner BOOLEAN;
    v_is_admin BOOLEAN;
    v_token_clean TEXT;
    v_json_payload JSONB;
    v_token_matched BOOLEAN := false;
BEGIN
    SELECT * INTO v_entry
    FROM public.queue_entries
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue entry ticket not found.';
    END IF;

    -- Fetch shop timezone and local calendar date
    SELECT COALESCE(timezone, 'Asia/Kolkata') INTO v_shop_tz
    FROM public.shops WHERE id = v_entry.shop_id;
    v_current_local_date := (timezone(v_shop_tz, now()))::DATE;

    -- Caller authorization check
    v_is_admin := public.is_admin();
    v_is_staff := public.is_shop_staff(v_entry.shop_id);
    v_is_owner := public.is_shop_owner(v_entry.shop_id);

    IF NOT (v_is_admin OR v_is_staff OR v_is_owner) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop staff, shop owners, or platform administrators can verify arrival check-in.';
    END IF;

    -- Expiration check: Ticket must be for current local date and within 24 hours
    IF v_entry.queue_date < v_current_local_date OR v_entry.created_at < (now() - INTERVAL '24 hours') THEN
        RAISE EXCEPTION 'This check-in QR code has expired and cannot be used.';
    END IF;

    -- Idempotent check: If already checked in, return success safely
    IF v_entry.checked_in_at IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', true,
            'entry_id', p_entry_id,
            'queue_number', v_entry.queue_number,
            'checked_in_at', v_entry.checked_in_at,
            'already_checked_in', true
        );
    END IF;

    -- Status guard: Entry must be in waiting status
    IF v_entry.status != 'waiting' THEN
        RAISE EXCEPTION 'This queue ticket cannot be checked in because it is no longer in waiting status.';
    END IF;

    v_token_clean := TRIM(p_qr_token);
    IF v_token_clean = '' THEN
        RAISE EXCEPTION 'Check-in token cannot be empty.';
    END IF;

    -- Cryptographic QR verification:
    -- Check if token is JSON payload from generateQueueQRPayload
    IF v_token_clean LIKE '{%' THEN
        BEGIN
            v_json_payload := v_token_clean::jsonb;
            IF (v_json_payload->>'platform') = 'QuickCut'
               AND (v_json_payload->>'entryId') = v_entry.id::text
               AND (v_json_payload->>'shopId') = v_entry.shop_id::text
               AND (v_json_payload->>'token') = v_entry.qr_code_token::text
            THEN
                v_token_matched := true;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_token_matched := false;
        END;
    END IF;

    -- Check direct cryptographic random token match (UUID)
    IF NOT v_token_matched THEN
        IF v_entry.qr_code_token::text = v_token_clean THEN
            v_token_matched := true;
        END IF;
    END IF;

    -- Strictly reject queue number, partial match, or shop ID as proof of authenticity
    IF NOT v_token_matched THEN
        RAISE EXCEPTION 'Invalid check-in QR code or token. Cryptographic QR proof of arrival required.';
    END IF;

    -- Record verified arrival check-in using trusted server database time
    UPDATE public.queue_entries
    SET checked_in_at = timezone('utc'::text, now()),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'queue_number', v_entry.queue_number,
        'checked_in_at', timezone('utc'::text, now()),
        'already_checked_in', false
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.verify_qr_checkin(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_qr_checkin(UUID, TEXT) TO authenticated, service_role;

-- 3. SEC-10: Complete Customer Data Isolation (queue_entries_select_policy)
DROP POLICY IF EXISTS "queue_entries_select_policy" ON public.queue_entries;
CREATE POLICY "queue_entries_select_policy" ON public.queue_entries
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR customer_id = auth.uid()
);

-- 4. SEC-11: Multi-Barber Waiting Time Calculation Enhancement (Discrete Multi-Server Simulation)
CREATE OR REPLACE FUNCTION public.get_estimated_wait_time(target_queue_entry_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_shop_id UUID;
    v_target_barber_id UUID;
    v_created_at TIMESTAMPTZ;
    v_status queue_status;
    v_active_barber_count INTEGER := 0;
    v_people_ahead INTEGER := 0;
    v_estimated_minutes INTEGER := 0;
    
    -- Discrete server channel arrays
    v_barber_ids UUID[];
    v_timelines INTEGER[];
    v_num_channels INTEGER := 0;
    
    v_rec RECORD;
    v_rem INTEGER;
    v_idx INTEGER;
    v_min_idx INTEGER;
    v_min_val INTEGER;
    v_target_channel_found BOOLEAN := false;
BEGIN
    -- 1. Load target queue entry
    SELECT shop_id, barber_id, created_at, status
    INTO v_shop_id, v_target_barber_id, v_created_at, v_status
    FROM public.queue_entries
    WHERE id = target_queue_entry_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'estimated_minutes', 0,
            'people_ahead', 0,
            'active_barbers', 0,
            'status', 'not_found',
            'is_estimate', true,
            'disclaimer', 'Queue entry not found.'
        );
    END IF;

    IF v_status != 'waiting' THEN
        RETURN jsonb_build_object(
            'estimated_minutes', 0,
            'people_ahead', 0,
            'active_barbers', 0,
            'status', v_status,
            'is_estimate', true,
            'disclaimer', 'Entry is no longer waiting in line.'
        );
    END IF;

    -- 2. Fetch active barbers for this shop
    SELECT array_agg(id)
    INTO v_barber_ids
    FROM public.barbers
    WHERE shop_id = v_shop_id AND is_active = true;

    v_num_channels := COALESCE(array_length(v_barber_ids, 1), 0);
    v_active_barber_count := v_num_channels;

    -- Edge case: Zero active barbers
    IF v_active_barber_count = 0 THEN
        SELECT COUNT(*)
        INTO v_people_ahead
        FROM public.queue_entries
        WHERE shop_id = v_shop_id
          AND status = 'waiting'
          AND (created_at < v_created_at OR (created_at = v_created_at AND id < target_queue_entry_id));

        RETURN jsonb_build_object(
            'estimated_minutes', -1,
            'people_ahead', v_people_ahead,
            'active_barbers', 0,
            'status', 'no_active_barbers',
            'is_estimate', true,
            'disclaimer', 'No active barbers are currently available at this shop.'
        );
    END IF;

    -- 3. Initialize server channel timelines to 0 minutes
    FOR i IN 1..v_num_channels LOOP
        v_timelines[i] := 0;
    END LOOP;

    -- 4. Step 1: Initialize barber availability from active in-service entries
    FOR v_rec IN
        SELECT 
            qe.id,
            qe.barber_id,
            qe.called_at,
            qe.created_at,
            COALESCE(s.avg_minutes, 20) AS avg_duration
        FROM public.queue_entries qe
        LEFT JOIN public.services s ON qe.service_id = s.id
        WHERE qe.shop_id = v_shop_id
          AND qe.status = 'in_service'
    LOOP
        v_rem := GREATEST(1, v_rec.avg_duration - FLOOR(GREATEST(0, EXTRACT(EPOCH FROM (now() - COALESCE(v_rec.called_at, v_rec.created_at))) / 60))::INTEGER);

        v_idx := 0;
        IF v_rec.barber_id IS NOT NULL THEN
            FOR i IN 1..v_num_channels LOOP
                IF v_barber_ids[i] = v_rec.barber_id THEN
                    v_idx := i;
                    EXIT;
                END IF;
            END LOOP;
        END IF;

        IF v_idx > 0 THEN
            v_timelines[v_idx] := v_timelines[v_idx] + v_rem;
        ELSE
            v_min_idx := 1;
            v_min_val := v_timelines[1];
            FOR i IN 2..v_num_channels LOOP
                IF v_timelines[i] < v_min_val THEN
                    v_min_val := v_timelines[i];
                    v_min_idx := i;
                END IF;
            END LOOP;
            v_timelines[v_min_idx] := v_timelines[v_min_idx] + v_rem;
        END IF;
    END LOOP;

    -- 5. Step 2: Process waiting entries ahead in deterministic FIFO order
    FOR v_rec IN
        SELECT 
            qe.id,
            qe.barber_id,
            qe.queue_number,
            qe.created_at,
            COALESCE(s.avg_minutes, 20) AS avg_duration
        FROM public.queue_entries qe
        LEFT JOIN public.services s ON qe.service_id = s.id
        WHERE qe.shop_id = v_shop_id
          AND qe.status = 'waiting'
          AND (qe.created_at < v_created_at OR (qe.created_at = v_created_at AND qe.id < target_queue_entry_id))
        ORDER BY qe.created_at ASC, qe.queue_number ASC, qe.id ASC
    LOOP
        v_people_ahead := v_people_ahead + 1;

        v_idx := 0;
        IF v_rec.barber_id IS NOT NULL THEN
            FOR i IN 1..v_num_channels LOOP
                IF v_barber_ids[i] = v_rec.barber_id THEN
                    v_idx := i;
                    EXIT;
                END IF;
            END LOOP;
        END IF;

        IF v_idx > 0 THEN
            v_timelines[v_idx] := v_timelines[v_idx] + v_rec.avg_duration;
        ELSE
            v_min_idx := 1;
            v_min_val := v_timelines[1];
            FOR i IN 2..v_num_channels LOOP
                IF v_timelines[i] < v_min_val THEN
                    v_min_val := v_timelines[i];
                    v_min_idx := i;
                END IF;
            END LOOP;
            v_timelines[v_min_idx] := v_timelines[v_min_idx] + v_rec.avg_duration;
        END IF;
    END LOOP;

    -- 6. Step 3: Determine target wait time
    IF v_target_barber_id IS NOT NULL THEN
        FOR i IN 1..v_num_channels LOOP
            IF v_barber_ids[i] = v_target_barber_id THEN
                v_estimated_minutes := v_timelines[i];
                v_target_channel_found := true;
                EXIT;
            END IF;
        END LOOP;
        
        IF NOT v_target_channel_found THEN
            v_min_val := v_timelines[1];
            FOR i IN 2..v_num_channels LOOP
                IF v_timelines[i] < v_min_val THEN
                    v_min_val := v_timelines[i];
                END IF;
            END LOOP;
            v_estimated_minutes := v_min_val;
        END IF;
    ELSE
        v_min_val := v_timelines[1];
        FOR i IN 2..v_num_channels LOOP
            IF v_timelines[i] < v_min_val THEN
                v_min_val := v_timelines[i];
            END IF;
        END LOOP;
        v_estimated_minutes := v_min_val;
    END IF;

    RETURN jsonb_build_object(
        'estimated_minutes', GREATEST(0, v_estimated_minutes),
        'people_ahead', v_people_ahead,
        'active_barbers', v_active_barber_count,
        'status', 'waiting',
        'is_estimate', true,
        'disclaimer', 'Estimated wait is approximate and dynamically calculated based on queue progress and active barbers.'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.get_estimated_wait_time(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_estimated_wait_time(UUID) TO anon, authenticated, service_role;

-- ============================================================================
-- SECTION 6.8: CUSTOMER PAYMENTS SUPPORT & STAFF AUDIT HARDENING
-- (Migration 20261024000004)
-- ============================================================================

ALTER TABLE public.payments
ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS queue_entry_id UUID REFERENCES public.queue_entries(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_payments_customer ON public.payments(customer_id);
CREATE INDEX IF NOT EXISTS idx_payments_queue_entry ON public.payments(queue_entry_id);

DROP POLICY IF EXISTS "payments_select_policy" ON public.payments;
CREATE POLICY "payments_select_policy" ON public.payments
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR customer_id = auth.uid()
);

CREATE OR REPLACE FUNCTION public.log_staff_audit_event(
    p_action TEXT,
    p_entity_id TEXT,
    p_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID;
    v_is_staff BOOLEAN := false;
    v_is_owner BOOLEAN := false;
    v_is_admin BOOLEAN := false;
    v_shop_id UUID;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required for audit logging.';
    END IF;

    v_is_admin := public.is_admin();

    -- Verify caller is authorized staff or owner for the target queue entry or shop
    IF NOT v_is_admin THEN
        BEGIN
            SELECT shop_id INTO v_shop_id
            FROM public.queue_entries
            WHERE id = p_entity_id::uuid;

            IF FOUND THEN
                v_is_staff := public.is_shop_staff(v_shop_id);
                v_is_owner := public.is_shop_owner(v_shop_id);
            ELSE
                -- Check if entity_id is directly a shop_id
                v_is_staff := public.is_shop_staff(p_entity_id::uuid);
                v_is_owner := public.is_shop_owner(p_entity_id::uuid);
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_is_staff := false;
            v_is_owner := false;
        END;

        IF NOT (v_is_staff OR v_is_owner) THEN
            RAISE EXCEPTION 'Unauthorized: Caller is not staff or owner for this entity.';
        END IF;
    END IF;

    INSERT INTO public.audit_logs (
        user_id,
        action,
        entity_type,
        entity_id,
        payload,
        created_at
    )
    VALUES (
        v_user_id,
        p_action,
        'queue_entries',
        p_entity_id,
        p_payload,
        timezone('utc'::text, now())
    );

    RETURN jsonb_build_object('success', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.log_staff_audit_event(TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_staff_audit_event(TEXT, TEXT, JSONB) TO authenticated, service_role;

DROP POLICY IF EXISTS "audit_logs_insert_policy" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_policy" ON public.audit_logs
FOR INSERT WITH CHECK (
    public.is_admin()
    OR (
        user_id = auth.uid()
        AND EXISTS (
            SELECT 1 FROM public.queue_entries qe
            WHERE qe.id::text = audit_logs.entity_id
              AND (public.is_shop_staff(qe.shop_id) OR public.is_shop_owner(qe.shop_id))
        )
    )
);

-- ============================================================================
-- SECTION 6.9: QR ERROR SANITIZATION & STORAGE BUCKET SECURITY
-- (Migration 20261024000005)
-- ============================================================================

-- 1. SEC-15 / Phase D: Sanitized verify_qr_checkin() RPC (No Customer Self-Check-in)
CREATE OR REPLACE FUNCTION public.verify_qr_checkin(
    p_entry_id UUID,
    p_qr_token TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_shop_tz TEXT;
    v_current_local_date DATE;
    v_is_staff BOOLEAN;
    v_is_owner BOOLEAN;
    v_is_admin BOOLEAN;
    v_is_service_role BOOLEAN;
    v_token_clean TEXT;
    v_json_payload JSONB;
    v_token_matched BOOLEAN := false;
BEGIN
    SELECT * INTO v_entry
    FROM public.queue_entries
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue entry ticket not found.';
    END IF;

    -- Fetch shop timezone and local calendar date
    SELECT COALESCE(timezone, 'Asia/Kolkata') INTO v_shop_tz
    FROM public.shops WHERE id = v_entry.shop_id;
    v_current_local_date := (timezone(v_shop_tz, now()))::DATE;

    -- Strict Authorisation Model:
    -- ONLY authorized shop staff, verified shop owner, platform administrator,
    -- or trusted service role may perform check-in.
    -- Customers (including the ticket holder) are NEVER authorized to verify themselves.
    v_is_service_role := (COALESCE(auth.role(), '') = 'service_role');
    v_is_admin := public.is_admin();
    v_is_staff := public.is_shop_staff(v_entry.shop_id);
    v_is_owner := public.is_shop_owner(v_entry.shop_id);

    IF NOT (v_is_service_role OR v_is_admin OR v_is_staff OR v_is_owner) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop staff, shop owners, or platform administrators can verify arrival check-in.';
    END IF;

    -- Expiration check: Ticket must be for current local date and within 24 hours
    IF v_entry.queue_date < v_current_local_date OR v_entry.created_at < (now() - INTERVAL '24 hours') THEN
        RAISE EXCEPTION 'This check-in QR code has expired and cannot be used.';
    END IF;

    -- Idempotent check: If already checked in, return success safely
    IF v_entry.checked_in_at IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', true,
            'entry_id', p_entry_id,
            'queue_number', v_entry.queue_number,
            'checked_in_at', v_entry.checked_in_at,
            'already_checked_in', true
        );
    END IF;

    -- Status guard: Entry must be in waiting status
    IF v_entry.status != 'waiting' THEN
        RAISE EXCEPTION 'This queue ticket cannot be checked in because it is no longer in waiting status.';
    END IF;

    v_token_clean := TRIM(p_qr_token);
    IF v_token_clean = '' THEN
        RAISE EXCEPTION 'Check-in token cannot be empty.';
    END IF;

    -- Cryptographic QR verification:
    -- Check if token is JSON payload from generateQueueQRPayload
    IF v_token_clean LIKE '{%' THEN
        BEGIN
            v_json_payload := v_token_clean::jsonb;
            IF (v_json_payload->>'platform') = 'QuickCut'
               AND (v_json_payload->>'entryId') = v_entry.id::text
               AND (v_json_payload->>'shopId') = v_entry.shop_id::text
               AND (v_json_payload->>'token') = v_entry.qr_code_token::text
            THEN
                v_token_matched := true;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_token_matched := false;
        END;
    END IF;

    -- Check direct cryptographic random token match (UUID)
    IF NOT v_token_matched THEN
        IF v_entry.qr_code_token::text = v_token_clean THEN
            v_token_matched := true;
        END IF;
    END IF;

    -- Strictly reject queue number, partial match, or shop ID as proof of authenticity
    IF NOT v_token_matched THEN
        RAISE EXCEPTION 'Invalid check-in QR code or token. Cryptographic QR proof of arrival required.';
    END IF;

    -- Record verified arrival check-in using trusted server database time
    UPDATE public.queue_entries
    SET checked_in_at = timezone('utc'::text, now()),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'queue_number', v_entry.queue_number,
        'checked_in_at', timezone('utc'::text, now()),
        'already_checked_in', false
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.verify_qr_checkin(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_qr_checkin(UUID, TEXT) TO authenticated, service_role;

-- 2. SEC-16: Storage Bucket Security & RLS Policies
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN

        INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
        VALUES (
            'avatars',
            'avatars',
            true,
            5242880,
            ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
        )
        ON CONFLICT (id) DO UPDATE SET
            public = true,
            file_size_limit = 5242880,
            allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

        INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
        VALUES (
            'shop-assets',
            'shop-assets',
            true,
            5242880,
            ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
        )
        ON CONFLICT (id) DO UPDATE SET
            public = true,
            file_size_limit = 5242880,
            allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

        DROP POLICY IF EXISTS "avatars_public_select_policy" ON storage.objects;
        CREATE POLICY "avatars_public_select_policy" ON storage.objects
        FOR SELECT USING (bucket_id = 'avatars');

        DROP POLICY IF EXISTS "avatars_user_insert_policy" ON storage.objects;
        CREATE POLICY "avatars_user_insert_policy" ON storage.objects
        FOR INSERT WITH CHECK (
            bucket_id = 'avatars'
            AND (
                public.is_admin()
                OR (auth.uid() IS NOT NULL AND (storage.foldername(name))[1] = auth.uid()::text)
            )
        );

        DROP POLICY IF EXISTS "avatars_user_update_policy" ON storage.objects;
        CREATE POLICY "avatars_user_update_policy" ON storage.objects
        FOR UPDATE USING (
            bucket_id = 'avatars'
            AND (
                public.is_admin()
                OR (auth.uid() IS NOT NULL AND (storage.foldername(name))[1] = auth.uid()::text)
            )
        );

        DROP POLICY IF EXISTS "avatars_user_delete_policy" ON storage.objects;
        CREATE POLICY "avatars_user_delete_policy" ON storage.objects
        FOR DELETE USING (
            bucket_id = 'avatars'
            AND (
                public.is_admin()
                OR (auth.uid() IS NOT NULL AND (storage.foldername(name))[1] = auth.uid()::text)
            )
        );

        DROP POLICY IF EXISTS "shop_assets_public_select_policy" ON storage.objects;
        CREATE POLICY "shop_assets_public_select_policy" ON storage.objects
        FOR SELECT USING (bucket_id = 'shop-assets');

        DROP POLICY IF EXISTS "shop_assets_owner_insert_policy" ON storage.objects;
        CREATE POLICY "shop_assets_owner_insert_policy" ON storage.objects
        FOR INSERT WITH CHECK (
            bucket_id = 'shop-assets'
            AND (
                public.is_admin()
                OR (
                    auth.uid() IS NOT NULL
                    AND EXISTS (
                        SELECT 1 FROM public.shops
                        WHERE id::text = (storage.foldername(name))[1]
                          AND owner_id = auth.uid()
                    )
                )
            )
        );

        DROP POLICY IF EXISTS "shop_assets_owner_update_policy" ON storage.objects;
        CREATE POLICY "shop_assets_owner_update_policy" ON storage.objects
        FOR UPDATE USING (
            bucket_id = 'shop-assets'
            AND (
                public.is_admin()
                OR (
                    auth.uid() IS NOT NULL
                    AND EXISTS (
                        SELECT 1 FROM public.shops
                        WHERE id::text = (storage.foldername(name))[1]
                          AND owner_id = auth.uid()
                    )
                )
            )
        );

        DROP POLICY IF EXISTS "shop_assets_owner_delete_policy" ON storage.objects;
        CREATE POLICY "shop_assets_owner_delete_policy" ON storage.objects
        FOR DELETE USING (
            bucket_id = 'shop-assets'
            AND (
                public.is_admin()
                OR (
                    auth.uid() IS NOT NULL
                    AND EXISTS (
                        SELECT 1 FROM public.shops
                        WHERE id::text = (storage.foldername(name))[1]
                          AND owner_id = auth.uid()
                    )
                )
            )
        );

    END IF;
END $$;

-- ============================================================================
-- Stage H (20261024000007): Prevent Customer Self-Check-in & Discrete Multi-Server Sim
-- ============================================================================

CREATE OR REPLACE FUNCTION public.verify_qr_checkin(
    p_entry_id UUID,
    p_qr_token TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_shop_tz TEXT;
    v_current_local_date DATE;
    v_is_staff BOOLEAN;
    v_is_owner BOOLEAN;
    v_is_admin BOOLEAN;
    v_is_service_role BOOLEAN;
    v_token_clean TEXT;
    v_json_payload JSONB;
    v_token_matched BOOLEAN := false;
BEGIN
    SELECT * INTO v_entry
    FROM public.queue_entries
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue entry ticket not found.';
    END IF;

    SELECT COALESCE(timezone, 'Asia/Kolkata') INTO v_shop_tz
    FROM public.shops WHERE id = v_entry.shop_id;
    v_current_local_date := (timezone(v_shop_tz, now()))::DATE;

    v_is_service_role := (COALESCE(auth.role(), '') = 'service_role');
    v_is_admin := public.is_admin();
    v_is_staff := public.is_shop_staff(v_entry.shop_id);
    v_is_owner := public.is_shop_owner(v_entry.shop_id);

    IF NOT (v_is_service_role OR v_is_admin OR v_is_staff OR v_is_owner) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop staff, shop owners, or platform administrators can verify arrival check-in.';
    END IF;

    IF v_entry.queue_date < v_current_local_date OR v_entry.created_at < (now() - INTERVAL '24 hours') THEN
        RAISE EXCEPTION 'This check-in QR code has expired and cannot be used.';
    END IF;

    IF v_entry.checked_in_at IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', true,
            'entry_id', p_entry_id,
            'queue_number', v_entry.queue_number,
            'checked_in_at', v_entry.checked_in_at,
            'already_checked_in', true
        );
    END IF;

    IF v_entry.status != 'waiting' THEN
        RAISE EXCEPTION 'This queue ticket cannot be checked in because it is no longer in waiting status.';
    END IF;

    v_token_clean := TRIM(p_qr_token);
    IF v_token_clean = '' THEN
        RAISE EXCEPTION 'Check-in token cannot be empty.';
    END IF;

    IF v_token_clean LIKE '{%' THEN
        BEGIN
            v_json_payload := v_token_clean::jsonb;
            IF (v_json_payload->>'platform') = 'QuickCut'
               AND (v_json_payload->>'entryId') = v_entry.id::text
               AND (v_json_payload->>'shopId') = v_entry.shop_id::text
               AND (v_json_payload->>'token') = v_entry.qr_code_token::text
            THEN
                v_token_matched := true;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_token_matched := false;
        END;
    END IF;

    IF NOT v_token_matched THEN
        IF v_entry.qr_code_token::text = v_token_clean THEN
            v_token_matched := true;
        END IF;
    END IF;

    IF NOT v_token_matched THEN
        RAISE EXCEPTION 'Invalid check-in QR code or token. Cryptographic QR proof of arrival required.';
    END IF;

    UPDATE public.queue_entries
    SET checked_in_at = timezone('utc'::text, now()),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'queue_number', v_entry.queue_number,
        'checked_in_at', timezone('utc'::text, now()),
        'already_checked_in', false
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.get_estimated_wait_time(target_queue_entry_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_shop_id UUID;
    v_target_barber_id UUID;
    v_created_at TIMESTAMPTZ;
    v_status queue_status;
    v_active_barber_count INTEGER := 0;
    v_people_ahead INTEGER := 0;
    v_estimated_minutes INTEGER := 0;
    v_barber_ids UUID[];
    v_timelines INTEGER[];
    v_num_channels INTEGER := 0;
    v_rec RECORD;
    v_rem INTEGER;
    v_idx INTEGER;
    v_min_idx INTEGER;
    v_min_val INTEGER;
    v_target_channel_found BOOLEAN := false;
BEGIN
    SELECT shop_id, barber_id, created_at, status
    INTO v_shop_id, v_target_barber_id, v_created_at, v_status
    FROM public.queue_entries
    WHERE id = target_queue_entry_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'estimated_minutes', 0,
            'people_ahead', 0,
            'active_barbers', 0,
            'status', 'not_found',
            'is_estimate', true,
            'disclaimer', 'Queue entry not found.'
        );
    END IF;

    IF v_status != 'waiting' THEN
        RETURN jsonb_build_object(
            'estimated_minutes', 0,
            'people_ahead', 0,
            'active_barbers', 0,
            'status', v_status,
            'is_estimate', true,
            'disclaimer', 'Entry is no longer waiting in line.'
        );
    END IF;

    SELECT array_agg(id)
    INTO v_barber_ids
    FROM public.barbers
    WHERE shop_id = v_shop_id AND is_active = true;

    v_num_channels := COALESCE(array_length(v_barber_ids, 1), 0);
    v_active_barber_count := v_num_channels;

    IF v_active_barber_count = 0 THEN
        SELECT COUNT(*)
        INTO v_people_ahead
        FROM public.queue_entries
        WHERE shop_id = v_shop_id
          AND status = 'waiting'
          AND (created_at < v_created_at OR (created_at = v_created_at AND id < target_queue_entry_id));

        RETURN jsonb_build_object(
            'estimated_minutes', -1,
            'people_ahead', v_people_ahead,
            'active_barbers', 0,
            'status', 'no_active_barbers',
            'is_estimate', true,
            'disclaimer', 'No active barbers are currently available at this shop.'
        );
    END IF;

    FOR i IN 1..v_num_channels LOOP
        v_timelines[i] := 0;
    END LOOP;

    FOR v_rec IN
        SELECT
            qe.id,
            qe.barber_id,
            qe.called_at,
            qe.created_at,
            COALESCE(s.avg_minutes, 20) AS avg_duration
        FROM public.queue_entries qe
        LEFT JOIN public.services s ON qe.service_id = s.id
        WHERE qe.shop_id = v_shop_id
          AND qe.status = 'in_service'
    LOOP
        v_rem := GREATEST(1, v_rec.avg_duration - FLOOR(GREATEST(0, EXTRACT(EPOCH FROM (now() - COALESCE(v_rec.called_at, v_rec.created_at))) / 60))::INTEGER);
        v_idx := 0;
        IF v_rec.barber_id IS NOT NULL THEN
            FOR i IN 1..v_num_channels LOOP
                IF v_barber_ids[i] = v_rec.barber_id THEN
                    v_idx := i;
                    EXIT;
                END IF;
            END LOOP;
        END IF;

        IF v_idx > 0 THEN
            v_timelines[v_idx] := v_timelines[v_idx] + v_rem;
        ELSE
            v_min_idx := 1;
            v_min_val := v_timelines[1];
            FOR i IN 2..v_num_channels LOOP
                IF v_timelines[i] < v_min_val THEN
                    v_min_val := v_timelines[i];
                    v_min_idx := i;
                END IF;
            END LOOP;
            v_timelines[v_min_idx] := v_timelines[v_min_idx] + v_rem;
        END IF;
    END LOOP;

    FOR v_rec IN
        SELECT
            qe.id,
            qe.barber_id,
            qe.queue_number,
            qe.created_at,
            COALESCE(s.avg_minutes, 20) AS avg_duration
        FROM public.queue_entries qe
        LEFT JOIN public.services s ON qe.service_id = s.id
        WHERE qe.shop_id = v_shop_id
          AND qe.status = 'waiting'
          AND (qe.created_at < v_created_at OR (qe.created_at = v_created_at AND qe.id < target_queue_entry_id))
        ORDER BY qe.created_at ASC, qe.queue_number ASC, qe.id ASC
    LOOP
        v_people_ahead := v_people_ahead + 1;
        v_idx := 0;
        IF v_rec.barber_id IS NOT NULL THEN
            FOR i IN 1..v_num_channels LOOP
                IF v_barber_ids[i] = v_rec.barber_id THEN
                    v_idx := i;
                    EXIT;
                END IF;
            END LOOP;
        END IF;

        IF v_idx > 0 THEN
            v_timelines[v_idx] := v_timelines[v_idx] + v_rec.avg_duration;
        ELSE
            v_min_idx := 1;
            v_min_val := v_timelines[1];
            FOR i IN 2..v_num_channels LOOP
                IF v_timelines[i] < v_min_val THEN
                    v_min_val := v_timelines[i];
                    v_min_idx := i;
                END IF;
            END LOOP;
            v_timelines[v_min_idx] := v_timelines[v_min_idx] + v_rec.avg_duration;
        END IF;
    END LOOP;

    IF v_target_barber_id IS NOT NULL THEN
        FOR i IN 1..v_num_channels LOOP
            IF v_barber_ids[i] = v_target_barber_id THEN
                v_estimated_minutes := v_timelines[i];
                v_target_channel_found := true;
                EXIT;
            END IF;
        END LOOP;

        IF NOT v_target_channel_found THEN
            v_min_val := v_timelines[1];
            FOR i IN 2..v_num_channels LOOP
                IF v_timelines[i] < v_min_val THEN
                    v_min_val := v_timelines[i];
                END IF;
            END LOOP;
            v_estimated_minutes := v_min_val;
        END IF;
    ELSE
        v_min_val := v_timelines[1];
        FOR i IN 2..v_num_channels LOOP
            IF v_timelines[i] < v_min_val THEN
                v_min_val := v_timelines[i];
            END IF;
        END LOOP;
        v_estimated_minutes := v_min_val;
    END IF;

    RETURN jsonb_build_object(
        'estimated_minutes', GREATEST(0, v_estimated_minutes),
        'people_ahead', v_people_ahead,
        'active_barbers', v_active_barber_count,
        'status', 'waiting',
        'is_estimate', true,
        'disclaimer', 'Estimated wait is approximate and dynamically calculated based on queue progress and active barbers.'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ============================================================================
-- Stage I (20261115000001): Referral System and Staff Details
-- ============================================================================

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referral_code TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referred_by_code TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referred_by_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.barbers ADD COLUMN IF NOT EXISTS referral_code TEXT;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS referral_code TEXT;

CREATE TABLE IF NOT EXISTS public.referrals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    referral_code TEXT NOT NULL,
    referrer_type TEXT NOT NULL,
    referrer_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    barber_id UUID REFERENCES public.barbers(id) ON DELETE SET NULL,
    shop_id UUID REFERENCES public.shops(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    customer_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_referrals_code ON public.referrals(referral_code);
CREATE INDEX IF NOT EXISTS idx_referrals_customer ON public.referrals(customer_id);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON public.referrals(referrer_user_id);
CREATE INDEX IF NOT EXISTS idx_referrals_barber ON public.referrals(barber_id);
CREATE INDEX IF NOT EXISTS idx_barbers_code ON public.barbers(referral_code);
CREATE INDEX IF NOT EXISTS idx_shops_code ON public.shops(referral_code);
CREATE INDEX IF NOT EXISTS idx_profiles_code ON public.profiles(referral_code);

UPDATE public.shops
SET referral_code = UPPER(SPLIT_PART(REGEXP_REPLACE(name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) || '2026'
WHERE referral_code IS NULL;

UPDATE public.barbers
SET referral_code = 'STF-' || UPPER(SPLIT_PART(REGEXP_REPLACE(name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1))
WHERE referral_code IS NULL;

UPDATE public.profiles
SET referral_code = CASE
  WHEN role = 'owner' THEN 'OWNER-' || UPPER(SPLIT_PART(REGEXP_REPLACE(full_name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1))
  WHEN role = 'staff' THEN 'STF-' || UPPER(SPLIT_PART(REGEXP_REPLACE(full_name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1))
  ELSE 'CUST-' || UPPER(SUBSTRING(id::text, 1, 6))
END
WHERE referral_code IS NULL;

CREATE OR REPLACE FUNCTION public.validate_referral_code(p_code TEXT)
RETURNS JSONB AS $$
DECLARE
    v_clean_code TEXT;
    v_barber RECORD;
    v_shop RECORD;
    v_profile RECORD;
BEGIN
    IF p_code IS NULL OR TRIM(p_code) = '' THEN
        RETURN jsonb_build_object('valid', false, 'message', 'Empty referral code.');
    END IF;

    v_clean_code := UPPER(TRIM(p_code));

    SELECT b.id as barber_id, b.name as barber_name, b.user_id, s.id as shop_id, s.name as shop_name, b.referral_code
    INTO v_barber
    FROM public.barbers b
    JOIN public.shops s ON s.id = b.shop_id
    WHERE UPPER(COALESCE(b.referral_code, '')) = v_clean_code
       OR UPPER('STF-' || SPLIT_PART(REGEXP_REPLACE(b.name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) = v_clean_code
       OR UPPER(SPLIT_PART(REGEXP_REPLACE(b.name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) = v_clean_code
       OR UPPER(SPLIT_PART(REGEXP_REPLACE(b.name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) || '2026' = v_clean_code
       OR UPPER('BARBER-' || SPLIT_PART(REGEXP_REPLACE(b.name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) = v_clean_code
    LIMIT 1;

    IF v_barber.barber_id IS NOT NULL THEN
        RETURN jsonb_build_object(
            'valid', true,
            'referrer_type', 'staff',
            'referrer_name', v_barber.barber_name,
            'shop_name', v_barber.shop_name,
            'shop_id', v_barber.shop_id,
            'barber_id', v_barber.barber_id,
            'referrer_user_id', v_barber.user_id,
            'referral_code', COALESCE(v_barber.referral_code, v_clean_code)
        );
    END IF;

    SELECT s.id as shop_id, s.name as shop_name, s.owner_id, p.full_name as owner_name, s.referral_code
    INTO v_shop
    FROM public.shops s
    LEFT JOIN public.profiles p ON p.id = s.owner_id
    WHERE UPPER(COALESCE(s.referral_code, '')) = v_clean_code
       OR UPPER(SPLIT_PART(REGEXP_REPLACE(s.name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) || '2026' = v_clean_code
       OR UPPER(SPLIT_PART(REGEXP_REPLACE(s.name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) = v_clean_code
       OR UPPER(REGEXP_REPLACE(s.name, '[^a-zA-Z0-9]', '', 'g')) = v_clean_code
       OR UPPER(REGEXP_REPLACE(s.name, '[^a-zA-Z0-9]', '', 'g')) || '2026' = v_clean_code
       OR (p.full_name IS NOT NULL AND UPPER('OWNER-' || SPLIT_PART(REGEXP_REPLACE(p.full_name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) = v_clean_code)
       OR (p.full_name IS NOT NULL AND UPPER(SPLIT_PART(REGEXP_REPLACE(p.full_name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) || '2026' = v_clean_code)
       OR (p.full_name IS NOT NULL AND UPPER(SPLIT_PART(REGEXP_REPLACE(p.full_name, '[^a-zA-Z0-9 ]', '', 'g'), ' ', 1)) = v_clean_code)
    LIMIT 1;

    IF v_shop.shop_id IS NOT NULL THEN
        RETURN jsonb_build_object(
            'valid', true,
            'referrer_type', 'owner',
            'referrer_name', COALESCE(v_shop.owner_name, v_shop.shop_name),
            'shop_name', v_shop.shop_name,
            'shop_id', v_shop.shop_id,
            'barber_id', null,
            'referrer_user_id', v_shop.owner_id,
            'referral_code', COALESCE(v_shop.referral_code, v_clean_code)
        );
    END IF;

    SELECT p.id, p.full_name, p.role, p.referral_code
    INTO v_profile
    FROM public.profiles p
    WHERE UPPER(COALESCE(p.referral_code, '')) = v_clean_code
    LIMIT 1;

    IF v_profile.id IS NOT NULL THEN
        RETURN jsonb_build_object(
            'valid', true,
            'referrer_type', v_profile.role,
            'referrer_name', v_profile.full_name,
            'shop_name', null,
            'shop_id', null,
            'barber_id', null,
            'referrer_user_id', v_profile.id,
            'referral_code', v_profile.referral_code
        );
    END IF;

    RETURN jsonb_build_object('valid', false, 'message', 'Referral code not found. Please verify with your barber or shop owner.');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.apply_customer_referral(
    p_customer_id UUID,
    p_code TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_val JSONB;
BEGIN
    v_val := public.validate_referral_code(p_code);
    IF NOT (v_val->>'valid')::boolean THEN
        RETURN v_val;
    END IF;

    UPDATE public.profiles
    SET referred_by_code = v_val->>'referral_code',
        referred_by_id = (v_val->>'referrer_user_id')::uuid
    WHERE id = p_customer_id;

    INSERT INTO public.referrals (
        referral_code,
        referrer_type,
        referrer_user_id,
        barber_id,
        shop_id,
        customer_id,
        customer_name
    )
    SELECT
        v_val->>'referral_code',
        v_val->>'referrer_type',
        (v_val->>'referrer_user_id')::uuid,
        (v_val->>'barber_id')::uuid,
        (v_val->>'shop_id')::uuid,
        p_customer_id,
        (SELECT full_name FROM public.profiles WHERE id = p_customer_id);

    RETURN jsonb_build_object('success', true, 'info', v_val);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read referrals" ON public.referrals;
CREATE POLICY "Allow read referrals" ON public.referrals FOR SELECT TO authenticated, anon USING (true);

DROP POLICY IF EXISTS "Allow insert referrals" ON public.referrals;
CREATE POLICY "Allow insert referrals" ON public.referrals FOR INSERT TO authenticated, anon WITH CHECK (true);

-- ============================================================================
-- Stage J (20261128000001): Owner One-Time Shop Join Codes for Staff Switching
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.staff_join_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL UNIQUE,
    label TEXT,
    staff_role TEXT NOT NULL DEFAULT 'barber',
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    used_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_staff_join_codes_shop_created
    ON public.staff_join_codes(shop_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_staff_join_codes_active
    ON public.staff_join_codes(shop_id, expires_at)
    WHERE used_at IS NULL AND revoked_at IS NULL;

ALTER TABLE public.staff_join_codes ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.staff_code_attempts (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    failed_count INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.staff_code_attempts ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.owner_create_staff_join_code(
    p_shop_id UUID,
    p_valid_minutes INTEGER DEFAULT 1440,
    p_label TEXT DEFAULT NULL,
    p_staff_role TEXT DEFAULT 'barber'
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_shop_status shop_status;
    v_active_count INTEGER := 0;
    v_label TEXT := NULLIF(TRIM(COALESCE(p_label, '')), '');
    v_staff_role TEXT := COALESCE(NULLIF(TRIM(COALESCE(p_staff_role, '')), ''), 'barber');
    v_alphabet CONSTANT TEXT := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    v_alphabet_len CONSTANT INTEGER := 31;
    v_raw_code TEXT;
    v_formatted_code TEXT;
    v_code_hash TEXT;
    v_bytes BYTEA;
    v_idx INTEGER;
    v_byte INTEGER;
    v_attempt INTEGER := 0;
    v_expires_at TIMESTAMPTZ;
    v_code_id UUID;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Authentication required.');
    END IF;

    IF p_shop_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'INVALID_SHOP', 'message', 'Shop ID is required.');
    END IF;

    IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Only the shop owner or an administrator can create shop switch codes.');
    END IF;

    SELECT status INTO v_shop_status FROM public.shops WHERE id = p_shop_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_FOUND', 'message', 'Shop not found.');
    END IF;

    IF v_shop_status != 'approved' THEN
        RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_APPROVED', 'message', 'Only approved shops can generate staff switch codes.');
    END IF;

    IF p_valid_minutes IS NULL OR p_valid_minutes < 5 OR p_valid_minutes > 10080 THEN
        RETURN jsonb_build_object('success', false, 'error', 'INVALID_DURATION', 'message', 'Code validity must be between 5 minutes and 7 days.');
    END IF;

    IF v_staff_role NOT IN ('barber', 'senior_barber', 'manager', 'receptionist') THEN
        RETURN jsonb_build_object('success', false, 'error', 'INVALID_ROLE', 'message', 'Unsupported staff role.');
    END IF;

    IF v_label IS NOT NULL AND length(v_label) > 80 THEN
        v_label := substr(v_label, 1, 80);
    END IF;

    SELECT COUNT(*)
    INTO v_active_count
    FROM public.staff_join_codes
    WHERE shop_id = p_shop_id AND used_at IS NULL AND revoked_at IS NULL AND expires_at > v_now;

    IF v_active_count >= 10 THEN
        RETURN jsonb_build_object('success', false, 'error', 'MAX_ACTIVE_CODES', 'message', 'Maximum of 10 active codes reached for this shop. Revoke an unused code first.');
    END IF;

    LOOP
        v_attempt := v_attempt + 1;
        v_raw_code := '';

        WHILE length(v_raw_code) < 8 LOOP
            v_bytes := gen_random_bytes(16);
            FOR v_idx IN 0..15 LOOP
                EXIT WHEN length(v_raw_code) >= 8;
                v_byte := get_byte(v_bytes, v_idx);
                IF v_byte < 248 THEN
                    v_raw_code := v_raw_code || substr(v_alphabet, (v_byte % v_alphabet_len) + 1, 1);
                END IF;
            END LOOP;
        END LOOP;

        v_code_hash := encode(digest(v_raw_code, 'sha256'), 'hex');
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.staff_join_codes WHERE code_hash = v_code_hash);

        IF v_attempt >= 5 THEN
            RETURN jsonb_build_object('success', false, 'error', 'GENERATION_FAILED', 'message', 'Could not generate a unique code. Please try again.');
        END IF;
    END LOOP;

    v_expires_at := v_now + make_interval(mins => p_valid_minutes);
    v_formatted_code := substr(v_raw_code, 1, 4) || '-' || substr(v_raw_code, 5, 4);

    INSERT INTO public.staff_join_codes (shop_id, created_by, code_hash, label, staff_role, expires_at)
    VALUES (p_shop_id, v_user_id, v_code_hash, v_label, v_staff_role, v_expires_at)
    RETURNING id INTO v_code_id;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
        v_user_id,
        'STAFF_JOIN_CODE_CREATED',
        'staff_join_codes',
        v_code_id::text,
        jsonb_build_object(
            'shop_id', p_shop_id,
            'staff_role', v_staff_role,
            'valid_minutes', p_valid_minutes,
            'expires_at', v_expires_at,
            'has_label', v_label IS NOT NULL
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'id', v_code_id,
        'code', v_formatted_code,
        'expires_at', v_expires_at,
        'label', v_label,
        'staff_role', v_staff_role
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp;

CREATE OR REPLACE FUNCTION public.owner_revoke_staff_join_code(
    p_code_id UUID
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_code_row public.staff_join_codes%ROWTYPE;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Authentication required.');
    END IF;

    SELECT * INTO v_code_row FROM public.staff_join_codes WHERE id = p_code_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Join code not found.');
    END IF;

    IF NOT (public.is_shop_owner(v_code_row.shop_id) OR public.is_admin()) THEN
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Only the shop owner or an administrator can revoke this code.');
    END IF;

    IF v_code_row.used_at IS NOT NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'ALREADY_USED', 'message', 'Used codes cannot be revoked.');
    END IF;

    IF v_code_row.revoked_at IS NOT NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'ALREADY_REVOKED', 'message', 'This code has already been revoked.');
    END IF;

    UPDATE public.staff_join_codes SET revoked_at = v_now WHERE id = p_code_id;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
        v_user_id,
        'STAFF_JOIN_CODE_REVOKED',
        'staff_join_codes',
        p_code_id::text,
        jsonb_build_object('shop_id', v_code_row.shop_id, 'staff_role', v_code_row.staff_role)
    );

    RETURN jsonb_build_object('success', true, 'id', p_code_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp;

CREATE OR REPLACE FUNCTION public.owner_list_staff_join_codes(
    p_shop_id UUID
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_codes JSONB;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Authentication required.', 'codes', '[]'::jsonb);
    END IF;

    IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED', 'message', 'Only the shop owner or an administrator can view join codes.', 'codes', '[]'::jsonb);
    END IF;

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', c.id,
                'label', c.label,
                'staff_role', c.staff_role,
                'created_at', c.created_at,
                'expires_at', c.expires_at,
                'status', CASE
                    WHEN c.used_at IS NOT NULL THEN 'used'
                    WHEN c.revoked_at IS NOT NULL THEN 'revoked'
                    WHEN c.expires_at <= v_now THEN 'expired'
                    ELSE 'active'
                END,
                'used_by_name', p.full_name,
                'used_at', c.used_at
            )
            ORDER BY c.created_at DESC
        ),
        '[]'::jsonb
    )
    INTO v_codes
    FROM public.staff_join_codes c
    LEFT JOIN public.profiles p ON p.id = c.used_by
    WHERE c.shop_id = p_shop_id;

    RETURN jsonb_build_object('success', true, 'codes', v_codes);
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions, pg_temp;

CREATE OR REPLACE FUNCTION public.staff_redeem_shop_join_code(
    p_code TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
    v_attempt public.staff_code_attempts%ROWTYPE;
    v_new_failed INTEGER;
    v_locked_until TIMESTAMPTZ;
    v_normalized TEXT;
    v_code_hash TEXT;
    v_code_row public.staff_join_codes%ROWTYPE;
    v_new_shop RECORD;
    v_old_shop_id UUID;
    v_has_in_service BOOLEAN := false;
    v_staff_name TEXT;
    v_existing_barber_id UUID;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in before redeeming a shop switch code.');
    END IF;

    INSERT INTO public.staff_code_attempts (user_id, failed_count, locked_until, updated_at)
    VALUES (v_user_id, 0, NULL, v_now)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT * INTO v_attempt FROM public.staff_code_attempts WHERE user_id = v_user_id FOR UPDATE;

    IF v_attempt.locked_until IS NOT NULL THEN
        IF v_attempt.locked_until > v_now THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'LOCKED',
                'message', 'Too many invalid attempts. Please try again in 15 minutes.',
                'locked_until', v_attempt.locked_until
            );
        ELSE
            v_attempt.failed_count := 0;
            v_attempt.locked_until := NULL;
            UPDATE public.staff_code_attempts SET failed_count = 0, locked_until = NULL, updated_at = v_now WHERE user_id = v_user_id;
        END IF;
    END IF;

    v_normalized := UPPER(REGEXP_REPLACE(COALESCE(p_code, ''), '[-\s]+', '', 'g'));

    IF length(v_normalized) != 8 THEN
        v_new_failed := COALESCE(v_attempt.failed_count, 0) + 1;
        v_locked_until := CASE WHEN v_new_failed >= 5 THEN v_now + INTERVAL '15 minutes' ELSE NULL END;
        UPDATE public.staff_code_attempts SET failed_count = v_new_failed, locked_until = v_locked_until, updated_at = v_now WHERE user_id = v_user_id;
        RETURN jsonb_build_object('success', false, 'error', 'INVALID_CODE', 'message', 'Invalid, expired, or already used code.');
    END IF;

    v_code_hash := encode(digest(v_normalized, 'sha256'), 'hex');
    SELECT * INTO v_code_row FROM public.staff_join_codes WHERE code_hash = v_code_hash FOR UPDATE;

    IF NOT FOUND OR v_code_row.used_at IS NOT NULL OR v_code_row.revoked_at IS NOT NULL OR v_code_row.expires_at <= v_now THEN
        v_new_failed := COALESCE(v_attempt.failed_count, 0) + 1;
        v_locked_until := CASE WHEN v_new_failed >= 5 THEN v_now + INTERVAL '15 minutes' ELSE NULL END;
        UPDATE public.staff_code_attempts SET failed_count = v_new_failed, locked_until = v_locked_until, updated_at = v_now WHERE user_id = v_user_id;
        RETURN jsonb_build_object('success', false, 'error', 'INVALID_CODE', 'message', 'Invalid, expired, or already used code.');
    END IF;

    SELECT id, name, status INTO v_new_shop FROM public.shops WHERE id = v_code_row.shop_id;
    IF NOT FOUND OR v_new_shop.status != 'approved' THEN
        RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_AVAILABLE', 'message', 'This shop is not currently available for switching.');
    END IF;

    IF EXISTS (SELECT 1 FROM public.shop_staff WHERE shop_id = v_code_row.shop_id AND user_id = v_user_id) THEN
        RETURN jsonb_build_object('success', false, 'error', 'ALREADY_IN_SHOP', 'message', 'You are already a staff member of this shop.');
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.queue_entries qe
        JOIN public.barbers b ON b.id = qe.barber_id
        WHERE b.user_id = v_user_id AND qe.status = 'in_service'
    ) INTO v_has_in_service;

    IF v_has_in_service THEN
        RETURN jsonb_build_object('success', false, 'error', 'IN_SERVICE', 'message', 'Finish your current customer first');
    END IF;

    SELECT shop_id INTO v_old_shop_id
    FROM public.shop_staff
    WHERE user_id = v_user_id AND shop_id != v_code_row.shop_id
    ORDER BY created_at DESC LIMIT 1;

    DELETE FROM public.shop_staff WHERE user_id = v_user_id AND shop_id != v_code_row.shop_id;

    INSERT INTO public.shop_staff (shop_id, user_id, role)
    VALUES (v_code_row.shop_id, v_user_id, v_code_row.staff_role)
    ON CONFLICT (shop_id, user_id) DO UPDATE SET role = EXCLUDED.role;

    UPDATE public.barbers SET is_active = false
    WHERE user_id = v_user_id AND shop_id != v_code_row.shop_id AND is_active = true;

    SELECT full_name INTO v_staff_name FROM public.profiles WHERE id = v_user_id;
    v_staff_name := COALESCE(NULLIF(TRIM(COALESCE(v_staff_name, '')), ''), 'Barber');

    SELECT id INTO v_existing_barber_id
    FROM public.barbers
    WHERE shop_id = v_code_row.shop_id AND user_id = v_user_id
    ORDER BY created_at ASC LIMIT 1;

    IF v_existing_barber_id IS NOT NULL THEN
        UPDATE public.barbers
        SET is_active = true, name = COALESCE(NULLIF(TRIM(COALESCE(name, '')), ''), v_staff_name)
        WHERE id = v_existing_barber_id;
    ELSE
        INSERT INTO public.barbers (shop_id, user_id, name, is_active)
        VALUES (v_code_row.shop_id, v_user_id, v_staff_name, true);
    END IF;

    UPDATE public.staff_join_codes SET used_at = v_now, used_by = v_user_id WHERE id = v_code_row.id;
    UPDATE public.staff_code_attempts SET failed_count = 0, locked_until = NULL, updated_at = v_now WHERE user_id = v_user_id;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
        v_user_id,
        'STAFF_SHOP_SWITCH',
        'shop_staff',
        v_code_row.shop_id::text,
        jsonb_build_object(
            'old_shop_id', v_old_shop_id,
            'new_shop_id', v_code_row.shop_id,
            'code_id', v_code_row.id,
            'staff_role', v_code_row.staff_role
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'shop_id', v_code_row.shop_id,
        'shop_name', v_new_shop.name,
        'staff_role', v_code_row.staff_role
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp;

-- ============================================================================
-- Stage K (20261128000002): Lock Down Referral System & RLS
-- ============================================================================

DO $$
DECLARE
    v_deleted_count INTEGER := 0;
BEGIN
    WITH ranked AS (
        SELECT
            id,
            ROW_NUMBER() OVER (
                PARTITION BY customer_id
                ORDER BY created_at ASC, id ASC
            ) AS rn
        FROM public.referrals
        WHERE customer_id IS NOT NULL
    )
    DELETE FROM public.referrals r
    USING ranked rk
    WHERE r.id = rk.id
      AND rk.rn > 1;

    GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
    RAISE NOTICE 'Deleted % duplicate referral row(s).', v_deleted_count;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_referrals_customer_id
    ON public.referrals(customer_id)
    WHERE customer_id IS NOT NULL;

DROP POLICY IF EXISTS "Allow read referrals" ON public.referrals;
DROP POLICY IF EXISTS "Allow insert referrals" ON public.referrals;
DROP POLICY IF EXISTS "referrals_select_policy" ON public.referrals;
CREATE POLICY "referrals_select_policy" ON public.referrals
FOR SELECT
TO authenticated
USING (
    public.is_admin()
    OR referrer_user_id = (SELECT auth.uid())
    OR customer_id = (SELECT auth.uid())
    OR (shop_id IS NOT NULL AND public.is_shop_owner(shop_id))
    OR (
        barber_id IS NOT NULL
        AND EXISTS (
            SELECT 1
            FROM public.barbers b
            WHERE b.id = referrals.barber_id
              AND b.user_id = (SELECT auth.uid())
        )
    )
);

CREATE OR REPLACE FUNCTION public._apply_referral_for(
    p_user_id UUID,
    p_code TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_clean_code TEXT := NULLIF(TRIM(COALESCE(p_code, '')), '');
    v_profile RECORD;
    v_existing_ref_code TEXT;
    v_val JSONB;
    v_ref_code TEXT;
    v_referrer_user_id UUID;
    v_barber_id UUID;
    v_shop_id UUID;
    v_referrer_type TEXT;
    v_is_self_referral BOOLEAN := false;
BEGIN
    IF p_user_id IS NULL OR v_clean_code IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'INVALID_INPUT', 'message', 'Customer ID and referral code are required.');
    END IF;

    SELECT id, full_name, referred_by_code
    INTO v_profile
    FROM public.profiles
    WHERE id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'PROFILE_NOT_FOUND', 'message', 'Customer profile not found.');
    END IF;

    IF v_profile.referred_by_code IS NOT NULL AND TRIM(v_profile.referred_by_code) != '' THEN
        RETURN jsonb_build_object('success', true, 'already_applied', true, 'referral_code', v_profile.referred_by_code);
    END IF;

    SELECT referral_code INTO v_existing_ref_code FROM public.referrals WHERE customer_id = p_user_id LIMIT 1;
    IF FOUND THEN
        RETURN jsonb_build_object('success', true, 'already_applied', true, 'referral_code', v_existing_ref_code);
    END IF;

    v_val := public.validate_referral_code(v_clean_code);
    IF NOT COALESCE((v_val->>'valid')::boolean, false) THEN
        RETURN jsonb_build_object('success', false, 'error', 'INVALID_CODE', 'message', COALESCE(v_val->>'message', 'Referral code not found.'));
    END IF;

    v_ref_code := COALESCE(NULLIF(TRIM(v_val->>'referral_code'), ''), UPPER(v_clean_code));
    v_referrer_user_id := NULLIF(v_val->>'referrer_user_id', '')::uuid;
    v_barber_id := NULLIF(v_val->>'barber_id', '')::uuid;
    v_shop_id := NULLIF(v_val->>'shop_id', '')::uuid;
    v_referrer_type := COALESCE(NULLIF(v_val->>'referrer_type', ''), 'staff');

    IF v_referrer_user_id = p_user_id THEN
        v_is_self_referral := true;
    ELSIF v_barber_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.barbers b WHERE b.id = v_barber_id AND b.user_id = p_user_id) THEN
        v_is_self_referral := true;
    ELSIF v_shop_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.shops s WHERE s.id = v_shop_id AND s.owner_id = p_user_id) THEN
        v_is_self_referral := true;
    END IF;

    IF v_is_self_referral THEN
        RETURN jsonb_build_object('success', false, 'error', 'SELF_REFERRAL', 'message', 'You cannot apply your own referral code.');
    END IF;

    UPDATE public.profiles
    SET referred_by_code = v_ref_code,
        referred_by_id = v_referrer_user_id,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_user_id;

    INSERT INTO public.referrals (referral_code, referrer_type, referrer_user_id, barber_id, shop_id, customer_id, customer_name)
    VALUES (v_ref_code, v_referrer_type, v_referrer_user_id, v_barber_id, v_shop_id, p_user_id, v_profile.full_name)
    ON CONFLICT (customer_id) WHERE customer_id IS NOT NULL DO NOTHING;

    RETURN jsonb_build_object('success', true, 'already_applied', false, 'referral_code', v_ref_code, 'info', v_val);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.apply_my_referral(p_code TEXT)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Authentication required.');
    END IF;
    RETURN public._apply_referral_for(v_user_id, p_code);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP FUNCTION IF EXISTS public.apply_customer_referral(UUID, TEXT);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_name TEXT;
    v_referral_code TEXT;
BEGIN
    v_name := COALESCE(
        NEW.raw_user_meta_data->>'full_name',
        NEW.raw_user_meta_data->>'name',
        split_part(NEW.email, '@', 1)
    );

    INSERT INTO public.profiles (id, role, full_name, phone, avatar_url)
    VALUES (
        NEW.id,
        'customer'::user_role,
        v_name,
        NEW.raw_user_meta_data->>'phone',
        NEW.raw_user_meta_data->>'avatar_url'
    )
    ON CONFLICT (id) DO UPDATE SET
        full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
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

-- ============================================================================
-- Stage L (20261129000001): Editable Platform Commission, Monthly Statements & Admin Role RPC
-- ============================================================================

-- 1. Columns & Indexes for Per-Service Commission Tracking & Statements
ALTER TABLE public.queue_entries
    ADD COLUMN IF NOT EXISTS platform_fee_inr NUMERIC(10, 2) NOT NULL DEFAULT 0.00;

ALTER TABLE public.fee_records
    ADD COLUMN IF NOT EXISTS admin_note TEXT;

ALTER TABLE public.fee_records
    ALTER COLUMN disputed_until SET DEFAULT (timezone('utc'::text, now()) + INTERVAL '7 days');

CREATE INDEX IF NOT EXISTS idx_queue_entries_shop_status_completed
    ON public.queue_entries(shop_id, status, completed_at DESC);

CREATE INDEX IF NOT EXISTS idx_queue_entries_completed_at
    ON public.queue_entries(completed_at DESC)
    WHERE status = 'completed';

CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created
    ON public.audit_logs(action, created_at DESC);

-- 2. Global Platform Commission Settings Table (Singleton Row id = 1)
CREATE TABLE IF NOT EXISTS public.platform_settings (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    commission_type TEXT NOT NULL DEFAULT 'flat' CHECK (commission_type IN ('flat', 'percent')),
    commission_value NUMERIC(10, 2) NOT NULL DEFAULT 0.00 CHECK (commission_value >= 0),
    reason TEXT,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT chk_platform_commission_caps CHECK (
        (commission_type = 'flat' AND commission_value <= 100.00)
        OR (commission_type = 'percent' AND commission_value <= 25.00)
    )
);

INSERT INTO public.platform_settings (id, commission_type, commission_value, reason)
VALUES (1, 'flat', 0.00, 'Initial default rate')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "platform_settings_select_policy" ON public.platform_settings;
CREATE POLICY "platform_settings_select_policy" ON public.platform_settings
    FOR SELECT USING (true);

-- 3. Authoritative Commission Calculator Helper (SQL parity with TypeScript)
CREATE OR REPLACE FUNCTION public._calculate_commission_amount(
    p_service_price NUMERIC,
    p_commission_type TEXT,
    p_commission_value NUMERIC
)
RETURNS NUMERIC AS $$
DECLARE
    v_price NUMERIC(10, 2) := GREATEST(COALESCE(p_service_price, 0), 0);
    v_val NUMERIC(10, 2) := GREATEST(COALESCE(p_commission_value, 0), 0);
BEGIN
    IF v_val <= 0 THEN
        RETURN 0.00;
    END IF;

    IF p_commission_type = 'percent' THEN
        RETURN ROUND((v_price * v_val) / 100.0, 2);
    END IF;

    -- Default: flat Rs per service
    RETURN ROUND(v_val, 2);
END;
$$ LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_temp;

-- 4. Queue Entry Completion & Protection (Snapshot Fee at Completion Only)
CREATE OR REPLACE FUNCTION public.fn_protect_queue_entry_updates()
RETURNS TRIGGER AS $$
DECLARE
    v_is_admin BOOLEAN;
    v_is_staff BOOLEAN;
    v_is_owner BOOLEAN;
    v_is_customer BOOLEAN;
    v_comm_type TEXT := 'flat';
    v_comm_value NUMERIC(10, 2) := 0.00;
    v_service_price NUMERIC(10, 2) := 0.00;
    v_fee NUMERIC(10, 2) := 0.00;
BEGIN
    v_is_admin := public.is_admin();
    v_is_staff := public.is_shop_staff(OLD.shop_id);
    v_is_owner := public.is_shop_owner(OLD.shop_id);
    v_is_customer := (auth.uid() = OLD.customer_id);

    -- Terminal state protection
    IF OLD.status IN ('completed', 'cancelled', 'no_show') AND NEW.status != OLD.status THEN
        IF NOT v_is_admin THEN
            RAISE EXCEPTION 'Ticket #% is in terminal state "%" and cannot be modified.', OLD.queue_number, OLD.status;
        END IF;
    END IF;

    -- Customer update restrictions: customers can ONLY cancel waiting tickets
    IF v_is_customer AND NOT (v_is_admin OR v_is_staff OR v_is_owner) THEN
        IF NEW.status != OLD.status THEN
            IF NOT (OLD.status = 'waiting' AND NEW.status = 'cancelled') THEN
                RAISE EXCEPTION 'Customers can only cancel a waiting queue ticket.';
            END IF;
        END IF;

        NEW.queue_number := OLD.queue_number;
        NEW.queue_date := OLD.queue_date;
        NEW.shop_id := OLD.shop_id;
        NEW.service_id := OLD.service_id;
        NEW.barber_id := OLD.barber_id;
        NEW.is_walkin := OLD.is_walkin;
        NEW.is_billable := OLD.is_billable;
        NEW.platform_fee_inr := OLD.platform_fee_inr;
        NEW.completed_at := OLD.completed_at;
        NEW.called_at := OLD.called_at;
        NEW.checked_in_at := OLD.checked_in_at;
        NEW.qr_code_token := OLD.qr_code_token;
    END IF;

    -- Lifecycle transition enforcement
    IF NEW.status != OLD.status AND NOT v_is_admin THEN
        IF OLD.status = 'waiting' AND NEW.status = 'completed' AND OLD.is_walkin = false THEN
            RAISE EXCEPTION 'Online ticket #% must be called in_service before completion.', OLD.queue_number;
        END IF;
    END IF;

    -- Automated trusted timestamps
    IF NEW.status = 'in_service' AND OLD.status != 'in_service' AND NEW.called_at IS NULL THEN
        NEW.called_at := timezone('utc'::text, now());
    END IF;

    IF NEW.status = 'completed' AND OLD.status != 'completed' AND NEW.completed_at IS NULL THEN
        NEW.completed_at := timezone('utc'::text, now());
    END IF;

    -- Commission snapshot: calculated only when transitioning into 'completed'
    -- Eligible only when app-booked (is_walkin = false, customer_id IS NOT NULL) and QR checked in.
    IF NEW.status = 'completed' AND OLD.status != 'completed' THEN
        IF COALESCE(NEW.is_walkin, false) = false
           AND NEW.checked_in_at IS NOT NULL
           AND NEW.customer_id IS NOT NULL THEN
            SELECT commission_type, commission_value
            INTO v_comm_type, v_comm_value
            FROM public.platform_settings
            WHERE id = 1;

            SELECT price INTO v_service_price
            FROM public.services
            WHERE id = NEW.service_id;

            v_fee := public._calculate_commission_amount(v_service_price, v_comm_type, v_comm_value);
            NEW.platform_fee_inr := v_fee;
            NEW.is_billable := (v_fee > 0);
        ELSE
            NEW.platform_fee_inr := 0.00;
            NEW.is_billable := false;
        END IF;
    ELSIF OLD.status = 'completed' AND NEW.status = 'completed' THEN
        -- Preserve historical fee snapshot on completed records
        IF NOT v_is_admin THEN
            NEW.platform_fee_inr := OLD.platform_fee_inr;
            NEW.is_billable := OLD.is_billable;
        END IF;
    ELSE
        NEW.platform_fee_inr := 0.00;
        NEW.is_billable := false;
    END IF;

    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS trg_protect_queue_entry_updates ON public.queue_entries;
CREATE TRIGGER trg_protect_queue_entry_updates
    BEFORE UPDATE ON public.queue_entries
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_protect_queue_entry_updates();

CREATE OR REPLACE FUNCTION public.complete_service_atomic(
    p_entry_id UUID
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
    v_shop_id UUID;
    v_comm_type TEXT := 'flat';
    v_comm_value NUMERIC(10, 2) := 0.00;
    v_service_price NUMERIC(10, 2) := 0.00;
    v_fee NUMERIC(10, 2) := 0.00;
    v_is_billable BOOLEAN := false;
BEGIN
    SELECT * INTO v_entry
    FROM public.queue_entries
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue entry not found.';
    END IF;

    v_shop_id := v_entry.shop_id;

    IF NOT (public.is_admin() OR public.is_shop_staff(v_shop_id) OR public.is_shop_owner(v_shop_id)) THEN
        RAISE EXCEPTION 'Unauthorized to complete service for this shop.';
    END IF;

    IF v_entry.status = 'completed' THEN
        RETURN jsonb_build_object(
            'success', true,
            'entry_id', p_entry_id,
            'queue_number', v_entry.queue_number,
            'status', 'completed',
            'is_billable', v_entry.is_billable,
            'platform_fee_inr', v_entry.platform_fee_inr,
            'already_completed', true
        );
    END IF;

    IF v_entry.status NOT IN ('in_service', 'waiting') THEN
        RAISE EXCEPTION 'Cannot complete ticket #% with status "%".', v_entry.queue_number, v_entry.status;
    END IF;

    IF COALESCE(v_entry.is_walkin, false) = false
       AND v_entry.checked_in_at IS NOT NULL
       AND v_entry.customer_id IS NOT NULL THEN
        SELECT commission_type, commission_value
        INTO v_comm_type, v_comm_value
        FROM public.platform_settings
        WHERE id = 1;

        SELECT price INTO v_service_price
        FROM public.services
        WHERE id = v_entry.service_id;

        v_fee := public._calculate_commission_amount(v_service_price, v_comm_type, v_comm_value);
        v_is_billable := (v_fee > 0);
    END IF;

    UPDATE public.queue_entries
    SET status = 'completed',
        completed_at = timezone('utc'::text, now()),
        is_billable = v_is_billable,
        platform_fee_inr = v_fee,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'queue_number', v_entry.queue_number,
        'status', 'completed',
        'is_billable', v_is_billable,
        'platform_fee_inr', v_fee,
        'already_completed', false
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 5. Platform Commission Settings RPCs
CREATE OR REPLACE FUNCTION public.get_platform_settings()
RETURNS JSONB AS $$
DECLARE
    v_settings public.platform_settings%ROWTYPE;
    v_updated_by_name TEXT;
BEGIN
    SELECT * INTO v_settings
    FROM public.platform_settings
    WHERE id = 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'id', 1,
            'commission_type', 'flat',
            'commission_value', 0.00,
            'reason', 'Initial default rate',
            'updated_by', NULL,
            'updated_by_name', NULL,
            'updated_at', timezone('utc'::text, now())
        );
    END IF;

    IF v_settings.updated_by IS NOT NULL THEN
        SELECT full_name INTO v_updated_by_name
        FROM public.profiles
        WHERE id = v_settings.updated_by;
    END IF;

    RETURN jsonb_build_object(
        'id', v_settings.id,
        'commission_type', v_settings.commission_type,
        'commission_value', v_settings.commission_value,
        'reason', v_settings.reason,
        'updated_by', v_settings.updated_by,
        'updated_by_name', v_updated_by_name,
        'updated_at', v_settings.updated_at
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.update_platform_settings(
    p_commission_type TEXT,
    p_commission_value NUMERIC,
    p_reason TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_type TEXT := LOWER(TRIM(COALESCE(p_commission_type, '')));
    v_val NUMERIC(10, 2) := ROUND(COALESCE(p_commission_value, -1), 2);
    v_reason TEXT := TRIM(COALESCE(p_reason, ''));
    v_old_type TEXT := 'flat';
    v_old_val NUMERIC(10, 2) := 0.00;
    v_admin_name TEXT;
    v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHENTICATED',
            'message', 'Authentication required.'
        );
    END IF;

    IF NOT public.is_admin() THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHORIZED',
            'message', 'Only platform administrators can update commission settings.'
        );
    END IF;

    IF v_type NOT IN ('flat', 'percent') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_TYPE',
            'message', 'Commission type must be flat or percent.'
        );
    END IF;

    IF v_val < 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_VALUE',
            'message', 'Commission value cannot be negative.'
        );
    END IF;

    IF v_type = 'flat' AND v_val > 100.00 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'VALUE_OUT_OF_RANGE',
            'message', 'Flat commission must be between Rs 0 and Rs 100.'
        );
    END IF;

    IF v_type = 'percent' AND v_val > 25.00 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'VALUE_OUT_OF_RANGE',
            'message', 'Percentage commission must be between 0% and 25%.'
        );
    END IF;

    IF LENGTH(v_reason) < 5 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'REASON_REQUIRED',
            'message', 'Reason for change must be at least 5 characters.'
        );
    END IF;

    SELECT commission_type, commission_value
    INTO v_old_type, v_old_val
    FROM public.platform_settings
    WHERE id = 1
    FOR UPDATE;

    INSERT INTO public.platform_settings (
        id, commission_type, commission_value, reason, updated_by, updated_at
    )
    VALUES (1, v_type, v_val, v_reason, v_user_id, v_now)
    ON CONFLICT (id) DO UPDATE
    SET commission_type = EXCLUDED.commission_type,
        commission_value = EXCLUDED.commission_value,
        reason = EXCLUDED.reason,
        updated_by = EXCLUDED.updated_by,
        updated_at = EXCLUDED.updated_at;

    SELECT full_name INTO v_admin_name
    FROM public.profiles
    WHERE id = v_user_id;

    INSERT INTO public.audit_logs (
        user_id, action, entity_type, entity_id, payload, created_at
    )
    VALUES (
        v_user_id,
        'PLATFORM_COMMISSION_CHANGED',
        'platform_settings',
        '1',
        jsonb_build_object(
            'old_type', v_old_type,
            'old_value', v_old_val,
            'new_type', v_type,
            'new_value', v_val,
            'reason', v_reason,
            'updated_by_name', COALESCE(v_admin_name, 'Admin')
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'success', true,
        'settings', jsonb_build_object(
            'id', 1,
            'commission_type', v_type,
            'commission_value', v_val,
            'reason', v_reason,
            'updated_by', v_user_id,
            'updated_by_name', v_admin_name,
            'updated_at', v_now
        )
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 6. Commission Summary & Monthly Fee Statements RPCs
CREATE OR REPLACE FUNCTION public.get_commission_summary(
    p_month TEXT DEFAULT NULL,
    p_shop_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_month TEXT := COALESCE(
        NULLIF(TRIM(COALESCE(p_month, '')), ''),
        to_char(timezone('Asia/Kolkata', now()), 'YYYY-MM')
    );
    v_total_commission NUMERIC(12, 2) := 0.00;
    v_billable_count INTEGER := 0;
    v_total_completed INTEGER := 0;
    v_collected NUMERIC(12, 2) := 0.00;
    v_pending NUMERIC(12, 2) := 0.00;
    v_waived NUMERIC(12, 2) := 0.00;
    v_disputed NUMERIC(12, 2) := 0.00;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHENTICATED',
            'message', 'Authentication required.'
        );
    END IF;

    IF p_shop_id IS NULL THEN
        IF NOT public.is_admin() THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'UNAUTHORIZED',
                'message', 'Administrator privileges required.'
            );
        END IF;
    ELSE
        IF NOT (public.is_admin() OR public.is_shop_owner(p_shop_id)) THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'UNAUTHORIZED',
                'message', 'Unauthorized for this shop.'
            );
        END IF;
    END IF;

    IF v_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_MONTH',
            'message', 'Month must be in YYYY-MM format.'
        );
    END IF;

    SELECT
        COALESCE(SUM(qe.platform_fee_inr), 0.00),
        COUNT(*) FILTER (WHERE qe.is_billable = true OR qe.platform_fee_inr > 0),
        COUNT(*)
    INTO v_total_commission, v_billable_count, v_total_completed
    FROM public.queue_entries qe
    JOIN public.shops s ON s.id = qe.shop_id
    WHERE qe.status = 'completed'
      AND qe.completed_at IS NOT NULL
      AND (p_shop_id IS NULL OR qe.shop_id = p_shop_id)
      AND to_char(timezone(COALESCE(s.timezone, 'Asia/Kolkata'), qe.completed_at), 'YYYY-MM') = v_month;

    SELECT
        COALESCE(SUM(amount) FILTER (WHERE status = 'paid'), 0.00),
        COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0.00),
        COALESCE(SUM(amount) FILTER (WHERE status = 'waived'), 0.00),
        COALESCE(SUM(amount) FILTER (WHERE status = 'disputed'), 0.00)
    INTO v_collected, v_pending, v_waived, v_disputed
    FROM public.fee_records
    WHERE month = v_month
      AND (p_shop_id IS NULL OR shop_id = p_shop_id);

    RETURN jsonb_build_object(
        'success', true,
        'month', v_month,
        'total_commission', ROUND(v_total_commission, 2),
        'completed_billable_count', v_billable_count,
        'completed_total_count', v_total_completed,
        'collected_amount', ROUND(v_collected, 2),
        'pending_amount', ROUND(v_pending, 2),
        'waived_amount', ROUND(v_waived, 2),
        'disputed_amount', ROUND(v_disputed, 2)
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.generate_fee_statements(
    p_month TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_month TEXT := TRIM(COALESCE(p_month, ''));
    v_shop RECORD;
    v_existing public.fee_records%ROWTYPE;
    v_rate NUMERIC(10, 2) := 0.00;
    v_generated INTEGER := 0;
    v_skipped INTEGER := 0;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHENTICATED',
            'message', 'Authentication required.'
        );
    END IF;

    IF NOT public.is_admin() THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHORIZED',
            'message', 'Only platform administrators can generate monthly statements.'
        );
    END IF;

    IF v_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_MONTH',
            'message', 'Invalid month format. Expected YYYY-MM.'
        );
    END IF;

    SELECT CASE
        WHEN commission_type = 'flat' THEN commission_value
        ELSE 0.00
    END INTO v_rate
    FROM public.platform_settings
    WHERE id = 1;

    FOR v_shop IN
        SELECT
            s.id AS shop_id,
            COUNT(*) FILTER (WHERE qe.is_billable = true OR qe.platform_fee_inr > 0)::INTEGER AS billable_count,
            COALESCE(SUM(qe.platform_fee_inr), 0.00)::NUMERIC(10, 2) AS total_amount
        FROM public.shops s
        JOIN public.queue_entries qe ON qe.shop_id = s.id
        WHERE qe.status = 'completed'
          AND qe.completed_at IS NOT NULL
          AND to_char(timezone(COALESCE(s.timezone, 'Asia/Kolkata'), qe.completed_at), 'YYYY-MM') = v_month
        GROUP BY s.id
        HAVING COUNT(*) FILTER (WHERE qe.is_billable = true OR qe.platform_fee_inr > 0) > 0
            OR COALESCE(SUM(qe.platform_fee_inr), 0.00) > 0
    LOOP
        SELECT * INTO v_existing
        FROM public.fee_records
        WHERE shop_id = v_shop.shop_id AND month = v_month
        FOR UPDATE;

        IF FOUND AND v_existing.status IN ('paid', 'disputed', 'waived') THEN
            v_skipped := v_skipped + 1;
            CONTINUE;
        END IF;

        INSERT INTO public.fee_records (
            shop_id,
            month,
            billable_count,
            rate_per_service,
            amount,
            status,
            disputed_until
        )
        VALUES (
            v_shop.shop_id,
            v_month,
            v_shop.billable_count,
            COALESCE(v_rate, 0.00),
            v_shop.total_amount,
            'pending',
            timezone('utc'::text, now()) + INTERVAL '7 days'
        )
        ON CONFLICT (shop_id, month) DO UPDATE
        SET billable_count = EXCLUDED.billable_count,
            rate_per_service = EXCLUDED.rate_per_service,
            amount = EXCLUDED.amount,
            updated_at = timezone('utc'::text, now())
        WHERE public.fee_records.status NOT IN ('paid', 'disputed', 'waived');

        v_generated := v_generated + 1;
    END LOOP;

    INSERT INTO public.audit_logs (
        user_id, action, entity_type, entity_id, payload, created_at
    )
    VALUES (
        v_user_id,
        'FEE_STATEMENTS_GENERATED',
        'fee_records',
        v_month,
        jsonb_build_object(
            'month', v_month,
            'generated_count', v_generated,
            'skipped_count', v_skipped
        ),
        timezone('utc'::text, now())
    );

    RETURN jsonb_build_object(
        'success', true,
        'month', v_month,
        'generated_count', v_generated,
        'skipped_count', v_skipped
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.adjust_fee_record(
    p_fee_record_id UUID,
    p_new_status TEXT,
    p_adjusted_amount NUMERIC DEFAULT NULL,
    p_admin_note TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_status TEXT := LOWER(TRIM(COALESCE(p_new_status, '')));
    v_note TEXT := NULLIF(TRIM(COALESCE(p_admin_note, '')), '');
    v_record public.fee_records%ROWTYPE;
    v_final_amount NUMERIC(10, 2);
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHENTICATED',
            'message', 'Authentication required.'
        );
    END IF;

    IF NOT public.is_admin() THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHORIZED',
            'message', 'Only platform administrators can adjust statements.'
        );
    END IF;

    IF p_fee_record_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_RECORD',
            'message', 'Statement ID is required.'
        );
    END IF;

    IF v_status NOT IN ('pending', 'paid', 'waived', 'disputed') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_STATUS',
            'message', 'Invalid statement status.'
        );
    END IF;

    IF p_adjusted_amount IS NOT NULL THEN
        IF p_adjusted_amount < 0 THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'INVALID_AMOUNT',
                'message', 'Adjusted amount cannot be negative.'
            );
        END IF;
        IF v_note IS NULL OR LENGTH(v_note) < 3 THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'NOTE_REQUIRED',
                'message', 'A note (at least 3 characters) is required when adjusting the amount.'
            );
        END IF;
    END IF;

    SELECT * INTO v_record
    FROM public.fee_records
    WHERE id = p_fee_record_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'NOT_FOUND',
            'message', 'Fee statement not found.'
        );
    END IF;

    v_final_amount := COALESCE(ROUND(p_adjusted_amount, 2), v_record.amount);

    UPDATE public.fee_records
    SET status = v_status::fee_status,
        amount = v_final_amount,
        admin_note = COALESCE(v_note, admin_note),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_fee_record_id;

    INSERT INTO public.audit_logs (
        user_id, action, entity_type, entity_id, payload, created_at
    )
    VALUES (
        v_user_id,
        'ADMIN_FEE_ADJUSTMENT',
        'fee_records',
        p_fee_record_id::text,
        jsonb_build_object(
            'shop_id', v_record.shop_id,
            'month', v_record.month,
            'old_status', v_record.status,
            'new_status', v_status,
            'old_amount', v_record.amount,
            'new_amount', v_final_amount,
            'note', v_note
        ),
        timezone('utc'::text, now())
    );

    RETURN jsonb_build_object(
        'success', true,
        'fee_record_id', p_fee_record_id,
        'status', v_status,
        'amount', v_final_amount,
        'admin_note', COALESCE(v_note, v_record.admin_note)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 7. Server-Authorized Admin Role Assignment RPC
-- Remove legacy (UUID, user_role) overload so PostgREST resolves (UUID, TEXT) unambiguously
DROP FUNCTION IF EXISTS public.admin_set_user_role(UUID, user_role);

CREATE OR REPLACE FUNCTION public.admin_set_user_role(
    p_user_id UUID,
    p_new_role TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_caller_id UUID := auth.uid();
    v_role TEXT := LOWER(TRIM(COALESCE(p_new_role, '')));
    v_profile public.profiles%ROWTYPE;
BEGIN
    IF v_caller_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHENTICATED',
            'message', 'Authentication required.'
        );
    END IF;

    IF NOT public.is_admin() THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHORIZED',
            'message', 'Only platform administrators can change account roles.'
        );
    END IF;

    IF p_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_USER',
            'message', 'Target user ID is required.'
        );
    END IF;

    IF v_role NOT IN ('customer', 'staff', 'owner', 'admin') THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_ROLE',
            'message', 'Role must be customer, staff, owner, or admin.'
        );
    END IF;

    IF p_user_id = v_caller_id AND v_role != 'admin' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'SELF_DEMOTION_BLOCKED',
            'message', 'You cannot remove your own admin role while signed in.'
        );
    END IF;

    SELECT * INTO v_profile
    FROM public.profiles
    WHERE id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'USER_NOT_FOUND',
            'message', 'Target user profile not found.'
        );
    END IF;

    UPDATE public.profiles
    SET role = v_role::user_role,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_user_id;

    INSERT INTO public.audit_logs (
        user_id, action, entity_type, entity_id, payload, created_at
    )
    VALUES (
        v_caller_id,
        'PROFILE_ROLE_UPDATED',
        'profiles',
        p_user_id::text,
        jsonb_build_object(
            'user_name', v_profile.full_name,
            'old_role', v_profile.role,
            'new_role', v_role
        ),
        timezone('utc'::text, now())
    );

    RETURN jsonb_build_object(
        'success', true,
        'user_id', p_user_id,
        'old_role', v_profile.role,
        'new_role', v_role
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ============================================================================
-- Stage M (20261129000002): Advisor Hardening (RLS InitPlan, FK Indexes & Least-Privilege)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_compute_queue_entry_billable()
RETURNS TRIGGER AS $$
BEGIN
    NEW.is_billable := false;
    NEW.updated_at := timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP POLICY IF EXISTS "shop_daily_counters_deny_all" ON public.shop_daily_counters;
CREATE POLICY "shop_daily_counters_deny_all" ON public.shop_daily_counters
    FOR ALL TO anon, authenticated
    USING (false)
    WITH CHECK (false);

DROP POLICY IF EXISTS "staff_join_codes_deny_all" ON public.staff_join_codes;
CREATE POLICY "staff_join_codes_deny_all" ON public.staff_join_codes
    FOR ALL TO anon, authenticated
    USING (false)
    WITH CHECK (false);

DROP POLICY IF EXISTS "staff_code_attempts_deny_all" ON public.staff_code_attempts;
CREATE POLICY "staff_code_attempts_deny_all" ON public.staff_code_attempts
    FOR ALL TO anon, authenticated
    USING (false)
    WITH CHECK (false);

DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
CREATE POLICY "profiles_select_policy" ON public.profiles
FOR SELECT USING (
    id = (SELECT auth.uid())
    OR public.is_admin()
    OR EXISTS (
        SELECT 1 FROM public.queue_entries qe
        WHERE qe.customer_id = profiles.id
        AND (public.is_shop_owner(qe.shop_id) OR public.is_shop_staff(qe.shop_id))
    )
    OR EXISTS (
        SELECT 1 FROM public.shop_staff ss
        WHERE ss.user_id = profiles.id
        AND (public.is_shop_owner(ss.shop_id) OR public.is_shop_staff(ss.shop_id))
    )
);

DROP POLICY IF EXISTS "profiles_insert_policy" ON public.profiles;
CREATE POLICY "profiles_insert_policy" ON public.profiles
FOR INSERT WITH CHECK (
    public.is_admin()
    OR (id = (SELECT auth.uid()) AND role = 'customer'::user_role)
);

DROP POLICY IF EXISTS "profiles_update_policy" ON public.profiles;
CREATE POLICY "profiles_update_policy" ON public.profiles
FOR UPDATE USING (
    id = (SELECT auth.uid())
    OR public.is_admin()
) WITH CHECK (
    id = (SELECT auth.uid())
    OR public.is_admin()
);

DROP POLICY IF EXISTS "shops_select_policy" ON public.shops;
CREATE POLICY "shops_select_policy" ON public.shops
FOR SELECT USING (
    public.is_admin()
    OR owner_id = (SELECT auth.uid())
    OR public.is_shop_staff(id)
    OR status = 'approved'::shop_status
);

DROP POLICY IF EXISTS "shops_insert_policy" ON public.shops;
CREATE POLICY "shops_insert_policy" ON public.shops
FOR INSERT WITH CHECK (
    public.is_admin()
    OR ((SELECT auth.uid()) = owner_id AND status = 'pending'::shop_status)
);

DROP POLICY IF EXISTS "shops_update_policy" ON public.shops;
CREATE POLICY "shops_update_policy" ON public.shops
FOR UPDATE USING (
    public.is_admin()
    OR owner_id = (SELECT auth.uid())
    OR public.is_shop_staff(id)
) WITH CHECK (
    public.is_admin()
    OR owner_id = (SELECT auth.uid())
    OR public.is_shop_staff(id)
);

DROP POLICY IF EXISTS "shops_delete_policy" ON public.shops;
CREATE POLICY "shops_delete_policy" ON public.shops
FOR DELETE USING (
    public.is_admin()
    OR owner_id = (SELECT auth.uid())
);

DROP POLICY IF EXISTS "shop_staff_select_policy" ON public.shop_staff;
CREATE POLICY "shop_staff_select_policy" ON public.shop_staff
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR user_id = (SELECT auth.uid())
    OR public.is_shop_staff(shop_id)
);

DROP POLICY IF EXISTS "queue_entries_select_policy" ON public.queue_entries;
CREATE POLICY "queue_entries_select_policy" ON public.queue_entries
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR customer_id = (SELECT auth.uid())
);

DROP POLICY IF EXISTS "queue_entries_insert_policy" ON public.queue_entries;
CREATE POLICY "queue_entries_insert_policy" ON public.queue_entries
FOR INSERT WITH CHECK (
    public.is_admin()
    OR (
        customer_id = (SELECT auth.uid())
        AND is_walkin = false
        AND EXISTS (
            SELECT 1 FROM public.shops s
            WHERE s.id = queue_entries.shop_id AND s.status = 'approved'::shop_status
        )
    )
    OR (
        (public.is_shop_owner(shop_id) OR public.is_shop_staff(shop_id))
        AND is_walkin = true
        AND customer_id IS NULL
    )
);

DROP POLICY IF EXISTS "queue_entries_update_policy" ON public.queue_entries;
CREATE POLICY "queue_entries_update_policy" ON public.queue_entries
FOR UPDATE USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR (customer_id = (SELECT auth.uid()) AND status = 'waiting'::queue_status)
) WITH CHECK (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR (customer_id = (SELECT auth.uid()) AND status IN ('waiting'::queue_status, 'cancelled'::queue_status))
);

DROP POLICY IF EXISTS "payments_select_policy" ON public.payments;
CREATE POLICY "payments_select_policy" ON public.payments
FOR SELECT USING (
    public.is_admin()
    OR public.is_shop_owner(shop_id)
    OR customer_id = (SELECT auth.uid())
);

DROP POLICY IF EXISTS "notifications_select_policy" ON public.notifications;
CREATE POLICY "notifications_select_policy" ON public.notifications
FOR SELECT USING (
    public.is_admin()
    OR user_id = (SELECT auth.uid())
);

DROP POLICY IF EXISTS "notifications_update_policy" ON public.notifications;
CREATE POLICY "notifications_update_policy" ON public.notifications
FOR UPDATE USING (
    public.is_admin()
    OR user_id = (SELECT auth.uid())
) WITH CHECK (
    public.is_admin()
    OR user_id = (SELECT auth.uid())
);

DROP POLICY IF EXISTS "notifications_delete_policy" ON public.notifications;
CREATE POLICY "notifications_delete_policy" ON public.notifications
FOR DELETE USING (
    public.is_admin()
    OR user_id = (SELECT auth.uid())
);

DROP POLICY IF EXISTS "support_tickets_select_policy" ON public.support_tickets;
CREATE POLICY "support_tickets_select_policy" ON public.support_tickets
FOR SELECT USING (
    public.is_admin()
    OR user_id = (SELECT auth.uid())
    OR (shop_id IS NOT NULL AND public.is_shop_owner(shop_id))
);

DROP POLICY IF EXISTS "support_tickets_insert_policy" ON public.support_tickets;
CREATE POLICY "support_tickets_insert_policy" ON public.support_tickets
FOR INSERT WITH CHECK (
    public.is_admin()
    OR user_id = (SELECT auth.uid())
);

DROP POLICY IF EXISTS "support_tickets_update_policy" ON public.support_tickets;
CREATE POLICY "support_tickets_update_policy" ON public.support_tickets
FOR UPDATE USING (
    public.is_admin()
    OR (user_id = (SELECT auth.uid()) AND status = 'open'::ticket_status)
);

DROP POLICY IF EXISTS "audit_logs_select_policy" ON public.audit_logs;
CREATE POLICY "audit_logs_select_policy" ON public.audit_logs
FOR SELECT USING (
    public.is_admin()
    OR user_id = (SELECT auth.uid())
    OR (
        entity_type = 'shops'::text
        AND EXISTS (
            SELECT 1 FROM public.shops
            WHERE (shops.id)::text = audit_logs.entity_id
              AND shops.owner_id = (SELECT auth.uid())
        )
    )
);

DROP POLICY IF EXISTS "audit_logs_insert_policy" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_policy" ON public.audit_logs
FOR INSERT
TO authenticated
WITH CHECK (
    public.is_admin()
    OR (
        user_id = (SELECT auth.uid())
        AND (
            (
                entity_type <> 'shop_staff'::text
                AND EXISTS (
                    SELECT 1 FROM public.queue_entries qe
                    WHERE (qe.id)::text = audit_logs.entity_id
                      AND (public.is_shop_staff(qe.shop_id) OR public.is_shop_owner(qe.shop_id))
                )
            )
            OR (
                entity_type = 'shop_staff'::text
                AND EXISTS (
                    SELECT 1 FROM public.shop_staff ss
                    WHERE ((ss.user_id)::text = audit_logs.entity_id OR (ss.id)::text = audit_logs.entity_id)
                      AND public.is_shop_owner(ss.shop_id)
                      AND COALESCE(audit_logs.payload->>'shop_id', (ss.shop_id)::text) = (ss.shop_id)::text
                )
            )
        )
    )
);

CREATE INDEX IF NOT EXISTS idx_barbers_user_id ON public.barbers(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_fee_record_id ON public.payments(fee_record_id);
CREATE INDEX IF NOT EXISTS idx_platform_settings_updated_by ON public.platform_settings(updated_by);
CREATE INDEX IF NOT EXISTS idx_profiles_referred_by_id ON public.profiles(referred_by_id);
CREATE INDEX IF NOT EXISTS idx_queue_entries_barber_id ON public.queue_entries(barber_id);
CREATE INDEX IF NOT EXISTS idx_queue_entries_service_id ON public.queue_entries(service_id);
CREATE INDEX IF NOT EXISTS idx_referrals_shop_id ON public.referrals(shop_id);
CREATE INDEX IF NOT EXISTS idx_staff_join_codes_created_by ON public.staff_join_codes(created_by);
CREATE INDEX IF NOT EXISTS idx_staff_join_codes_used_by ON public.staff_join_codes(used_by);

-- 7. Ensure schema permissions, re-enforce Stage B column privileges, and reload PostgREST
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres, anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO postgres, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres, anon, authenticated, service_role;

-- Enforce Stage B least-privilege column restrictions on profiles
REVOKE UPDATE ON public.profiles FROM authenticated, anon, PUBLIC;
REVOKE UPDATE (role) ON public.profiles FROM authenticated, anon, PUBLIC;
REVOKE ALL ON public.profiles FROM anon;
GRANT SELECT, INSERT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, phone, avatar_url, updated_at) ON public.profiles TO authenticated;

-- Enforce least-privilege on Stage H & Stage J tables/functions (after blanket GRANT ALL above)
REVOKE ALL ON public.staff_join_codes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.staff_code_attempts FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.verify_qr_checkin(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_qr_checkin(UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_estimated_wait_time(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_estimated_wait_time(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.owner_create_staff_join_code(UUID, INTEGER, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_create_staff_join_code(UUID, INTEGER, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.owner_revoke_staff_join_code(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_revoke_staff_join_code(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.owner_list_staff_join_codes(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_list_staff_join_codes(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.staff_redeem_shop_join_code(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_redeem_shop_join_code(TEXT) TO authenticated, service_role;

-- Enforce least-privilege on Stage K referrals table & functions
REVOKE ALL ON public.referrals FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.referrals FROM authenticated;
GRANT SELECT ON public.referrals TO authenticated, service_role;

REVOKE ALL ON FUNCTION public._apply_referral_for(UUID, TEXT) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.apply_my_referral(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_my_referral(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.validate_referral_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_referral_code(TEXT) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- Enforce least-privilege on Stage L platform commission tables & functions
REVOKE ALL ON public.platform_settings FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE ON public.platform_settings FROM anon, authenticated;
GRANT SELECT ON public.platform_settings TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public._calculate_commission_amount(NUMERIC, TEXT, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public._calculate_commission_amount(NUMERIC, TEXT, NUMERIC) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.fn_protect_queue_entry_updates() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.complete_service_atomic(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_service_atomic(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_platform_settings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_platform_settings() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.update_platform_settings(TEXT, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_platform_settings(TEXT, NUMERIC, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_commission_summary(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_commission_summary(TEXT, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.generate_fee_statements(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_fee_statements(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.adjust_fee_record(UUID, TEXT, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_fee_record(UUID, TEXT, NUMERIC, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_set_user_role(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(UUID, TEXT) TO authenticated, service_role;

-- Enforce Stage M least-privilege grants for legacy trigger & authenticated-only RPCs
DO $$
DECLARE
  stmt TEXT;
BEGIN
  FOR stmt IN VALUES
    ('REVOKE ALL ON FUNCTION public.fn_compute_queue_entry_billable() FROM PUBLIC, anon, authenticated'),
    ('REVOKE ALL ON FUNCTION public.fn_assign_queue_number() FROM PUBLIC, anon, authenticated'),
    ('REVOKE ALL ON FUNCTION public.fn_handle_shop_status_change() FROM PUBLIC, anon, authenticated'),
    ('REVOKE ALL ON FUNCTION public.fn_prevent_profile_role_escalation() FROM PUBLIC, anon, authenticated'),
    ('REVOKE ALL ON FUNCTION public.fn_protect_fee_record_updates() FROM PUBLIC, anon, authenticated'),
    ('REVOKE ALL ON FUNCTION public.fn_protect_shop_updates() FROM PUBLIC, anon, authenticated'),
    ('REVOKE ALL ON FUNCTION public.admin_adjust_fee_record(UUID, fee_status, NUMERIC, TEXT) FROM PUBLIC, anon'),
    ('GRANT EXECUTE ON FUNCTION public.admin_adjust_fee_record(UUID, fee_status, NUMERIC, TEXT) TO authenticated, service_role'),
    ('REVOKE ALL ON FUNCTION public.dispute_fee_record(UUID, TEXT) FROM PUBLIC, anon'),
    ('GRANT EXECUTE ON FUNCTION public.dispute_fee_record(UUID, TEXT) TO authenticated, service_role'),
    ('REVOKE ALL ON FUNCTION public.generate_monthly_fee_record(UUID, TEXT) FROM PUBLIC, anon'),
    ('GRANT EXECUTE ON FUNCTION public.generate_monthly_fee_record(UUID, TEXT) TO authenticated, service_role'),
    ('REVOKE ALL ON FUNCTION public.process_fee_payment(UUID, TEXT, TEXT) FROM PUBLIC, anon'),
    ('GRANT EXECUTE ON FUNCTION public.process_fee_payment(UUID, TEXT, TEXT) TO authenticated, service_role'),
    ('REVOKE ALL ON FUNCTION public.join_queue(UUID, UUID, UUID) FROM PUBLIC, anon'),
    ('GRANT EXECUTE ON FUNCTION public.join_queue(UUID, UUID, UUID) TO authenticated, service_role'),
    ('REVOKE ALL ON FUNCTION public.log_staff_audit_event(TEXT, TEXT, JSONB) FROM PUBLIC, anon'),
    ('GRANT EXECUTE ON FUNCTION public.log_staff_audit_event(TEXT, TEXT, JSONB) TO authenticated, service_role'),
    ('REVOKE ALL ON FUNCTION public.start_service_atomic(UUID, UUID) FROM PUBLIC, anon'),
    ('GRANT EXECUTE ON FUNCTION public.start_service_atomic(UUID, UUID) TO authenticated, service_role'),
    ('REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon'),
    ('GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated, service_role')
  LOOP
    BEGIN
      EXECUTE stmt;
    EXCEPTION WHEN undefined_function THEN NULL;
    END;
  END LOOP;
END $$;

-- ============================================================================
-- Short Customer IDs (QC-XXXXXX) & Walk-In Customer Lookup RPCs
-- ============================================================================
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS customer_code TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_customer_code
    ON public.profiles (UPPER(customer_code))
    WHERE customer_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_customer_role
    ON public.profiles (role)
    WHERE role = 'customer'::user_role;

CREATE OR REPLACE FUNCTION public.generate_unique_customer_code()
RETURNS TEXT AS $$
DECLARE
    v_candidate TEXT;
    v_attempts INTEGER := 0;
BEGIN
    LOOP
        v_attempts := v_attempts + 1;
        v_candidate := 'QC-' || LPAD((FLOOR(random() * 900000) + 100000)::INTEGER::TEXT, 6, '0');
        EXIT WHEN NOT EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE UPPER(p.customer_code) = v_candidate
        );
        IF v_attempts >= 50 THEN
            v_candidate := 'QC-' || UPPER(SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 6));
            EXIT WHEN NOT EXISTS (
                SELECT 1 FROM public.profiles p
                WHERE UPPER(p.customer_code) = v_candidate
            );
        END IF;
    END LOOP;

    RETURN v_candidate;
END;
$$ LANGUAGE plpgsql VOLATILE SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.generate_unique_customer_code() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_assign_customer_code()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.customer_code IS NOT NULL THEN
        NEW.customer_code := UPPER(TRIM(NEW.customer_code));
    END IF;

    IF NEW.role = 'customer'::user_role AND (NEW.customer_code IS NULL OR NEW.customer_code = '') THEN
        NEW.customer_code := public.generate_unique_customer_code();
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.fn_assign_customer_code() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_assign_customer_code ON public.profiles;
CREATE TRIGGER trg_assign_customer_code
BEFORE INSERT OR UPDATE OF role, customer_code ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.fn_assign_customer_code();

UPDATE public.profiles
SET customer_code = public.generate_unique_customer_code()
WHERE role = 'customer'::user_role
  AND (customer_code IS NULL OR TRIM(customer_code) = '');

CREATE OR REPLACE FUNCTION public.lookup_customer_by_code(
    p_shop_id UUID,
    p_query TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID;
    v_query TEXT;
    v_upper TEXT;
    v_code_query TEXT;
    v_digits TEXT;
    v_results JSONB;
BEGIN
    v_caller := (SELECT auth.uid());
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF p_shop_id IS NULL OR NOT (
        public.is_admin()
        OR public.is_shop_owner(p_shop_id)
        OR public.is_shop_staff(p_shop_id)
    ) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop owners or staff can search customers.';
    END IF;

    v_query := TRIM(COALESCE(p_query, ''));
    IF LENGTH(v_query) < 2 THEN
        RETURN '[]'::jsonb;
    END IF;

    v_upper := UPPER(v_query);
    v_code_query := CASE WHEN v_upper LIKE 'QC-%' THEN v_upper ELSE 'QC-' || v_upper END;
    v_digits := REGEXP_REPLACE(v_query, '[^0-9]', '', 'g');

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', m.id,
                'customer_code', m.customer_code,
                'full_name', m.full_name,
                'phone', m.phone,
                'has_active_ticket', m.has_active_ticket
            )
            ORDER BY m.exact_rank ASC, m.full_name ASC
        ),
        '[]'::jsonb
    )
    INTO v_results
    FROM (
        SELECT
            p.id,
            p.customer_code,
            p.full_name,
            p.phone,
            EXISTS (
                SELECT 1 FROM public.queue_entries qe
                WHERE qe.customer_id = p.id
                  AND qe.status IN ('waiting', 'in_service')
            ) AS has_active_ticket,
            CASE
                WHEN UPPER(p.customer_code) IN (v_upper, v_code_query) THEN 0
                WHEN UPPER(p.customer_code) LIKE v_upper || '%'
                     OR (LENGTH(v_digits) >= 3 AND UPPER(p.customer_code) LIKE 'QC-' || v_digits || '%') THEN 1
                ELSE 2
            END AS exact_rank
        FROM public.profiles p
        WHERE p.role = 'customer'::user_role
          AND p.customer_code IS NOT NULL
          AND (
              UPPER(p.customer_code) = v_upper
              OR UPPER(p.customer_code) = v_code_query
              OR (LENGTH(v_upper) >= 4 AND UPPER(p.customer_code) LIKE v_upper || '%')
              OR (LENGTH(v_digits) >= 3 AND UPPER(p.customer_code) LIKE 'QC-' || v_digits || '%')
              OR p.full_name ILIKE '%' || v_query || '%'
              OR (
                  LENGTH(v_digits) >= 4
                  AND REGEXP_REPLACE(COALESCE(p.phone, ''), '[^0-9]', '', 'g') LIKE '%' || v_digits || '%'
              )
          )
        ORDER BY exact_rank ASC, p.full_name ASC
        LIMIT 8
    ) m;

    RETURN v_results;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.lookup_customer_by_code(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lookup_customer_by_code(UUID, TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.add_walkin_customer(
    p_shop_id UUID,
    p_service_id UUID,
    p_guest_name TEXT DEFAULT NULL,
    p_customer_id UUID DEFAULT NULL,
    p_barber_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID;
    v_cust RECORD;
    v_final_name TEXT;
    v_final_phone TEXT := NULL;
    v_new_id UUID;
    v_queue_number INTEGER;
    v_saved_customer_id UUID;
    v_saved_name TEXT;
BEGIN
    v_caller := (SELECT auth.uid());
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF p_shop_id IS NULL OR NOT (
        public.is_admin()
        OR public.is_shop_owner(p_shop_id)
        OR public.is_shop_staff(p_shop_id)
    ) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop owners or staff can add walk-in customers.';
    END IF;

    IF p_customer_id IS NOT NULL THEN
        SELECT id, full_name, phone, customer_code
        INTO v_cust
        FROM public.profiles
        WHERE id = p_customer_id
          AND role = 'customer'::user_role;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Customer account not found for the selected Customer ID.';
        END IF;

        IF EXISTS (
            SELECT 1 FROM public.queue_entries
            WHERE customer_id = p_customer_id
              AND status IN ('waiting', 'in_service')
        ) THEN
            RAISE EXCEPTION 'This customer already holds an active queue ticket.';
        END IF;

        v_final_name := COALESCE(NULLIF(TRIM(p_guest_name), ''), v_cust.full_name);
        v_final_phone := v_cust.phone;
    ELSE
        v_final_name := TRIM(COALESCE(p_guest_name, ''));
        IF v_final_name = '' THEN
            RAISE EXCEPTION 'Please enter a customer name or select a Customer ID.';
        END IF;
        IF v_final_name !~* '\(walk-in\)$' THEN
            v_final_name := v_final_name || ' (Walk-in)';
        END IF;
    END IF;

    INSERT INTO public.queue_entries (
        shop_id,
        customer_id,
        service_id,
        barber_id,
        guest_name,
        guest_phone,
        is_walkin,
        is_billable,
        checked_in_at,
        status
    )
    VALUES (
        p_shop_id,
        p_customer_id,
        p_service_id,
        p_barber_id,
        v_final_name,
        v_final_phone,
        true,
        false,
        timezone('utc'::text, now()),
        'waiting'
    )
    RETURNING id, queue_number, customer_id, guest_name
    INTO v_new_id, v_queue_number, v_saved_customer_id, v_saved_name;

    RETURN jsonb_build_object(
        'success', true,
        'id', v_new_id,
        'queue_number', v_queue_number,
        'customer_id', v_saved_customer_id,
        'guest_name', v_saved_name
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.add_walkin_customer(UUID, UUID, TEXT, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_walkin_customer(UUID, UUID, TEXT, UUID, UUID) TO authenticated, service_role;

-- ============================================================================
-- Customer Privacy Settings (Hide Name & Phone from Shop Owner/Staff)
-- ============================================================================
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS hide_name_from_shop BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS hide_phone_from_shop BOOLEAN NOT NULL DEFAULT false;

REVOKE UPDATE ON public.profiles FROM authenticated, anon, PUBLIC;
REVOKE UPDATE (role) ON public.profiles FROM authenticated, anon, PUBLIC;
REVOKE ALL ON public.profiles FROM anon;
GRANT SELECT, INSERT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, phone, avatar_url, hide_name_from_shop, hide_phone_from_shop, updated_at)
    ON public.profiles TO authenticated;

DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
CREATE POLICY "profiles_select_policy" ON public.profiles
FOR SELECT USING (
    id = (SELECT auth.uid())
    OR public.is_admin()
    OR EXISTS (
        SELECT 1 FROM public.shop_staff ss
        WHERE ss.user_id = profiles.id
          AND (public.is_shop_owner(ss.shop_id) OR public.is_shop_staff(ss.shop_id))
    )
);

CREATE OR REPLACE FUNCTION public.lookup_customer_by_code(
    p_shop_id UUID,
    p_query TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID;
    v_query TEXT;
    v_upper TEXT;
    v_code_query TEXT;
    v_digits TEXT;
    v_results JSONB;
BEGIN
    v_caller := (SELECT auth.uid());
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF p_shop_id IS NULL OR NOT (
        public.is_admin()
        OR public.is_shop_owner(p_shop_id)
        OR public.is_shop_staff(p_shop_id)
    ) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop owners or staff can search customers.';
    END IF;

    v_query := TRIM(COALESCE(p_query, ''));
    IF LENGTH(v_query) < 2 THEN
        RETURN '[]'::jsonb;
    END IF;

    v_upper := UPPER(v_query);
    v_code_query := CASE WHEN v_upper LIKE 'QC-%' THEN v_upper ELSE 'QC-' || v_upper END;
    v_digits := REGEXP_REPLACE(v_query, '[^0-9]', '', 'g');

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'id', m.id,
                'customer_code', m.customer_code,
                'full_name', m.display_name,
                'phone', m.display_phone,
                'hide_name_from_shop', m.hide_name_from_shop,
                'hide_phone_from_shop', m.hide_phone_from_shop,
                'has_active_ticket', m.has_active_ticket
            )
            ORDER BY m.exact_rank ASC, m.display_name ASC, m.customer_code ASC
        ),
        '[]'::jsonb
    )
    INTO v_results
    FROM (
        SELECT
            p.id,
            p.customer_code,
            p.hide_name_from_shop,
            p.hide_phone_from_shop,
            CASE WHEN p.hide_name_from_shop THEN 'Private Customer' ELSE p.full_name END AS display_name,
            CASE WHEN p.hide_phone_from_shop THEN NULL ELSE p.phone END AS display_phone,
            EXISTS (
                SELECT 1 FROM public.queue_entries qe
                WHERE qe.customer_id = p.id
                  AND qe.status IN ('waiting', 'in_service')
            ) AS has_active_ticket,
            CASE
                WHEN UPPER(p.customer_code) IN (v_upper, v_code_query) THEN 0
                WHEN UPPER(p.customer_code) LIKE v_upper || '%'
                     OR (LENGTH(v_digits) >= 3 AND UPPER(p.customer_code) LIKE 'QC-' || v_digits || '%') THEN 1
                ELSE 2
            END AS exact_rank
        FROM public.profiles p
        WHERE p.role = 'customer'::user_role
          AND p.customer_code IS NOT NULL
          AND (
              UPPER(p.customer_code) = v_upper
              OR UPPER(p.customer_code) = v_code_query
              OR (LENGTH(v_upper) >= 4 AND UPPER(p.customer_code) LIKE v_upper || '%')
              OR (LENGTH(v_digits) >= 3 AND UPPER(p.customer_code) LIKE 'QC-' || v_digits || '%')
              OR (NOT p.hide_name_from_shop AND p.full_name ILIKE '%' || v_query || '%')
              OR (
                  NOT p.hide_phone_from_shop
                  AND LENGTH(v_digits) >= 4
                  AND REGEXP_REPLACE(COALESCE(p.phone, ''), '[^0-9]', '', 'g') LIKE '%' || v_digits || '%'
              )
          )
        ORDER BY exact_rank ASC,
                 (CASE WHEN p.hide_name_from_shop THEN 'Private Customer' ELSE p.full_name END) ASC,
                 p.customer_code ASC
        LIMIT 8
    ) m;

    RETURN v_results;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.lookup_customer_by_code(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lookup_customer_by_code(UUID, TEXT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.add_walkin_customer(
    p_shop_id UUID,
    p_service_id UUID,
    p_guest_name TEXT DEFAULT NULL,
    p_customer_id UUID DEFAULT NULL,
    p_barber_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID;
    v_cust RECORD;
    v_final_name TEXT;
    v_final_phone TEXT := NULL;
    v_new_id UUID;
    v_queue_number INTEGER;
    v_saved_customer_id UUID;
    v_saved_name TEXT;
BEGIN
    v_caller := (SELECT auth.uid());
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF p_shop_id IS NULL OR NOT (
        public.is_admin()
        OR public.is_shop_owner(p_shop_id)
        OR public.is_shop_staff(p_shop_id)
    ) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop owners or staff can add walk-in customers.';
    END IF;

    IF p_customer_id IS NOT NULL THEN
        SELECT id, full_name, phone, customer_code, hide_name_from_shop, hide_phone_from_shop
        INTO v_cust
        FROM public.profiles
        WHERE id = p_customer_id
          AND role = 'customer'::user_role;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Customer account not found for the selected Customer ID.';
        END IF;

        IF EXISTS (
            SELECT 1 FROM public.queue_entries
            WHERE customer_id = p_customer_id
              AND status IN ('waiting', 'in_service')
        ) THEN
            RAISE EXCEPTION 'This customer already holds an active queue ticket.';
        END IF;

        v_final_name := CASE
            WHEN v_cust.hide_name_from_shop THEN 'Private Customer'
            ELSE COALESCE(NULLIF(TRIM(p_guest_name), ''), v_cust.full_name)
        END;
        v_final_phone := CASE
            WHEN v_cust.hide_phone_from_shop THEN NULL
            ELSE v_cust.phone
        END;
    ELSE
        v_final_name := TRIM(COALESCE(p_guest_name, ''));
        IF v_final_name = '' THEN
            RAISE EXCEPTION 'Please enter a customer name or select a Customer ID.';
        END IF;
        IF v_final_name !~* '\(walk-in\)$' THEN
            v_final_name := v_final_name || ' (Walk-in)';
        END IF;
    END IF;

    INSERT INTO public.queue_entries (
        shop_id,
        customer_id,
        service_id,
        barber_id,
        guest_name,
        guest_phone,
        is_walkin,
        is_billable,
        checked_in_at,
        status
    )
    VALUES (
        p_shop_id,
        p_customer_id,
        p_service_id,
        p_barber_id,
        v_final_name,
        v_final_phone,
        true,
        false,
        timezone('utc'::text, now()),
        'waiting'
    )
    RETURNING id, queue_number, customer_id, guest_name
    INTO v_new_id, v_queue_number, v_saved_customer_id, v_saved_name;

    RETURN jsonb_build_object(
        'success', true,
        'id', v_new_id,
        'queue_number', v_queue_number,
        'customer_id', v_saved_customer_id,
        'guest_name', v_saved_name
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.add_walkin_customer(UUID, UUID, TEXT, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_walkin_customer(UUID, UUID, TEXT, UUID, UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_shop_queue_entries(
    p_shop_id UUID,
    p_statuses TEXT[] DEFAULT NULL,
    p_since TIMESTAMPTZ DEFAULT NULL,
    p_order_desc BOOLEAN DEFAULT false
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID;
    v_is_admin BOOLEAN;
    v_results JSONB;
BEGIN
    v_caller := (SELECT auth.uid());
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    v_is_admin := public.is_admin();

    IF p_shop_id IS NULL OR NOT (
        v_is_admin
        OR public.is_shop_owner(p_shop_id)
        OR public.is_shop_staff(p_shop_id)
    ) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop owners or staff can view shop queue entries.';
    END IF;

    SELECT COALESCE(
        jsonb_agg(row_data.payload ORDER BY row_data.sort_desc_ts DESC, row_data.sort_asc_num ASC, row_data.sort_asc_ts ASC),
        '[]'::jsonb
    )
    INTO v_results
    FROM (
        SELECT
            CASE WHEN p_order_desc THEN COALESCE(qe.completed_at, qe.created_at) ELSE NULL::timestamptz END AS sort_desc_ts,
            CASE WHEN NOT p_order_desc THEN qe.queue_number ELSE 0 END AS sort_asc_num,
            CASE WHEN NOT p_order_desc THEN qe.created_at ELSE NULL::timestamptz END AS sort_asc_ts,
            jsonb_build_object(
                'id', qe.id,
                'shop_id', qe.shop_id,
                'customer_id', qe.customer_id,
                'barber_id', qe.barber_id,
                'service_id', qe.service_id,
                'guest_name', CASE
                    WHEN c.id IS NOT NULL AND c.hide_name_from_shop AND NOT v_is_admin THEN 'Private Customer'
                    ELSE qe.guest_name
                END,
                'guest_phone', CASE
                    WHEN c.id IS NOT NULL AND c.hide_phone_from_shop AND NOT v_is_admin THEN NULL
                    ELSE qe.guest_phone
                END,
                'queue_number', qe.queue_number,
                'status', qe.status,
                'qr_code_token', qe.qr_code_token,
                'checked_in_at', qe.checked_in_at,
                'called_at', qe.called_at,
                'completed_at', qe.completed_at,
                'is_walkin', qe.is_walkin,
                'is_billable', qe.is_billable,
                'platform_fee_inr', qe.platform_fee_inr,
                'queue_date', qe.queue_date,
                'created_at', qe.created_at,
                'updated_at', qe.updated_at,
                'service', CASE WHEN s.id IS NULL THEN NULL ELSE to_jsonb(s) END,
                'barber', CASE WHEN b.id IS NULL THEN NULL ELSE to_jsonb(b) END,
                'customer', CASE
                    WHEN c.id IS NULL THEN NULL
                    ELSE jsonb_build_object(
                        'id', c.id,
                        'role', c.role,
                        'full_name', CASE
                            WHEN c.hide_name_from_shop AND NOT v_is_admin THEN 'Private Customer'
                            ELSE c.full_name
                        END,
                        'phone', CASE
                            WHEN c.hide_phone_from_shop AND NOT v_is_admin THEN NULL
                            ELSE c.phone
                        END,
                        'avatar_url', CASE
                            WHEN c.hide_name_from_shop AND NOT v_is_admin THEN NULL
                            ELSE c.avatar_url
                        END,
                        'customer_code', c.customer_code,
                        'hide_name_from_shop', c.hide_name_from_shop,
                        'hide_phone_from_shop', c.hide_phone_from_shop,
                        'created_at', c.created_at,
                        'updated_at', c.updated_at
                    )
                END
            ) AS payload
        FROM public.queue_entries qe
        LEFT JOIN public.services s ON s.id = qe.service_id
        LEFT JOIN public.barbers b ON b.id = qe.barber_id
        LEFT JOIN public.profiles c ON c.id = qe.customer_id
        WHERE qe.shop_id = p_shop_id
          AND (p_statuses IS NULL OR qe.status::text = ANY(p_statuses))
          AND (
              p_since IS NULL
              OR qe.completed_at >= p_since
              OR (qe.completed_at IS NULL AND qe.created_at >= p_since)
          )
    ) row_data;

    RETURN v_results;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.get_shop_queue_entries(UUID, TEXT[], TIMESTAMPTZ, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_shop_queue_entries(UUID, TEXT[], TIMESTAMPTZ, BOOLEAN) TO authenticated, service_role;

-- ============================================================================
-- Staff Leave Owner Shop RPCs (Preserve Staff Accounts)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.owner_release_staff_from_shop(
    p_shop_id UUID,
    p_barber_id UUID DEFAULT NULL,
    p_staff_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID;
    v_barber_id UUID := p_barber_id;
    v_staff_user_id UUID := NULL;
BEGIN
    v_caller := (SELECT auth.uid());
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF p_shop_id IS NULL OR NOT (
        public.is_admin()
        OR public.is_shop_owner(p_shop_id)
    ) THEN
        RAISE EXCEPTION 'Unauthorized: Only the shop owner or a platform admin can remove a staff member from this shop.';
    END IF;

    IF p_barber_id IS NOT NULL THEN
        SELECT id, user_id
        INTO v_barber_id, v_staff_user_id
        FROM public.barbers
        WHERE id = p_barber_id
          AND shop_id = p_shop_id;
    END IF;

    IF p_staff_id IS NOT NULL AND v_staff_user_id IS NULL THEN
        SELECT user_id
        INTO v_staff_user_id
        FROM public.shop_staff
        WHERE id = p_staff_id
          AND shop_id = p_shop_id;
    END IF;

    IF v_barber_id IS NULL AND v_staff_user_id IS NULL AND p_staff_id IS NULL THEN
        RAISE EXCEPTION 'Staff or barber record not found in this shop.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.queue_entries qe
        WHERE qe.shop_id = p_shop_id
          AND qe.status = 'in_service'
          AND (
              (v_barber_id IS NOT NULL AND qe.barber_id = v_barber_id)
              OR (
                  v_staff_user_id IS NOT NULL
                  AND qe.barber_id IN (
                      SELECT b.id FROM public.barbers b
                      WHERE b.shop_id = p_shop_id AND b.user_id = v_staff_user_id
                  )
              )
          )
    ) THEN
        RAISE EXCEPTION 'Finish the active in-chair customer before this staff member leaves the shop.';
    END IF;

    IF p_staff_id IS NOT NULL THEN
        DELETE FROM public.shop_staff
        WHERE id = p_staff_id
          AND shop_id = p_shop_id;
    END IF;

    IF v_staff_user_id IS NOT NULL THEN
        DELETE FROM public.shop_staff
        WHERE shop_id = p_shop_id
          AND user_id = v_staff_user_id;

        DELETE FROM public.barbers
        WHERE shop_id = p_shop_id
          AND user_id = v_staff_user_id;
    END IF;

    IF v_barber_id IS NOT NULL THEN
        DELETE FROM public.barbers
        WHERE id = v_barber_id
          AND shop_id = p_shop_id;
    END IF;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
        v_caller,
        'STAFF_LEFT_OWNER_SHOP',
        'shop_staff',
        COALESCE(v_staff_user_id, v_barber_id, p_staff_id)::text,
        jsonb_build_object(
            'shop_id', p_shop_id,
            'barber_id', v_barber_id,
            'staff_user_id', v_staff_user_id,
            'initiated_by', 'owner',
            'account_preserved', true
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'shop_id', p_shop_id,
        'barber_id', v_barber_id,
        'staff_user_id', v_staff_user_id
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.owner_release_staff_from_shop(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_release_staff_from_shop(UUID, UUID, UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.staff_leave_shop(
    p_shop_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
    v_user_id UUID;
    v_shop_id UUID := p_shop_id;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    IF v_shop_id IS NULL THEN
        SELECT shop_id
        INTO v_shop_id
        FROM public.shop_staff
        WHERE user_id = v_user_id
        ORDER BY created_at DESC
        LIMIT 1;
    END IF;

    IF v_shop_id IS NULL THEN
        SELECT shop_id
        INTO v_shop_id
        FROM public.barbers
        WHERE user_id = v_user_id
        ORDER BY created_at DESC
        LIMIT 1;
    END IF;

    IF v_shop_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', true,
            'shop_id', NULL,
            'message', 'You are not currently assigned to any shop.'
        );
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.queue_entries qe
        JOIN public.barbers b ON b.id = qe.barber_id
        WHERE qe.shop_id = v_shop_id
          AND b.shop_id = v_shop_id
          AND b.user_id = v_user_id
          AND qe.status = 'in_service'
    ) THEN
        RAISE EXCEPTION 'Finish your current customer first before leaving the shop.';
    END IF;

    DELETE FROM public.shop_staff
    WHERE shop_id = v_shop_id
      AND user_id = v_user_id;

    DELETE FROM public.barbers
    WHERE shop_id = v_shop_id
      AND user_id = v_user_id;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
        v_user_id,
        'STAFF_LEFT_OWNER_SHOP',
        'shop_staff',
        v_shop_id::text,
        jsonb_build_object(
            'shop_id', v_shop_id,
            'staff_user_id', v_user_id,
            'initiated_by', 'staff',
            'account_preserved', true
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'shop_id', v_shop_id
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.staff_leave_shop(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_leave_shop(UUID) TO authenticated, service_role;

-- ============================================================================
-- Admin Account Deletion RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_delete_user_account(
    p_user_id UUID
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID;
    v_target RECORD;
    v_admin_count INTEGER;
    v_owned_shop_ids UUID[];
BEGIN
    v_caller := (SELECT auth.uid());
    IF v_caller IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHENTICATED',
            'message', 'Authentication required.'
        );
    END IF;

    IF NOT public.is_admin() THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'UNAUTHORIZED',
            'message', 'Only platform administrators can delete user accounts.'
        );
    END IF;

    IF p_user_id IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_USER',
            'message', 'Target user ID is required.'
        );
    END IF;

    IF p_user_id = v_caller THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'SELF_DELETE_FORBIDDEN',
            'message', 'You cannot delete your own active administrator account.'
        );
    END IF;

    SELECT id, role, full_name
    INTO v_target
    FROM public.profiles
    WHERE id = p_user_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'NOT_FOUND',
            'message', 'Target user profile was not found.'
        );
    END IF;

    IF v_target.role = 'admin'::user_role THEN
        SELECT COUNT(*) INTO v_admin_count
        FROM public.profiles
        WHERE role = 'admin'::user_role;

        IF COALESCE(v_admin_count, 0) <= 1 THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'LAST_ADMIN_PROTECTED',
                'message', 'Cannot delete the only remaining platform administrator.'
            );
        END IF;
    END IF;

    DELETE FROM public.barbers WHERE user_id = p_user_id;

    SELECT ARRAY_AGG(id)
    INTO v_owned_shop_ids
    FROM public.shops
    WHERE owner_id = p_user_id;

    IF v_owned_shop_ids IS NOT NULL AND array_length(v_owned_shop_ids, 1) > 0 THEN
        DELETE FROM public.queue_entries WHERE shop_id = ANY(v_owned_shop_ids);
        DELETE FROM public.shops WHERE id = ANY(v_owned_shop_ids);
    END IF;

    DELETE FROM auth.users WHERE id = p_user_id;
    DELETE FROM public.profiles WHERE id = p_user_id;

    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
    VALUES (
        v_caller,
        'ACCOUNT_DELETED_BY_ADMIN',
        'profiles',
        p_user_id::text,
        jsonb_build_object(
            'deleted_user_id', p_user_id,
            'deleted_name', v_target.full_name,
            'deleted_role', v_target.role
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'deleted_user_id', p_user_id,
        'full_name', v_target.full_name,
        'role', v_target.role
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION public.admin_delete_user_account(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_user_account(UUID) TO authenticated, service_role;

-- ============================================================================
-- Stage N (20261212000005): Recoverable Account Lifecycle & Safety Guards
-- ============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS account_state TEXT NOT NULL DEFAULT 'active'
    CHECK (account_state IN ('active', 'suspended', 'deactivated', 'deletion_requested')),
  ADD COLUMN IF NOT EXISTS recovery_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS access_revoked_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.account_policy (
  singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
  recovery_days INT NOT NULL DEFAULT 30 CHECK (recovery_days BETWEEN 1 AND 365)
);
INSERT INTO public.account_policy DEFAULT VALUES ON CONFLICT DO NOTHING;
ALTER TABLE public.account_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_policy FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.account_active() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT FROM public.profiles p WHERE p.id = auth.uid() AND p.account_state = 'active'
    AND (p.access_revoked_at IS NULL OR
      COALESCE((auth.jwt()->>'iat')::bigint, 0) > EXTRACT(EPOCH FROM p.access_revoked_at))
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.account_active() AND EXISTS (
    SELECT FROM public.profiles WHERE id = auth.uid() AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.require_active_account() RETURNS VOID
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.account_active() THEN
    RAISE EXCEPTION 'Account access restricted' USING ERRCODE = '42501';
  END IF;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticator') THEN
    IF NOT EXISTS (
      SELECT FROM pg_db_role_setting s, unnest(s.setconfig) setting
      WHERE setrole = 'authenticator'::regrole
        AND setdatabase IN (0, (SELECT oid FROM pg_database WHERE datname = current_database()))
        AND setting LIKE 'pgrst.db_pre_request=%public.require_active_account%'
    ) THEN
      EXECUTE format('ALTER ROLE authenticator IN DATABASE %I SET pgrst.db_pre_request = %L',
        current_database(), 'public.require_active_account');
    END IF;
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.require_active_account(), public.account_active() TO authenticated, anon, service_role;

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT n.nspname, c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relrowsecurity AND c.relkind IN ('r', 'p') AND
      (n.nspname = 'public' OR (n.nspname = 'storage' AND c.relname = 'objects'))
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS qc_active_access ON %I.%I', r.nspname, r.relname);
    EXECUTE format('CREATE POLICY qc_active_access ON %I.%I AS RESTRICTIVE FOR ALL TO authenticated
      USING ((SELECT public.account_active())) WITH CHECK ((SELECT public.account_active()))', r.nspname, r.relname);
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_profile_lifecycle() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF tg_op = 'INSERT' THEN
    IF new.account_state <> 'active' OR new.recovery_until IS NOT NULL OR new.access_revoked_at IS NOT NULL THEN
      RAISE EXCEPTION 'Invalid initial access state';
    END IF;
    RETURN new;
  END IF;
  IF tg_op = 'DELETE' THEN
    IF current_user IN ('anon', 'authenticated') THEN RAISE EXCEPTION 'Use a deletion request'; END IF;
  ELSIF current_user IN ('anon', 'authenticated') AND
      (new.account_state, new.recovery_until, new.access_revoked_at) IS DISTINCT FROM
      (old.account_state, old.recovery_until, old.access_revoked_at) THEN
    RAISE EXCEPTION 'Account state requires an administrative operation';
  END IF;
  IF old.role = 'admin' AND old.account_state = 'active' AND
     (tg_op = 'DELETE' OR new.role <> 'admin' OR new.account_state <> 'active') THEN
    PERFORM pg_advisory_xact_lock(19870221);
    IF old.id = auth.uid() OR NOT EXISTS (
      SELECT FROM public.profiles WHERE role = 'admin' AND account_state = 'active' AND id <> old.id
    ) THEN RAISE EXCEPTION 'Cannot remove yourself or the last active administrator'; END IF;
  END IF;
  IF tg_op = 'DELETE' THEN RETURN old; END IF;
  RETURN new;
END;
$$;
DROP TRIGGER IF EXISTS guard_profile_lifecycle ON public.profiles;
CREATE TRIGGER guard_profile_lifecycle BEFORE INSERT OR UPDATE OR DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_lifecycle();

CREATE OR REPLACE FUNCTION public.admin_account_preview(p_user_id UUID) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Administrator required'; END IF;
  RETURN (SELECT jsonb_build_object(
    'state', p.account_state, 'recovery_until', p.recovery_until,
    'days', (SELECT recovery_days FROM public.account_policy),
    'shops', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'name', name)) FROM public.shops WHERE owner_id = p.id), '[]'),
    'tickets', (SELECT count(*) FROM public.queue_entries q WHERE q.customer_id = p.id
      OR q.shop_id IN (SELECT id FROM public.shops WHERE owner_id = p.id)),
    'staff_links', (SELECT count(*) FROM public.shop_staff WHERE user_id = p.id)
  ) FROM public.profiles p WHERE p.id = p_user_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_account_state(p_user_id UUID, p_state TEXT, p_reason TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  prior public.profiles%ROWTYPE;
  deadline TIMESTAMPTZ;
  caller UUID := auth.uid();
BEGIN
  PERFORM pg_advisory_xact_lock(19870221);
  IF caller IS NULL OR NOT public.account_active() THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO STRICT prior FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF caller = p_user_id THEN
    IF p_state IS DISTINCT FROM 'deletion_requested' OR prior.role = 'admin' THEN
      RAISE EXCEPTION 'Self action forbidden';
    END IF;
  ELSIF NOT public.is_admin() THEN RAISE EXCEPTION 'Administrator required'; END IF;
  IF prior.account_state = p_state THEN RETURN jsonb_build_object('success', true, 'state', p_state); END IF;
  IF prior.account_state = 'deletion_requested' AND
    (p_state <> 'active' OR prior.recovery_until <= now()) THEN
    RAISE EXCEPTION 'Deletion request requires recovery within the configured period or manual review';
  END IF;
  IF p_state = 'deletion_requested' THEN
    SELECT now() + make_interval(days => recovery_days) INTO STRICT deadline FROM public.account_policy;
  END IF;
  PERFORM 1 FROM auth.users WHERE id = p_user_id AND
    (banned_until IS NULL OR banned_until <= now() OR
      (prior.account_state <> 'active' AND banned_until = '9999-12-31 00:00:00+00'::timestamptz)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing login or independent ban requires review'; END IF;
  UPDATE auth.users SET banned_until = CASE WHEN p_state <> 'active' THEN '9999-12-31 00:00:00+00'::timestamptz END
    WHERE id = p_user_id;
  IF p_state <> 'active' THEN DELETE FROM auth.sessions WHERE user_id = p_user_id; END IF;
  UPDATE public.profiles SET account_state = p_state, recovery_until = deadline,
    access_revoked_at = clock_timestamp() WHERE id = p_user_id;
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(caller, 'ACCOUNT_STATE_CHANGED', 'profiles', p_user_id::text,
      jsonb_build_object('previous', prior.account_state, 'state', p_state,
        'reason', left(trim(p_reason), 300), 'recovery_until', deadline));
  RETURN jsonb_build_object('success', true, 'state', p_state, 'recovery_until', deadline);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_user_account(p_user_id UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Administrator required'; END IF;
  RETURN public.admin_set_account_state(p_user_id, 'deletion_requested', 'Administrative deletion request');
END;
$$;

CREATE OR REPLACE FUNCTION public.request_my_account_deletion() RETURNS JSONB
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.admin_set_account_state(auth.uid(), 'deletion_requested', 'User request');
$$;

CREATE OR REPLACE FUNCTION public.admin_transfer_shop(p_shop_id UUID, p_from UUID, p_to UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(19870221);
  IF NOT public.is_admin() OR p_from = p_to THEN RAISE EXCEPTION 'Invalid ownership transfer'; END IF;
  PERFORM 1 FROM public.profiles WHERE id = p_to AND role = 'owner' AND account_state = 'active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Choose an active owner'; END IF;
  UPDATE public.shops SET owner_id = p_to WHERE id = p_shop_id AND owner_id = p_from;
  IF NOT FOUND THEN RAISE EXCEPTION 'Shop ownership changed. Reload the account.'; END IF;
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(auth.uid(), 'OWNERSHIP_TRANSFERRED', 'shops', p_shop_id::text,
      jsonb_build_object('from', p_from, 'to', p_to));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_account_preview(UUID), public.admin_set_account_state(UUID, TEXT, TEXT),
  public.request_my_account_deletion(), public.admin_transfer_shop(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_account_preview(UUID), public.admin_set_account_state(UUID, TEXT, TEXT),
  public.request_my_account_deletion(), public.admin_transfer_shop(UUID, UUID, UUID) TO authenticated;

-- ============================================================================
-- Stage O (20261212000006): Service Snapshots, Convenience Fees & Ledger Tables
-- ============================================================================
ALTER TABLE public.queue_entries
  ADD COLUMN IF NOT EXISTS original_price_paise INTEGER CHECK (original_price_paise >= 0),
  ADD COLUMN IF NOT EXISTS discount_paise INTEGER CHECK (discount_paise >= 0 AND discount_paise <= original_price_paise),
  ADD COLUMN IF NOT EXISTS final_price_paise INTEGER GENERATED ALWAYS AS (original_price_paise - discount_paise) STORED,
  ADD COLUMN IF NOT EXISTS collected_paise INTEGER CHECK (collected_paise BETWEEN 0 AND original_price_paise - discount_paise),
  ADD COLUMN IF NOT EXISTS outstanding_paise INTEGER GENERATED ALWAYS AS (original_price_paise - discount_paise - collected_paise) STORED,
  ADD COLUMN IF NOT EXISTS refund_paise INTEGER CHECK (refund_paise BETWEEN 0 AND collected_paise),
  ADD COLUMN IF NOT EXISTS payment_method TEXT CHECK (payment_method IN ('cash', 'upi')),
  ADD COLUMN IF NOT EXISTS payment_status TEXT CHECK (payment_status IN ('paid', 'unpaid', 'refunded')),
  ADD COLUMN IF NOT EXISTS service_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS fee_paise INTEGER CHECK (fee_paise >= 0),
  ADD COLUMN IF NOT EXISTS fee_collected BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS queue_capacity INTEGER CHECK (queue_capacity > 0);

ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS online_paise INTEGER NOT NULL DEFAULT 500 CHECK (online_paise BETWEEN 0 AND 100000),
  ADD COLUMN IF NOT EXISTS walkin_paise INTEGER NOT NULL DEFAULT 500 CHECK (walkin_paise BETWEEN 0 AND 100000),
  ADD COLUMN IF NOT EXISTS frequency TEXT NOT NULL DEFAULT 'weekly' CHECK (frequency IN ('daily', 'weekly', 'monthly'));

UPDATE public.platform_settings SET commission_value = 0;
ALTER TABLE public.platform_settings DROP CONSTRAINT IF EXISTS commission_retired;
ALTER TABLE public.platform_settings ADD CONSTRAINT commission_retired CHECK (commission_value = 0);

REVOKE EXECUTE ON FUNCTION public.generate_monthly_fee_record, public.process_fee_payment, public.adjust_fee_record, public.complete_service_atomic FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.fee_records FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.generate_fee_statements FROM PUBLIC, authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.update_platform_settings FROM PUBLIC, authenticated, anon;
DROP POLICY IF EXISTS "platform_settings_select_policy" ON public.platform_settings;
REVOKE SELECT ON public.platform_settings FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_fee_policy() RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object('online_paise', online_paise, 'walkin_paise', walkin_paise, 'frequency', frequency) FROM platform_settings WHERE id = 1
$$;

CREATE OR REPLACE FUNCTION public.set_fee_policy(p_online_paise INTEGER, p_walkin_paise INTEGER, p_frequency TEXT) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin required'; END IF;
  UPDATE platform_settings SET online_paise = p_online_paise, walkin_paise = p_walkin_paise, frequency = p_frequency, updated_by = auth.uid(), updated_at = now() WHERE id = 1;
  INSERT INTO audit_logs(user_id, action, entity_type, entity_id, payload) VALUES(auth.uid(), 'FEE_POLICY_CHANGED', 'platform_settings', '1', get_fee_policy());
  RETURN get_fee_policy();
END;
$$;

CREATE TABLE IF NOT EXISTS public.payment_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.profiles,
  shop_id UUID NOT NULL REFERENCES public.shops,
  service_id UUID REFERENCES public.services,
  barber_id UUID REFERENCES public.barbers,
  price_paise INTEGER,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'expired', 'paid', 'refund_pending', 'refunding', 'refunded')),
  last_checked TIMESTAMPTZ,
  provider_link TEXT UNIQUE,
  checkout_url TEXT,
  payment_id TEXT UNIQUE,
  refund_id TEXT UNIQUE,
  gateway_paise INTEGER,
  queue_id UUID UNIQUE REFERENCES public.queue_entries,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '20 minutes'
);
CREATE UNIQUE INDEX IF NOT EXISTS pending_checkout ON public.payment_orders(customer_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS order_history ON public.payment_orders(customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.financial_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops,
  queue_id UUID REFERENCES public.queue_entries,
  order_id UUID REFERENCES public.payment_orders,
  kind TEXT NOT NULL CHECK (kind IN ('walkin', 'settlement', 'online', 'refund', 'reversal')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise <> 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(queue_id, kind),
  UNIQUE(order_id, kind)
);
CREATE INDEX IF NOT EXISTS ledger_history ON public.financial_ledger(shop_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.settlement_disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops,
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 3 AND 1000),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shop_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops,
  category TEXT NOT NULL CHECK (length(trim(category)) BETWEEN 1 AND 100),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS expense_history ON public.shop_expenses(shop_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.shop_reviews (
  queue_id UUID PRIMARY KEY REFERENCES public.queue_entries,
  shop_id UUID NOT NULL REFERENCES public.shops,
  customer_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT CHECK (length(comment) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS review_history ON public.shop_reviews(shop_id, created_at DESC);

DO $$ DECLARE t TEXT; BEGIN
  FOR t IN SELECT unnest(ARRAY['payment_orders', 'financial_ledger', 'settlement_disputes', 'shop_expenses', 'shop_reviews']) LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('DROP POLICY IF EXISTS active_only ON public.%I', t);
    EXECUTE format('CREATE POLICY active_only ON public.%I AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()))', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS own_orders ON public.payment_orders;
CREATE POLICY own_orders ON public.payment_orders FOR SELECT USING (customer_id = auth.uid() OR is_admin());
DROP POLICY IF EXISTS shop_ledger ON public.financial_ledger;
CREATE POLICY shop_ledger ON public.financial_ledger FOR SELECT USING (is_shop_owner(shop_id) OR is_admin());
DROP POLICY IF EXISTS dispute_read ON public.settlement_disputes;
CREATE POLICY dispute_read ON public.settlement_disputes FOR SELECT USING (is_shop_owner(shop_id) OR is_admin());
DROP POLICY IF EXISTS expense_access ON public.shop_expenses;
CREATE POLICY expense_access ON public.shop_expenses FOR ALL USING (is_shop_owner(shop_id)) WITH CHECK (is_shop_owner(shop_id));
GRANT INSERT(shop_id, category, amount_paise) ON public.shop_expenses TO authenticated;
GRANT INSERT(queue_id, shop_id, customer_id, rating, comment) ON public.shop_reviews TO authenticated;
DROP POLICY IF EXISTS review_read ON public.shop_reviews;
CREATE POLICY review_read ON public.shop_reviews FOR SELECT TO authenticated USING (customer_id = auth.uid() OR is_admin());
DROP POLICY IF EXISTS review_insert ON public.shop_reviews;
CREATE POLICY review_insert ON public.shop_reviews FOR INSERT WITH CHECK (customer_id = auth.uid() AND EXISTS (SELECT FROM queue_entries q WHERE q.id = shop_reviews.queue_id AND q.shop_id = shop_reviews.shop_id AND q.customer_id = auth.uid() AND q.status = 'completed'));

REVOKE INSERT, DELETE, UPDATE ON public.queue_entries FROM PUBLIC, anon, authenticated;
GRANT UPDATE(status) ON public.queue_entries TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_with_collection(p_entry_id UUID, p_method TEXT, p_fee_collected BOOLEAN) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE q queue_entries;
BEGIN
  SELECT * INTO STRICT q FROM queue_entries WHERE id = p_entry_id FOR UPDATE;
  IF (is_shop_owner(q.shop_id) OR is_shop_staff(q.shop_id)) IS NOT TRUE THEN RAISE EXCEPTION 'Shop access required'; END IF;
  IF q.status = 'completed' THEN RETURN jsonb_build_object('already_completed', true); END IF;
  IF q.status <> 'in_service' OR p_method IS NULL OR p_method NOT IN ('cash', 'upi', 'unpaid') OR (p_fee_collected AND (p_method = 'unpaid' OR NOT q.is_walkin)) THEN RAISE EXCEPTION 'Invalid collection'; END IF;
  UPDATE queue_entries SET status = 'completed', payment_method = NULLIF(p_method, 'unpaid'),
    payment_status = CASE WHEN p_method = 'unpaid' OR final_price_paise IS NULL THEN 'unpaid' ELSE 'paid' END,
    collected_paise = CASE WHEN p_method = 'unpaid' THEN 0 ELSE final_price_paise END,
    fee_collected = CASE WHEN is_walkin THEN p_fee_collected ELSE fee_collected END WHERE id = q.id;
  IF q.is_walkin AND p_fee_collected AND q.fee_paise > 0 THEN
    INSERT INTO financial_ledger(shop_id, queue_id, kind, amount_paise) VALUES(q.shop_id, q.id, 'walkin', q.fee_paise);
  END IF;
  RETURN jsonb_build_object('success', true, 'entry_id', q.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_shop_queue_entries(
    p_shop_id UUID,
    p_statuses TEXT[] DEFAULT NULL,
    p_since TIMESTAMPTZ DEFAULT NULL,
    p_order_desc BOOLEAN DEFAULT false
)
RETURNS JSONB AS $$
DECLARE
    v_caller UUID;
    v_is_admin BOOLEAN;
    v_results JSONB;
BEGIN
    v_caller := (SELECT auth.uid());
    IF v_caller IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    v_is_admin := public.is_admin();

    IF p_shop_id IS NULL OR NOT (
        v_is_admin
        OR public.is_shop_owner(p_shop_id)
        OR public.is_shop_staff(p_shop_id)
    ) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop owners or staff can view shop queue entries.';
    END IF;

    SELECT COALESCE(
        jsonb_agg(row_data.payload ORDER BY row_data.sort_desc_ts DESC, row_data.sort_asc_num ASC, row_data.sort_asc_ts ASC),
        '[]'::jsonb
    )
    INTO v_results
    FROM (
        SELECT
            CASE WHEN p_order_desc THEN COALESCE(qe.completed_at, qe.created_at) ELSE NULL::timestamptz END AS sort_desc_ts,
            CASE WHEN NOT p_order_desc THEN qe.queue_number ELSE 0 END AS sort_asc_num,
            CASE WHEN NOT p_order_desc THEN qe.created_at ELSE NULL::timestamptz END AS sort_asc_ts,
            jsonb_build_object(
                'id', qe.id,
                'shop_id', qe.shop_id,
                'customer_id', qe.customer_id,
                'barber_id', qe.barber_id,
                'service_id', qe.service_id,
                'guest_name', CASE
                    WHEN c.id IS NOT NULL AND c.hide_name_from_shop AND NOT v_is_admin THEN 'Private Customer'
                    ELSE qe.guest_name
                END,
                'guest_phone', CASE
                    WHEN c.id IS NOT NULL AND c.hide_phone_from_shop AND NOT v_is_admin THEN NULL
                    ELSE qe.guest_phone
                END,
                'queue_number', qe.queue_number,
                'status', qe.status,
                'qr_code_token', qe.qr_code_token,
                'checked_in_at', qe.checked_in_at,
                'original_price_paise', qe.original_price_paise,
                'discount_paise', qe.discount_paise,
                'final_price_paise', qe.final_price_paise,
                'collected_paise', qe.collected_paise,
                'outstanding_paise', qe.outstanding_paise,
                'refund_paise', qe.refund_paise,
                'payment_method', qe.payment_method,
                'payment_status', qe.payment_status,
                'service_started_at', qe.service_started_at,
                'fee_paise', qe.fee_paise,
                'fee_collected', qe.fee_collected,
                'called_at', qe.called_at,
                'completed_at', qe.completed_at,
                'is_walkin', qe.is_walkin,
                'is_billable', qe.is_billable,
                'platform_fee_inr', qe.platform_fee_inr,
                'queue_date', qe.queue_date,
                'created_at', qe.created_at,
                'updated_at', qe.updated_at,
                'service', CASE WHEN s.id IS NULL THEN NULL ELSE to_jsonb(s) END,
                'barber', CASE WHEN b.id IS NULL THEN NULL ELSE to_jsonb(b) END,
                'customer', CASE
                    WHEN c.id IS NULL THEN NULL
                    ELSE jsonb_build_object(
                        'id', c.id,
                        'role', c.role,
                        'full_name', CASE
                            WHEN c.hide_name_from_shop AND NOT v_is_admin THEN 'Private Customer'
                            ELSE c.full_name
                        END,
                        'phone', CASE
                            WHEN c.hide_phone_from_shop AND NOT v_is_admin THEN NULL
                            ELSE c.phone
                        END,
                        'avatar_url', CASE
                            WHEN c.hide_name_from_shop AND NOT v_is_admin THEN NULL
                            ELSE c.avatar_url
                        END,
                        'customer_code', c.customer_code,
                        'hide_name_from_shop', c.hide_name_from_shop,
                        'hide_phone_from_shop', c.hide_phone_from_shop,
                        'created_at', c.created_at,
                        'updated_at', c.updated_at
                    )
                END
            ) AS payload
        FROM public.queue_entries qe
        LEFT JOIN public.services s ON s.id = qe.service_id
        LEFT JOIN public.barbers b ON b.id = qe.barber_id
        LEFT JOIN public.profiles c ON c.id = qe.customer_id
        WHERE qe.shop_id = p_shop_id
          AND (p_statuses IS NULL OR qe.status::text = ANY(p_statuses))
          AND (
              p_since IS NULL
              OR qe.completed_at >= p_since
              OR (qe.completed_at IS NULL AND qe.created_at >= p_since)
          )
    ) row_data;

    RETURN v_results;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.get_shop_queue_entries(UUID, TEXT[], TIMESTAMPTZ, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_shop_queue_entries(UUID, TEXT[], TIMESTAMPTZ, BOOLEAN) TO authenticated, service_role;

-- ============================================================================
-- Stage P (20261212000007): Hosted Checkout, Refunds, Settlements & Disputes
-- ============================================================================
CREATE OR REPLACE FUNCTION public.settlement_summary(p_shop_id UUID) RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE tz TEXT; freq TEXT; today DATE;
BEGIN
  IF (is_shop_owner(p_shop_id) OR is_admin()) IS NOT TRUE THEN RAISE EXCEPTION 'Shop access required'; END IF;
  SELECT COALESCE(timezone, 'Asia/Kolkata') INTO tz FROM shops WHERE id = p_shop_id;
  today := (now() AT TIME ZONE tz)::DATE;
  SELECT frequency INTO freq FROM platform_settings WHERE id = 1;
  RETURN (SELECT jsonb_build_object(
    'balance_paise', COALESCE(SUM(amount_paise), 0),
    'collected_paise', COALESCE(SUM(amount_paise) FILTER (WHERE kind = 'walkin'), 0),
    'settled_paise', COALESCE(-SUM(amount_paise) FILTER (WHERE kind = 'settlement'), 0),
    'eligible_count', count(*) FILTER (WHERE kind = 'walkin'),
    'today_paise', COALESCE(SUM(amount_paise) FILTER (WHERE kind = 'walkin' AND (created_at AT TIME ZONE tz)::DATE = today), 0),
    'uncollected_paise', (SELECT COALESCE(SUM(fee_paise), 0) FROM queue_entries WHERE shop_id = p_shop_id AND status = 'completed' AND is_walkin AND NOT fee_collected),
    'next_due', CASE freq WHEN 'daily' THEN today + 1 WHEN 'weekly' THEN date_trunc('week', today)::DATE + 7 ELSE (date_trunc('month', today) + INTERVAL '1 month')::DATE END,
    'frequency', freq,
    'disputes', COALESCE((SELECT jsonb_agg(to_jsonb(t)) FROM (SELECT id, reason, status, created_at FROM settlement_disputes WHERE shop_id = p_shop_id ORDER BY created_at DESC LIMIT 20) t), '[]'),
    'online_paise', (SELECT COALESCE(SUM(amount_paise), 0) FROM financial_ledger WHERE shop_id = p_shop_id AND kind = 'online'),
    'refunded_paise', (SELECT COALESCE(-SUM(amount_paise), 0) FROM financial_ledger WHERE shop_id = p_shop_id AND kind = 'refund'),
    'reversed_paise', COALESCE(-SUM(amount_paise) FILTER (WHERE kind = 'reversal'), 0),
    'entries', COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY created_at DESC) FROM (SELECT id, kind, amount_paise, created_at FROM financial_ledger WHERE shop_id = p_shop_id AND kind IN ('walkin', 'settlement', 'reversal') ORDER BY created_at DESC LIMIT 100) e), '[]'))
    FROM financial_ledger WHERE shop_id = p_shop_id AND kind IN ('walkin', 'settlement', 'reversal'));
END;
$$;

CREATE OR REPLACE FUNCTION public.raise_settlement_dispute(p_shop_id UUID, p_reason TEXT) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF is_shop_owner(p_shop_id) IS NOT TRUE THEN RAISE EXCEPTION 'Owner required'; END IF;
  INSERT INTO settlement_disputes(shop_id, reason) VALUES(p_shop_id, p_reason);
  RETURN '{"success":true}';
END;
$$;

CREATE OR REPLACE FUNCTION public.capture_checkout(ref UUID, link TEXT, payment TEXT, amount INTEGER, charges INTEGER) RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o payment_orders; ticket UUID;
BEGIN
  SELECT * INTO STRICT o FROM payment_orders WHERE id = ref FOR UPDATE;
  IF o.provider_link IS DISTINCT FROM link OR payment IS NULL OR o.amount_paise IS DISTINCT FROM amount THEN RAISE EXCEPTION 'Payment mismatch'; END IF;
  IF o.payment_id = payment THEN RETURN o.status; END IF;
  IF o.payment_id IS NOT NULL THEN RAISE EXCEPTION 'Conflicting payment'; END IF;
  UPDATE payment_orders SET payment_id = payment, gateway_paise = charges, status = 'paid' WHERE id = ref;
  BEGIN
    IF o.expires_at <= now() OR NOT EXISTS (SELECT FROM profiles WHERE id = o.customer_id AND account_state = 'active') THEN RAISE EXCEPTION 'Expired'; END IF;
    PERFORM 1 FROM shops WHERE id = o.shop_id FOR UPDATE;
    IF o.service_id IS NULL THEN
      IF NOT EXISTS (SELECT FROM shops WHERE id = o.shop_id AND owner_id = o.customer_id) OR amount > (SELECT COALESCE(SUM(amount_paise), 0) FROM financial_ledger WHERE shop_id = o.shop_id AND kind IN ('walkin', 'settlement', 'reversal')) THEN RAISE EXCEPTION 'Balance changed'; END IF;
      INSERT INTO financial_ledger(shop_id, order_id, kind, amount_paise) VALUES(o.shop_id, ref, 'settlement', -amount);
    ELSE
      INSERT INTO queue_entries(shop_id, customer_id, service_id, barber_id, is_walkin, status) VALUES(o.shop_id, o.customer_id, o.service_id, o.barber_id, false, 'waiting') RETURNING id INTO ticket;
      UPDATE payment_orders SET queue_id = ticket WHERE id = ref;
      INSERT INTO financial_ledger(shop_id, queue_id, order_id, kind, amount_paise) VALUES(o.shop_id, ticket, ref, 'online', amount);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    UPDATE payment_orders SET status = 'refund_pending' WHERE id = ref;
    RETURN 'refund_pending';
  END;
  RETURN 'paid';
END;
$$;

CREATE OR REPLACE FUNCTION public.queue_refund() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE payment_orders SET status = 'refund_pending' WHERE queue_id = new.id AND status = 'paid';
  RETURN new;
END;
$$;
DROP TRIGGER IF EXISTS on_cancel ON public.queue_entries;
CREATE TRIGGER on_cancel AFTER UPDATE OF status ON public.queue_entries FOR EACH ROW WHEN (new.status IN ('cancelled', 'no_show')) EXECUTE FUNCTION public.queue_refund();

CREATE OR REPLACE FUNCTION public.record_refund(ref UUID, provider_ref TEXT, processed BOOLEAN) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o payment_orders;
BEGIN
  UPDATE payment_orders SET refund_id = provider_ref, status = CASE WHEN processed THEN 'refunded' ELSE 'refunding' END WHERE id = ref AND status IN ('refund_pending', 'refunding') RETURNING * INTO o;
  IF FOUND AND processed AND o.queue_id IS NOT NULL THEN
    INSERT INTO financial_ledger(shop_id, queue_id, order_id, kind, amount_paise) VALUES(o.shop_id, o.queue_id, o.id, 'refund', -o.amount_paise);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_dispute(dispute UUID, decision TEXT, entry UUID DEFAULT NULL) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE d settlement_disputes; item financial_ledger;
BEGIN
  IF is_admin() IS NOT TRUE OR decision NOT IN ('resolved', 'rejected') THEN RAISE EXCEPTION 'Admin decision required'; END IF;
  SELECT * INTO STRICT d FROM settlement_disputes WHERE id = dispute AND status = 'open' FOR UPDATE;
  IF entry IS NOT NULL THEN
    IF decision <> 'resolved' THEN RAISE EXCEPTION 'Cannot reverse a rejected dispute'; END IF;
    PERFORM 1 FROM shops WHERE id = d.shop_id FOR UPDATE;
    SELECT * INTO STRICT item FROM financial_ledger WHERE id = entry AND shop_id = d.shop_id AND kind = 'walkin';
    INSERT INTO financial_ledger(shop_id, queue_id, kind, amount_paise) VALUES(d.shop_id, item.queue_id, 'reversal', -item.amount_paise);
  END IF;
  UPDATE settlement_disputes SET status = decision WHERE id = dispute;
  INSERT INTO audit_logs(user_id, action, entity_type, entity_id, payload) VALUES(auth.uid(), 'SETTLEMENT_DECISION', 'settlement_disputes', dispute::text, jsonb_build_object('decision', decision, 'entry', entry));
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_dispute FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_dispute TO authenticated;
REVOKE ALL ON FUNCTION public.get_fee_policy, public.set_fee_policy, public.settlement_summary, public.raise_settlement_dispute, public.complete_with_collection FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_fee_policy, public.set_fee_policy, public.settlement_summary, public.raise_settlement_dispute, public.complete_with_collection TO authenticated;

-- ============================================================================
-- Stage Q (20261212000008): Staff Chair State & Transaction Triggers
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.staff_breaks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops,
  user_id UUID NOT NULL REFERENCES public.profiles,
  barber_id UUID NOT NULL REFERENCES public.barbers,
  kind TEXT NOT NULL CHECK (kind IN ('break', 'shift_end')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS one_break ON public.staff_breaks(barber_id) WHERE ended_at IS NULL;
ALTER TABLE public.staff_breaks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_breaks FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.staff_breaks TO authenticated;
DROP POLICY IF EXISTS break_access ON public.staff_breaks;
CREATE POLICY break_access ON public.staff_breaks FOR SELECT TO authenticated USING (account_active() AND (user_id = auth.uid() OR is_shop_owner(shop_id)));

CREATE OR REPLACE FUNCTION public.set_chair_state(chair UUID, action TEXT) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE b barbers;
BEGIN
  SELECT * INTO STRICT b FROM barbers WHERE id = chair AND user_id = auth.uid() FOR UPDATE;
  IF NOT account_active() OR NOT is_shop_staff(b.shop_id) THEN RAISE EXCEPTION 'Staff required'; END IF;
  IF action = 'resume' THEN
    UPDATE staff_breaks SET ended_at = now() WHERE barber_id = chair AND user_id = auth.uid() AND ended_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Contact your owner to activate this chair'; END IF;
  ELSE
    IF NOT b.is_active OR EXISTS (SELECT FROM queue_entries WHERE barber_id = chair AND status = 'in_service') THEN RAISE EXCEPTION 'Finish active service first'; END IF;
    INSERT INTO staff_breaks(shop_id, user_id, barber_id, kind) VALUES(b.shop_id, auth.uid(), chair, action);
  END IF;
  UPDATE barbers SET is_active = (action = 'resume') WHERE id = chair;
END;
$$;
REVOKE ALL ON FUNCTION public.set_chair_state FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_chair_state TO authenticated;

CREATE UNIQUE INDEX IF NOT EXISTS notification_once ON public.notifications(user_id, (metadata->>'event_key')) WHERE metadata ? 'event_key';
CREATE INDEX IF NOT EXISTS approved_location ON public.shops(latitude, longitude) WHERE status = 'approved';

-- ============================================================================
-- Stage R (20261212000009): Push Notification Delivery Queue
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.device_push_tokens (
  token TEXT PRIMARY KEY CHECK (token ~ '^(Exponent|Expo)PushToken\[[A-Za-z0-9_-]+\]$'),
  user_id UUID NOT NULL REFERENCES public.profiles,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_devices ON public.device_push_tokens(user_id);

CREATE TABLE IF NOT EXISTS public.notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID NOT NULL REFERENCES public.notifications ON DELETE CASCADE,
  token TEXT NOT NULL REFERENCES public.device_push_tokens ON DELETE CASCADE,
  ticket TEXT,
  attempts INT NOT NULL DEFAULT 0,
  retry_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(notification_id, token)
);
CREATE INDEX IF NOT EXISTS due_delivery ON public.notification_logs(retry_at) WHERE retry_at IS NOT NULL;
ALTER TABLE public.device_push_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.device_push_tokens, public.notification_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.device_push_tokens TO service_role;
GRANT SELECT, UPDATE ON public.notification_logs TO service_role;

CREATE OR REPLACE FUNCTION public.enqueue_delivery() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF new.metadata ? 'event_key' THEN
    INSERT INTO notification_logs(notification_id, token) SELECT new.id, token FROM device_push_tokens WHERE user_id = new.user_id ON CONFLICT DO NOTHING;
  END IF;
  RETURN new;
END;
$$;
DROP TRIGGER IF EXISTS push_event ON public.notifications;
CREATE TRIGGER push_event AFTER INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.enqueue_delivery();

CREATE OR REPLACE FUNCTION public.claim_push() RETURNS TABLE(id UUID, token TEXT, ticket TEXT, attempts INTEGER) LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH due AS (
    SELECT l.id FROM notification_logs l JOIN notifications n ON n.id = l.notification_id
    JOIN device_push_tokens d ON d.token = l.token AND d.user_id = n.user_id JOIN profiles p ON p.id = n.user_id
    WHERE p.account_state = 'active' AND l.retry_at <= now() AND l.attempts < 8 AND n.created_at > now() - INTERVAL '24 hours'
    ORDER BY l.retry_at LIMIT 10 FOR UPDATE OF l SKIP LOCKED
  )
  UPDATE notification_logs l SET retry_at = now() + INTERVAL '2 minutes', attempts = l.attempts + 1 FROM due WHERE due.id = l.id
  RETURNING l.id, l.token, l.ticket, l.attempts
$$;

-- ============================================================================
-- Stage S (20261213000001): Queue Status Enum Extension ('called', 'skipped')
-- ============================================================================
-- (Note: On fresh installations 'called' and 'skipped' are already part of queue_status above;
-- run ALTER TYPE statements separately if migrating an older live database inside SQL Editor.)

-- ============================================================================
-- Stage T (20261213000002): Complete Platform Upgrade
-- ============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS admin_scope TEXT NOT NULL DEFAULT 'super_admin'
    CHECK (admin_scope IN ('super_admin', 'support_admin', 'finance_admin', 'verification_admin', 'regional_manager'));

CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'restored', 'expired')),
  recovery_until TIMESTAMPTZ NOT NULL,
  requested_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_deletion_requests_user ON public.account_deletion_requests(user_id, created_at DESC);
ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_deletion_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.account_deletion_requests TO authenticated;
DROP POLICY IF EXISTS active_deletion_requests ON public.account_deletion_requests;
CREATE POLICY active_deletion_requests ON public.account_deletion_requests AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));
DROP POLICY IF EXISTS read_deletion_requests ON public.account_deletion_requests;
CREATE POLICY read_deletion_requests ON public.account_deletion_requests FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());

CREATE OR REPLACE FUNCTION public.guard_profile_lifecycle() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF tg_op = 'INSERT' THEN
    IF new.account_state <> 'active' OR new.recovery_until IS NOT NULL OR new.access_revoked_at IS NOT NULL THEN
      RAISE EXCEPTION 'Invalid initial access state';
    END IF;
    RETURN new;
  END IF;
  IF tg_op = 'DELETE' THEN
    IF current_user IN ('anon', 'authenticated') THEN RAISE EXCEPTION 'Use a deletion request'; END IF;
  ELSIF current_user IN ('anon', 'authenticated') AND
      (new.account_state, new.recovery_until, new.access_revoked_at, new.admin_scope) IS DISTINCT FROM
      (old.account_state, old.recovery_until, old.access_revoked_at, old.admin_scope) THEN
    RAISE EXCEPTION 'Account state and admin scope require an administrative operation';
  END IF;
  IF old.role = 'admin' AND old.account_state = 'active' AND
     (tg_op = 'DELETE' OR new.role <> 'admin' OR new.account_state <> 'active') THEN
    PERFORM pg_advisory_xact_lock(19870221);
    IF old.id = auth.uid() OR NOT EXISTS (
      SELECT FROM public.profiles WHERE role = 'admin' AND account_state = 'active' AND id <> old.id
    ) THEN RAISE EXCEPTION 'Cannot remove yourself or the last active administrator'; END IF;
  END IF;
  IF tg_op = 'DELETE' THEN RETURN old; END IF;
  RETURN new;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_account_policy() RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object('recovery_days', recovery_days) FROM public.account_policy WHERE singleton = true;
$$;

CREATE OR REPLACE FUNCTION public.set_account_policy(p_recovery_days INTEGER) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Administrator required'; END IF;
  IF p_recovery_days IS NULL OR p_recovery_days < 1 OR p_recovery_days > 365 THEN
    RAISE EXCEPTION 'Recovery days must be between 1 and 365';
  END IF;
  UPDATE public.account_policy SET recovery_days = p_recovery_days WHERE singleton = true;
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(auth.uid(), 'ACCOUNT_POLICY_UPDATED', 'account_policy', 'singleton', jsonb_build_object('recovery_days', p_recovery_days));
  RETURN public.get_account_policy();
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_admin_scope(p_user_id UUID, p_scope TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_caller_scope TEXT; v_target public.profiles%ROWTYPE;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Administrator required'; END IF;
  SELECT admin_scope INTO v_caller_scope FROM public.profiles WHERE id = auth.uid();
  IF v_caller_scope IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Super Admin scope required to change administrative roles';
  END IF;
  IF p_scope NOT IN ('super_admin', 'support_admin', 'finance_admin', 'verification_admin', 'regional_manager') THEN
    RAISE EXCEPTION 'Invalid administrative scope';
  END IF;
  SELECT * INTO STRICT v_target FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF v_target.role <> 'admin' THEN RAISE EXCEPTION 'Target account must have admin role'; END IF;
  IF p_user_id = auth.uid() AND p_scope <> 'super_admin' THEN
    RAISE EXCEPTION 'Cannot downgrade your own Super Admin scope';
  END IF;
  UPDATE public.profiles SET admin_scope = p_scope, updated_at = now() WHERE id = p_user_id;
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(auth.uid(), 'ADMIN_SCOPE_CHANGED', 'profiles', p_user_id::text, jsonb_build_object('previous', v_target.admin_scope, 'scope', p_scope));
  RETURN jsonb_build_object('success', true, 'user_id', p_user_id, 'admin_scope', p_scope);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_account_state(p_user_id UUID, p_state TEXT, p_reason TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE prior public.profiles%ROWTYPE; deadline TIMESTAMPTZ; caller UUID := auth.uid();
BEGIN
  PERFORM pg_advisory_xact_lock(19870221);
  IF caller IS NULL OR NOT public.account_active() THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO STRICT prior FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF caller = p_user_id THEN
    IF p_state IS DISTINCT FROM 'deletion_requested' OR prior.role = 'admin' THEN RAISE EXCEPTION 'Self action forbidden'; END IF;
  ELSIF NOT public.is_admin() THEN RAISE EXCEPTION 'Administrator required'; END IF;
  IF prior.account_state = p_state THEN RETURN jsonb_build_object('success', true, 'state', p_state); END IF;
  IF prior.account_state = 'deletion_requested' AND (p_state <> 'active' OR prior.recovery_until <= now()) THEN
    RAISE EXCEPTION 'Deletion request requires recovery within the configured period or manual review';
  END IF;
  IF p_state = 'deletion_requested' THEN
    SELECT now() + make_interval(days => recovery_days) INTO STRICT deadline FROM public.account_policy;
  END IF;
  PERFORM 1 FROM auth.users WHERE id = p_user_id AND
    (banned_until IS NULL OR banned_until <= now() OR
      (prior.account_state <> 'active' AND banned_until = '9999-12-31 00:00:00+00'::timestamptz)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing login or independent ban requires review'; END IF;
  UPDATE auth.users SET banned_until = CASE WHEN p_state <> 'active' THEN '9999-12-31 00:00:00+00'::timestamptz END
    WHERE id = p_user_id;
  IF p_state <> 'active' THEN DELETE FROM auth.sessions WHERE user_id = p_user_id; END IF;
  UPDATE public.profiles SET account_state = p_state, recovery_until = deadline, access_revoked_at = clock_timestamp() WHERE id = p_user_id;
  IF p_state = 'deletion_requested' THEN
    INSERT INTO public.account_deletion_requests(user_id, reason, status, recovery_until, requested_by)
      VALUES(p_user_id, left(trim(coalesce(p_reason, 'User request')), 300), 'pending', deadline, caller);
  ELSIF prior.account_state = 'deletion_requested' AND p_state = 'active' THEN
    UPDATE public.account_deletion_requests SET status = 'restored', resolved_by = caller, updated_at = now()
      WHERE user_id = p_user_id AND status = 'pending';
  END IF;
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(caller, 'ACCOUNT_STATE_CHANGED', 'profiles', p_user_id::text,
      jsonb_build_object('previous', prior.account_state, 'state', p_state, 'reason', left(trim(p_reason), 300), 'recovery_until', deadline));
  RETURN jsonb_build_object('success', true, 'state', p_state, 'recovery_until', deadline);
END;
$$;

ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS district TEXT,
  ADD COLUMN IF NOT EXISTS weekly_holidays INTEGER[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS photos TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS emergency_closed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS offer_label TEXT;

CREATE TABLE IF NOT EXISTS public.shop_holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  holiday_date DATE NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(shop_id, holiday_date)
);
ALTER TABLE public.shop_holidays ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shop_holidays FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.shop_holidays TO authenticated;
DROP POLICY IF EXISTS active_shop_holidays ON public.shop_holidays;
CREATE POLICY active_shop_holidays ON public.shop_holidays AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));
DROP POLICY IF EXISTS read_shop_holidays ON public.shop_holidays;
CREATE POLICY read_shop_holidays ON public.shop_holidays FOR SELECT TO authenticated
  USING (public.is_shop_owner(shop_id) OR public.is_shop_staff(shop_id) OR public.is_admin() OR EXISTS (SELECT 1 FROM public.shops s WHERE s.id = shop_holidays.shop_id AND s.status = 'approved'));
DROP POLICY IF EXISTS manage_shop_holidays ON public.shop_holidays;
CREATE POLICY manage_shop_holidays ON public.shop_holidays FOR ALL TO authenticated
  USING (public.is_shop_owner(shop_id) OR public.is_admin()) WITH CHECK (public.is_shop_owner(shop_id) OR public.is_admin());

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'General',
  ADD COLUMN IF NOT EXISTS discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS is_package BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.shop_expenses
  ADD COLUMN IF NOT EXISTS expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS receipt_url TEXT;
GRANT INSERT(shop_id, category, amount_paise, expense_date, description, receipt_url), UPDATE(category, amount_paise, expense_date, description, receipt_url), DELETE ON public.shop_expenses TO authenticated;

CREATE TABLE IF NOT EXISTS public.staff_salary_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  staff_name TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  pay_month TEXT NOT NULL CHECK (pay_month ~ '^\d{4}-\d{2}$'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  paid_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_salary_shop_month ON public.staff_salary_records(shop_id, pay_month DESC);
ALTER TABLE public.staff_salary_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_salary_records FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_salary_records TO authenticated;
DROP POLICY IF EXISTS active_salary_records ON public.staff_salary_records;
CREATE POLICY active_salary_records ON public.staff_salary_records AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));
DROP POLICY IF EXISTS read_salary_records ON public.staff_salary_records;
CREATE POLICY read_salary_records ON public.staff_salary_records FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_shop_owner(shop_id) OR public.is_admin());
DROP POLICY IF EXISTS manage_salary_records ON public.staff_salary_records;
CREATE POLICY manage_salary_records ON public.staff_salary_records FOR ALL TO authenticated USING (public.is_shop_owner(shop_id)) WITH CHECK (public.is_shop_owner(shop_id));

CREATE TABLE IF NOT EXISTS public.customer_favourites (
  customer_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, shop_id)
);
ALTER TABLE public.customer_favourites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_favourites FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.customer_favourites TO authenticated;
DROP POLICY IF EXISTS active_customer_favourites ON public.customer_favourites;
CREATE POLICY active_customer_favourites ON public.customer_favourites AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));
DROP POLICY IF EXISTS own_customer_favourites ON public.customer_favourites;
CREATE POLICY own_customer_favourites ON public.customer_favourites FOR ALL TO authenticated USING (customer_id = auth.uid()) WITH CHECK (customer_id = auth.uid());

ALTER TABLE public.shop_reviews
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS is_reported BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS report_reason TEXT,
  ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'visible' CHECK (moderation_status IN ('visible', 'flagged', 'hidden'));
GRANT UPDATE(rating, comment, updated_at) ON public.shop_reviews TO authenticated;
DROP POLICY IF EXISTS review_update_own ON public.shop_reviews;
CREATE POLICY review_update_own ON public.shop_reviews FOR UPDATE TO authenticated USING (customer_id = auth.uid()) WITH CHECK (customer_id = auth.uid() AND moderation_status <> 'hidden');

DROP FUNCTION IF EXISTS public.get_shop_reviews(UUID);
CREATE FUNCTION public.get_shop_reviews(p_shop_id UUID)
RETURNS TABLE(queue_id UUID, customer_id UUID, rating INTEGER, comment TEXT, created_at TIMESTAMPTZ, updated_at TIMESTAMPTZ, moderation_status TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT r.queue_id, r.customer_id, r.rating, r.comment, r.created_at, r.updated_at, r.moderation_status
  FROM public.shop_reviews r
  WHERE r.shop_id = p_shop_id AND public.account_active()
    AND (r.moderation_status <> 'hidden' OR public.is_admin() OR r.customer_id = auth.uid())
  ORDER BY r.created_at DESC LIMIT 50;
$$;

CREATE OR REPLACE FUNCTION public.report_shop_review(p_queue_id UUID, p_reason TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT public.account_active() THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF length(trim(coalesce(p_reason, ''))) < 3 THEN RAISE EXCEPTION 'Provide a brief reason'; END IF;
  UPDATE public.shop_reviews
    SET is_reported = true, report_reason = left(trim(p_reason), 300),
        moderation_status = CASE WHEN moderation_status = 'visible' THEN 'flagged' ELSE moderation_status END
    WHERE queue_id = p_queue_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Review not found'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.moderate_shop_review(p_queue_id UUID, p_status TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Administrator required'; END IF;
  IF p_status NOT IN ('visible', 'flagged', 'hidden') THEN RAISE EXCEPTION 'Invalid moderation status'; END IF;
  UPDATE public.shop_reviews SET moderation_status = p_status, is_reported = (p_status = 'flagged') WHERE queue_id = p_queue_id;
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(auth.uid(), 'REVIEW_MODERATED', 'shop_reviews', p_queue_id::text, jsonb_build_object('status', p_status));
END;
$$;

ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS maintenance_mode BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS min_app_version TEXT NOT NULL DEFAULT '1.0.0',
  ADD COLUMN IF NOT EXISTS settlement_due_days INTEGER NOT NULL DEFAULT 7 CHECK (settlement_due_days BETWEEN 1 AND 60),
  ADD COLUMN IF NOT EXISTS fee_effective_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS fees_enabled BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.feature_flags (
  key TEXT PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT false,
  description TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO public.feature_flags(key, enabled, description) VALUES
  ('special_offers', true, 'Display shop offers and promotions on customer home'),
  ('manual_location_selector', true, 'Allow manual city/district selection when GPS is unavailable'),
  ('push_notifications', true, 'Enable Expo push dispatch queue'),
  ('maintenance_banner', false, 'Show global maintenance notice across client apps')
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.feature_flags FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.feature_flags TO anon, authenticated;
DROP POLICY IF EXISTS read_feature_flags ON public.feature_flags;
CREATE POLICY read_feature_flags ON public.feature_flags FOR SELECT USING (true);

CREATE OR REPLACE FUNCTION public.get_fee_policy() RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'online_paise', CASE WHEN fees_enabled THEN online_paise ELSE 0 END,
    'walkin_paise', CASE WHEN fees_enabled THEN walkin_paise ELSE 0 END,
    'configured_online_paise', online_paise,
    'configured_walkin_paise', walkin_paise,
    'fees_enabled', fees_enabled,
    'frequency', frequency,
    'maintenance_mode', maintenance_mode,
    'min_app_version', min_app_version,
    'settlement_due_days', settlement_due_days,
    'fee_effective_at', fee_effective_at
  ) FROM public.platform_settings WHERE id = 1;
$$;

CREATE OR REPLACE FUNCTION public.set_platform_operational_settings(
  p_online_paise INTEGER, p_walkin_paise INTEGER, p_frequency TEXT,
  p_fees_enabled BOOLEAN, p_maintenance_mode BOOLEAN, p_min_app_version TEXT, p_settlement_due_days INTEGER
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin required'; END IF;
  UPDATE public.platform_settings
  SET online_paise = p_online_paise, walkin_paise = p_walkin_paise, frequency = p_frequency,
      fees_enabled = COALESCE(p_fees_enabled, true), maintenance_mode = COALESCE(p_maintenance_mode, false),
      min_app_version = COALESCE(NULLIF(trim(p_min_app_version), ''), '1.0.0'),
      settlement_due_days = COALESCE(p_settlement_due_days, 7), fee_effective_at = now(),
      updated_by = auth.uid(), updated_at = now()
  WHERE id = 1;
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(auth.uid(), 'PLATFORM_SETTINGS_UPDATED', 'platform_settings', '1', public.get_fee_policy());
  RETURN public.get_fee_policy();
END;
$$;

CREATE OR REPLACE FUNCTION public.set_feature_flag(p_key TEXT, p_enabled BOOLEAN) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin required'; END IF;
  INSERT INTO public.feature_flags(key, enabled, updated_by, updated_at) VALUES(p_key, p_enabled, auth.uid(), now())
    ON CONFLICT (key) DO UPDATE SET enabled = p_enabled, updated_by = auth.uid(), updated_at = now();
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(auth.uid(), 'FEATURE_FLAG_UPDATED', 'feature_flags', p_key, jsonb_build_object('enabled', p_enabled));
  RETURN jsonb_build_object('key', p_key, 'enabled', p_enabled);
END;
$$;

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  order_id UUID REFERENCES public.payment_orders(id) ON DELETE SET NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_webhook_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.payment_webhook_events TO service_role;

CREATE OR REPLACE FUNCTION public.cancel_checkout_order(p_order_id UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_order public.payment_orders%ROWTYPE;
BEGIN
  IF NOT public.account_active() THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO STRICT v_order FROM public.payment_orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.customer_id <> auth.uid() AND NOT public.is_admin() THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF v_order.status <> 'pending' THEN
    RETURN jsonb_build_object('success', true, 'status', v_order.status, 'provider_link', v_order.provider_link);
  END IF;
  UPDATE public.payment_orders SET status = 'expired' WHERE id = p_order_id AND status = 'pending';
  RETURN jsonb_build_object('success', true, 'status', 'expired', 'provider_link', v_order.provider_link);
END;
$$;

DROP POLICY IF EXISTS require_service_rpc ON public.queue_entries;
CREATE POLICY require_service_rpc ON public.queue_entries AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (status::text IN ('waiting', 'called', 'skipped', 'in_service'))
  WITH CHECK (status::text IN ('cancelled', 'no_show'));

CREATE OR REPLACE FUNCTION public.guard_transaction() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE cap INTEGER; o payment_orders; price INTEGER; disc INTEGER; v_enabled BOOLEAN;
BEGIN
  IF tg_op = 'INSERT' THEN
    SELECT queue_capacity INTO cap FROM shops WHERE id = new.shop_id FOR UPDATE;
    IF cap IS NOT NULL AND (SELECT count(*) FROM queue_entries WHERE shop_id = new.shop_id AND status::text IN ('waiting', 'called', 'in_service')) >= cap THEN
      RAISE EXCEPTION 'Queue full';
    END IF;
    SELECT round(s.price * 100)::integer, LEAST(round(s.price * 100)::integer, COALESCE(s.discount_paise, 0))
      INTO STRICT price, disc FROM services s WHERE s.id = new.service_id AND s.shop_id = new.shop_id AND s.is_active;
    new.original_price_paise := price; new.discount_paise := disc; new.refund_paise := 0;
    new.collected_paise := 0; new.payment_status := 'unpaid'; new.service_started_at := NULL; new.created_at := now();
    SELECT fees_enabled, CASE WHEN new.is_walkin THEN walkin_paise ELSE online_paise END INTO STRICT v_enabled, new.fee_paise FROM platform_settings WHERE id = 1;
    IF NOT v_enabled THEN new.fee_paise := 0; END IF;
    IF NOT new.is_walkin THEN
      SELECT * INTO o FROM payment_orders
        WHERE payment_id IS NOT NULL AND status = 'paid' AND queue_id IS NULL
          AND customer_id = new.customer_id AND shop_id = new.shop_id
          AND service_id = new.service_id AND barber_id IS NOT DISTINCT FROM new.barber_id FOR UPDATE;
      IF FOUND THEN
        new.original_price_paise := o.price_paise; new.discount_paise := LEAST(o.price_paise, disc);
        new.fee_paise := o.amount_paise; new.fee_collected := true;
      ELSIF new.fee_paise <> 0 THEN
        RAISE EXCEPTION 'Verified checkout required';
      END IF;
    END IF;
  ELSE
    IF old.status::text IN ('completed', 'cancelled', 'no_show') AND new.status::text <> old.status::text THEN
      RAISE EXCEPTION 'Ticket already closed';
    END IF;
    IF old.status::text = 'in_service' AND (new.status::text IN ('waiting', 'called', 'skipped') OR new.barber_id IS DISTINCT FROM old.barber_id) THEN
      RAISE EXCEPTION 'Invalid service transition';
    END IF;
    IF new.status::text = 'called' AND old.status::text IN ('waiting', 'skipped') THEN
      new.called_at := COALESCE(new.called_at, now());
    END IF;
    IF new.status::text = 'in_service' AND old.status::text IN ('waiting', 'called') THEN
      PERFORM 1 FROM shops WHERE id = new.shop_id FOR UPDATE;
      IF new.barber_id IS NULL THEN
        SELECT b.id INTO new.barber_id FROM barbers b
          WHERE b.shop_id = new.shop_id AND b.is_active
            AND NOT EXISTS (SELECT FROM queue_entries q WHERE q.barber_id = b.id AND q.status::text = 'in_service')
          ORDER BY b.id LIMIT 1 FOR UPDATE;
        IF new.barber_id IS NULL AND (EXISTS (SELECT FROM barbers WHERE shop_id = new.shop_id) OR EXISTS (SELECT FROM queue_entries WHERE shop_id = new.shop_id AND status::text = 'in_service')) THEN
          RAISE EXCEPTION 'No free chair';
        END IF;
      END IF;
      IF new.barber_id IS NOT NULL THEN
        PERFORM 1 FROM barbers WHERE id = new.barber_id AND shop_id = new.shop_id AND is_active FOR UPDATE;
        IF NOT FOUND OR EXISTS (SELECT FROM queue_entries WHERE barber_id = new.barber_id AND status::text = 'in_service' AND id <> new.id) THEN
          RAISE EXCEPTION 'Chair unavailable';
        END IF;
      END IF;
      new.service_started_at := now();
      new.called_at := COALESCE(new.called_at, now());
    END IF;
    IF new.status::text = 'completed' AND old.status::text <> 'completed' THEN new.completed_at := now(); END IF;
  END IF;
  RETURN new;
END;
$$;
DROP TRIGGER IF EXISTS zz_transaction ON public.queue_entries;
CREATE TRIGGER zz_transaction BEFORE INSERT OR UPDATE ON public.queue_entries FOR EACH ROW EXECUTE FUNCTION public.guard_transaction();

CREATE OR REPLACE FUNCTION public.start_service_atomic(p_entry_id UUID, p_barber_id UUID DEFAULT NULL) RETURNS JSONB AS $$
DECLARE v_entry public.queue_entries%ROWTYPE; v_shop_id UUID; v_existing_active_count INTEGER := 0; v_barber_count INTEGER := 0;
BEGIN
  SELECT * INTO v_entry FROM public.queue_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Queue entry not found.'; END IF;
  v_shop_id := v_entry.shop_id;
  IF NOT (public.is_admin() OR public.is_shop_staff(v_shop_id) OR public.is_shop_owner(v_shop_id)) THEN
    RAISE EXCEPTION 'Unauthorized to start service for this shop.';
  END IF;
  IF v_entry.status::text NOT IN ('waiting', 'called') THEN
    RAISE EXCEPTION 'Cannot start service: Ticket #% is already "%".', v_entry.queue_number, v_entry.status;
  END IF;
  IF p_barber_id IS NOT NULL THEN
    SELECT COUNT(*) INTO v_existing_active_count FROM public.queue_entries WHERE shop_id = v_shop_id AND barber_id = p_barber_id AND status::text = 'in_service';
    IF v_existing_active_count > 0 THEN RAISE EXCEPTION 'This barber already has an active client in service.'; END IF;
  ELSE
    SELECT COUNT(*) INTO v_barber_count FROM public.barbers WHERE shop_id = v_shop_id AND is_active = true;
    IF v_barber_count <= 1 THEN
      SELECT COUNT(*) INTO v_existing_active_count FROM public.queue_entries WHERE shop_id = v_shop_id AND status::text = 'in_service';
      IF v_existing_active_count > 0 THEN RAISE EXCEPTION 'Shop chair is currently occupied with an active client.'; END IF;
    END IF;
  END IF;
  UPDATE public.queue_entries SET status = 'in_service', called_at = COALESCE(called_at, timezone('utc'::text, now())), barber_id = COALESCE(p_barber_id, barber_id), updated_at = timezone('utc'::text, now()) WHERE id = p_entry_id;
  RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'status', 'in_service', 'queue_number', v_entry.queue_number);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.call_queue_entry(p_entry_id UUID, p_barber_id UUID DEFAULT NULL) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_entry public.queue_entries%ROWTYPE;
BEGIN
  SELECT * INTO STRICT v_entry FROM public.queue_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT (public.is_admin() OR public.is_shop_staff(v_entry.shop_id) OR public.is_shop_owner(v_entry.shop_id)) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF v_entry.status::text NOT IN ('waiting', 'skipped') THEN RAISE EXCEPTION 'Only waiting or skipped tickets can be called'; END IF;
  UPDATE public.queue_entries SET status = 'called', barber_id = COALESCE(p_barber_id, barber_id), called_at = COALESCE(called_at, now()), updated_at = now() WHERE id = p_entry_id;
  RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'status', 'called');
END;
$$;

CREATE OR REPLACE FUNCTION public.skip_queue_entry(p_entry_id UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_entry public.queue_entries%ROWTYPE;
BEGIN
  SELECT * INTO STRICT v_entry FROM public.queue_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT (public.is_admin() OR public.is_shop_staff(v_entry.shop_id) OR public.is_shop_owner(v_entry.shop_id)) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF v_entry.status::text NOT IN ('waiting', 'called') THEN RAISE EXCEPTION 'Only waiting or called tickets can be skipped'; END IF;
  UPDATE public.queue_entries SET status = 'skipped', updated_at = now() WHERE id = p_entry_id;
  RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'status', 'skipped');
END;
$$;

CREATE OR REPLACE FUNCTION public.recall_skipped_entry(p_entry_id UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_entry public.queue_entries%ROWTYPE;
BEGIN
  SELECT * INTO STRICT v_entry FROM public.queue_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT (public.is_admin() OR public.is_shop_staff(v_entry.shop_id) OR public.is_shop_owner(v_entry.shop_id)) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF v_entry.status::text <> 'skipped' THEN RAISE EXCEPTION 'Only skipped tickets can be recalled'; END IF;
  UPDATE public.queue_entries SET status = 'waiting', updated_at = now() WHERE id = p_entry_id;
  RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'status', 'waiting');
END;
$$;

CREATE OR REPLACE FUNCTION public.reassign_queue_barber(p_entry_id UUID, p_barber_id UUID DEFAULT NULL) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_entry public.queue_entries%ROWTYPE;
BEGIN
  SELECT * INTO STRICT v_entry FROM public.queue_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT (public.is_admin() OR public.is_shop_staff(v_entry.shop_id) OR public.is_shop_owner(v_entry.shop_id)) THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF v_entry.status::text NOT IN ('waiting', 'called', 'skipped') THEN RAISE EXCEPTION 'Cannot reassign barber after service started or closed'; END IF;
  IF p_barber_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.barbers WHERE id = p_barber_id AND shop_id = v_entry.shop_id AND is_active = true) THEN
    RAISE EXCEPTION 'Target barber is unavailable in this shop';
  END IF;
  UPDATE public.queue_entries SET barber_id = p_barber_id, updated_at = now() WHERE id = p_entry_id;
  RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'barber_id', p_barber_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.queue_summary_for(ids UUID[])
RETURNS TABLE(shop_id UUID, waiting_count BIGINT, estimated_wait_minutes BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT h.id, count(q.id) FILTER (WHERE q.status::text IN ('waiting', 'called')),
    CASE WHEN b.total > 0 AND b.available = 0 THEN -1 ELSE ceil(coalesce(sum(
      CASE WHEN q.status::text = 'in_service' THEN greatest(0, s.avg_minutes - extract(epoch FROM now() - coalesce(q.service_started_at, q.called_at, now())) / 60)
      ELSE s.avg_minutes END), 0)::numeric / greatest(1, b.available))::bigint END
  FROM shops h
  CROSS JOIN LATERAL (SELECT count(*) total, count(*) FILTER (WHERE is_active) available FROM barbers WHERE shop_id = h.id) b
  LEFT JOIN queue_entries q ON q.shop_id = h.id AND q.status::text IN ('waiting', 'called', 'in_service')
  LEFT JOIN services s ON s.id = q.service_id
  WHERE h.id = ANY(ids[1:250]) AND h.status = 'approved' AND public.account_active()
  GROUP BY h.id, b.total, b.available
$$;

CREATE OR REPLACE FUNCTION public.notify_transaction() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE msg TEXT; v_owner_id UUID;
BEGIN
  IF tg_op = 'UPDATE' AND old.status::text = new.status::text THEN RETURN new; END IF;
  IF new.customer_id IS NOT NULL THEN
    msg := CASE new.status::text
      WHEN 'waiting' THEN 'Queue ticket confirmed'
      WHEN 'called' THEN 'Your turn! Please proceed to the barber chair'
      WHEN 'in_service' THEN 'Service started'
      WHEN 'skipped' THEN 'Ticket skipped - please check with staff'
      WHEN 'cancelled' THEN 'Ticket cancelled'
      WHEN 'no_show' THEN 'Ticket closed'
      WHEN 'completed' THEN 'Service completed'
      WHEN 'paid' THEN 'Payment received'
      WHEN 'refund_pending' THEN 'Refund requested'
      WHEN 'refunded' THEN 'Refund processed'
    END;
    IF msg IS NOT NULL THEN
      INSERT INTO public.notifications(user_id, title, message, type, metadata)
        VALUES(new.customer_id, 'Trimly', msg, 'queue_update',
          jsonb_build_object('event_key', new.id::text || ':' || new.status::text,
            'screen', CASE WHEN tg_table_name = 'payment_orders' THEN 'history' ELSE 'queue' END))
        ON CONFLICT DO NOTHING;
    END IF;
  END IF;
  IF tg_table_name = 'queue_entries' THEN
    IF tg_op = 'INSERT' AND NOT new.is_walkin THEN
      SELECT owner_id INTO v_owner_id FROM public.shops WHERE id = new.shop_id;
      IF v_owner_id IS NOT NULL THEN
        INSERT INTO public.notifications(user_id, title, message, type, metadata)
          VALUES(v_owner_id, 'Trimly', 'New customer joined your queue', 'queue_update',
            jsonb_build_object('event_key', 'owner:' || new.id::text, 'screen', 'queue'))
          ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END IF;
  RETURN new;
END;
$$;
DROP TRIGGER IF EXISTS queue_notice ON public.queue_entries;
CREATE TRIGGER queue_notice AFTER INSERT OR UPDATE OF status ON public.queue_entries FOR EACH ROW EXECUTE FUNCTION public.notify_transaction();
DROP TRIGGER IF EXISTS payment_notice ON public.payment_orders;
CREATE TRIGGER payment_notice AFTER UPDATE OF status ON public.payment_orders FOR EACH ROW EXECUTE FUNCTION public.notify_transaction();

CREATE OR REPLACE FUNCTION public.register_push(device TEXT, enabled BOOLEAN) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT public.account_active() THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF enabled THEN
    INSERT INTO public.device_push_tokens(token, user_id, updated_at) VALUES(device, auth.uid(), now())
      ON CONFLICT(token) DO UPDATE SET user_id = auth.uid(), updated_at = now();
  ELSE
    DELETE FROM public.device_push_tokens WHERE user_id = auth.uid() AND token = device;
  END IF;
END;
$$;

-- ============================================================================
-- Stage U (20261213000003): QA Fixes, Moderation & Check-In / Wait Alignment
-- ============================================================================
CREATE OR REPLACE FUNCTION public.verify_qr_checkin(p_entry_id UUID, p_qr_token TEXT)
RETURNS JSONB AS $$
DECLARE
  v_entry public.queue_entries%ROWTYPE; v_shop_tz TEXT; v_current_local_date DATE;
  v_is_staff BOOLEAN; v_is_owner BOOLEAN; v_is_admin BOOLEAN; v_is_service_role BOOLEAN;
  v_token_clean TEXT; v_json_payload JSONB; v_token_matched BOOLEAN := false;
BEGIN
  SELECT * INTO v_entry FROM public.queue_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Queue entry ticket not found.'; END IF;
  SELECT COALESCE(timezone, 'Asia/Kolkata') INTO v_shop_tz FROM public.shops WHERE id = v_entry.shop_id;
  v_current_local_date := (timezone(v_shop_tz, now()))::DATE;
  v_is_service_role := (COALESCE(auth.role(), '') = 'service_role');
  v_is_admin := public.is_admin();
  v_is_staff := public.is_shop_staff(v_entry.shop_id);
  v_is_owner := public.is_shop_owner(v_entry.shop_id);
  IF NOT (v_is_service_role OR v_is_admin OR v_is_staff OR v_is_owner) THEN
    RAISE EXCEPTION 'Unauthorized: Only authorized shop staff, shop owners, or platform administrators can verify arrival check-in.';
  END IF;
  IF v_entry.queue_date < v_current_local_date OR v_entry.created_at < (now() - INTERVAL '24 hours') THEN
    RAISE EXCEPTION 'This check-in QR code has expired and cannot be used.';
  END IF;
  IF v_entry.checked_in_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'queue_number', v_entry.queue_number, 'checked_in_at', v_entry.checked_in_at, 'already_checked_in', true);
  END IF;
  IF v_entry.status::text NOT IN ('waiting', 'called') THEN
    RAISE EXCEPTION 'This queue ticket cannot be checked in because it is no longer waiting or called.';
  END IF;
  v_token_clean := TRIM(p_qr_token);
  IF v_token_clean = '' THEN RAISE EXCEPTION 'Check-in token cannot be empty.'; END IF;
  IF v_token_clean LIKE '{%' THEN
    BEGIN
      v_json_payload := v_token_clean::jsonb;
      IF (v_json_payload->>'platform') = 'QuickCut' AND (v_json_payload->>'entryId') = v_entry.id::text
         AND (v_json_payload->>'shopId') = v_entry.shop_id::text AND (v_json_payload->>'token') = v_entry.qr_code_token::text THEN
        v_token_matched := true;
      END IF;
    EXCEPTION WHEN OTHERS THEN v_token_matched := false;
    END;
  END IF;
  IF NOT v_token_matched AND v_entry.qr_code_token::text = v_token_clean THEN v_token_matched := true; END IF;
  IF NOT v_token_matched THEN RAISE EXCEPTION 'Invalid check-in QR code or token. Cryptographic QR proof of arrival required.'; END IF;
  UPDATE public.queue_entries SET checked_in_at = timezone('utc'::text, now()), updated_at = timezone('utc'::text, now()) WHERE id = p_entry_id;
  RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'queue_number', v_entry.queue_number, 'checked_in_at', timezone('utc'::text, now()), 'already_checked_in', false);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.get_estimated_wait_time(target_queue_entry_id UUID)
RETURNS JSONB AS $$
DECLARE
  v_shop_id UUID; v_target_barber_id UUID; v_created_at TIMESTAMPTZ; v_status queue_status;
  v_active_barber_count INTEGER := 0; v_people_ahead INTEGER := 0; v_estimated_minutes INTEGER := 0;
  v_barber_ids UUID[]; v_timelines INTEGER[]; v_num_channels INTEGER := 0;
  v_rec RECORD; v_rem INTEGER; v_idx INTEGER; v_min_idx INTEGER; v_min_val INTEGER; v_target_channel_found BOOLEAN := false;
BEGIN
  SELECT shop_id, barber_id, created_at, status INTO v_shop_id, v_target_barber_id, v_created_at, v_status
    FROM public.queue_entries WHERE id = target_queue_entry_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('estimated_minutes', 0, 'people_ahead', 0, 'active_barbers', 0, 'status', 'not_found', 'is_estimate', true, 'disclaimer', 'Queue entry not found.');
  END IF;
  IF v_status::text = 'called' THEN
    RETURN jsonb_build_object('estimated_minutes', 0, 'people_ahead', 0, 'active_barbers', (SELECT COUNT(*)::INTEGER FROM public.barbers WHERE shop_id = v_shop_id AND is_active = true), 'status', 'called', 'is_estimate', true, 'disclaimer', 'Your turn! Please proceed to the barber chair.');
  END IF;
  IF v_status::text != 'waiting' THEN
    RETURN jsonb_build_object('estimated_minutes', 0, 'people_ahead', 0, 'active_barbers', 0, 'status', v_status, 'is_estimate', true, 'disclaimer', 'Entry is no longer waiting in line.');
  END IF;
  SELECT array_agg(id) INTO v_barber_ids FROM public.barbers WHERE shop_id = v_shop_id AND is_active = true;
  v_num_channels := COALESCE(array_length(v_barber_ids, 1), 0);
  v_active_barber_count := v_num_channels;
  IF v_active_barber_count = 0 THEN
    SELECT COUNT(*) INTO v_people_ahead FROM public.queue_entries WHERE shop_id = v_shop_id AND status::text IN ('waiting', 'called') AND (created_at < v_created_at OR (created_at = v_created_at AND id < target_queue_entry_id));
    RETURN jsonb_build_object('estimated_minutes', -1, 'people_ahead', v_people_ahead, 'active_barbers', 0, 'status', 'no_active_barbers', 'is_estimate', true, 'disclaimer', 'No active barbers are currently available at this shop.');
  END IF;
  FOR i IN 1..v_num_channels LOOP v_timelines[i] := 0; END LOOP;
  FOR v_rec IN
    SELECT qe.id, qe.barber_id, qe.service_started_at, qe.called_at, qe.created_at, COALESCE(s.avg_minutes, 20) AS avg_duration
    FROM public.queue_entries qe LEFT JOIN public.services s ON qe.service_id = s.id WHERE qe.shop_id = v_shop_id AND qe.status = 'in_service'
  LOOP
    v_rem := GREATEST(1, v_rec.avg_duration - FLOOR(GREATEST(0, EXTRACT(EPOCH FROM (now() - COALESCE(v_rec.service_started_at, v_rec.called_at, v_rec.created_at))) / 60))::INTEGER);
    v_idx := 0;
    IF v_rec.barber_id IS NOT NULL THEN FOR i IN 1..v_num_channels LOOP IF v_barber_ids[i] = v_rec.barber_id THEN v_idx := i; EXIT; END IF; END LOOP; END IF;
    IF v_idx > 0 THEN v_timelines[v_idx] := v_timelines[v_idx] + v_rem;
    ELSE v_min_idx := 1; v_min_val := v_timelines[1]; FOR i IN 2..v_num_channels LOOP IF v_timelines[i] < v_min_val THEN v_min_val := v_timelines[i]; v_min_idx := i; END IF; END LOOP; v_timelines[v_min_idx] := v_timelines[v_min_idx] + v_rem; END IF;
  END LOOP;
  FOR v_rec IN
    SELECT qe.id, qe.barber_id, qe.queue_number, qe.created_at, COALESCE(s.avg_minutes, 20) AS avg_duration
    FROM public.queue_entries qe LEFT JOIN public.services s ON qe.service_id = s.id
    WHERE qe.shop_id = v_shop_id AND qe.status::text IN ('waiting', 'called') AND (qe.created_at < v_created_at OR (qe.created_at = v_created_at AND qe.id < target_queue_entry_id))
    ORDER BY qe.created_at ASC, qe.queue_number ASC, qe.id ASC
  LOOP
    v_people_ahead := v_people_ahead + 1;
    v_idx := 0;
    IF v_rec.barber_id IS NOT NULL THEN FOR i IN 1..v_num_channels LOOP IF v_barber_ids[i] = v_rec.barber_id THEN v_idx := i; EXIT; END IF; END LOOP; END IF;
    IF v_idx > 0 THEN v_timelines[v_idx] := v_timelines[v_idx] + v_rec.avg_duration;
    ELSE v_min_idx := 1; v_min_val := v_timelines[1]; FOR i IN 2..v_num_channels LOOP IF v_timelines[i] < v_min_val THEN v_min_val := v_timelines[i]; v_min_idx := i; END IF; END LOOP; v_timelines[v_min_idx] := v_timelines[v_min_idx] + v_rec.avg_duration; END IF;
  END LOOP;
  IF v_target_barber_id IS NOT NULL THEN
    FOR i IN 1..v_num_channels LOOP IF v_barber_ids[i] = v_target_barber_id THEN v_estimated_minutes := v_timelines[i]; v_target_channel_found := true; EXIT; END IF; END LOOP;
    IF NOT v_target_channel_found THEN v_min_val := v_timelines[1]; FOR i IN 2..v_num_channels LOOP IF v_timelines[i] < v_min_val THEN v_min_val := v_timelines[i]; END IF; END LOOP; v_estimated_minutes := v_min_val; END IF;
  ELSE v_min_val := v_timelines[1]; FOR i IN 2..v_num_channels LOOP IF v_timelines[i] < v_min_val THEN v_min_val := v_timelines[i]; END IF; END LOOP; v_estimated_minutes := v_min_val; END IF;
  RETURN jsonb_build_object('estimated_minutes', GREATEST(0, v_estimated_minutes), 'people_ahead', v_people_ahead, 'active_barbers', v_active_barber_count, 'status', 'waiting', 'is_estimate', true, 'disclaimer', 'Estimated wait is approximate and dynamically calculated based on queue progress and active barbers.');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.fn_assign_queue_number() RETURNS TRIGGER AS $$
DECLARE v_next_number INTEGER; v_shop_status shop_status; v_is_paused BOOLEAN; v_emergency_closed BOOLEAN; v_weekly_holidays INTEGER[]; v_shop_tz TEXT; v_local_date DATE;
BEGIN
  SELECT status, is_queue_paused, COALESCE(emergency_closed, false), COALESCE(weekly_holidays, '{}'), COALESCE(timezone, 'Asia/Kolkata')
    INTO v_shop_status, v_is_paused, v_emergency_closed, v_weekly_holidays, v_shop_tz FROM public.shops WHERE id = NEW.shop_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Target barber shop does not exist.'; END IF;
  IF v_shop_status != 'approved' THEN RAISE EXCEPTION 'Cannot join queue for unapproved or suspended shop.'; END IF;
  v_local_date := (timezone(v_shop_tz, now()))::DATE;
  IF NOT NEW.is_walkin THEN
    IF v_is_paused OR v_emergency_closed THEN RAISE EXCEPTION 'This barber shop has temporarily paused incoming queue entries.'; END IF;
    IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_weekly_holidays)
       OR EXISTS (SELECT 1 FROM public.shop_holidays WHERE shop_id = NEW.shop_id AND holiday_date = v_local_date) THEN
      RAISE EXCEPTION 'This barber shop is closed for a holiday today.';
    END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.services WHERE id = NEW.service_id AND shop_id = NEW.shop_id AND is_active = true) THEN
    RAISE EXCEPTION 'Selected service does not belong to this shop or is inactive.';
  END IF;
  IF NEW.barber_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.barbers WHERE id = NEW.barber_id AND shop_id = NEW.shop_id AND is_active = true) THEN
    RAISE EXCEPTION 'Selected barber does not belong to this shop or is inactive.';
  END IF;
  IF NEW.customer_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.queue_entries WHERE customer_id = NEW.customer_id
      AND status::text IN ('waiting', 'called', 'in_service', 'skipped')
      AND id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
  ) THEN RAISE EXCEPTION 'Customer already holds an active queue ticket across the platform.'; END IF;
  NEW.queue_date := v_local_date;
  INSERT INTO public.shop_daily_counters (shop_id, queue_date, last_number) VALUES (NEW.shop_id, NEW.queue_date, 1)
    ON CONFLICT (shop_id, queue_date) DO UPDATE SET last_number = public.shop_daily_counters.last_number + 1 RETURNING last_number INTO v_next_number;
  NEW.queue_number := v_next_number; NEW.status := 'waiting'; NEW.is_billable := false;
  NEW.called_at := NULL; NEW.completed_at := NULL; NEW.qr_code_token := COALESCE(NEW.qr_code_token, gen_random_uuid());
  NEW.created_at := COALESCE(NEW.created_at, timezone('utc'::text, now())); NEW.updated_at := timezone('utc'::text, now());
  IF NEW.is_walkin = true THEN NEW.checked_in_at := COALESCE(NEW.checked_in_at, timezone('utc'::text, now())); ELSE NEW.checked_in_at := NULL; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP FUNCTION IF EXISTS public.reserve_checkout(UUID, UUID, UUID, UUID, INTEGER, INTEGER, UUID[], UUID, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.reserve_checkout(actor UUID, shop UUID, service UUID, barber UUID, expected INTEGER, settlement INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o payment_orders; fee INTEGER; price INTEGER; v_enabled BOOLEAN; v_tz TEXT; v_local_date DATE; v_holidays INTEGER[];
BEGIN
  PERFORM 1 FROM profiles WHERE id = actor AND account_state = 'active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Inactive account'; END IF;
  UPDATE payment_orders SET status = 'expired' WHERE customer_id = actor AND status = 'pending' AND expires_at <= now();
  SELECT * INTO o FROM payment_orders WHERE customer_id = actor AND status = 'pending';
  IF FOUND THEN
    IF o.shop_id = shop AND o.service_id IS NOT DISTINCT FROM service AND o.barber_id IS NOT DISTINCT FROM barber AND o.amount_paise = coalesce(settlement, expected) THEN RETURN to_jsonb(o); END IF;
    RAISE EXCEPTION 'Another checkout pending';
  END IF;
  IF settlement IS NOT NULL THEN
    IF service IS NOT NULL OR settlement <= 0 OR NOT EXISTS (SELECT FROM shops WHERE id = shop AND owner_id = actor)
       OR settlement > (SELECT coalesce(sum(amount_paise), 0) FROM financial_ledger WHERE shop_id = shop AND kind IN ('walkin', 'settlement', 'reversal')) THEN
      RAISE EXCEPTION 'Invalid settlement';
    END IF;
    fee := settlement;
  ELSE
    SELECT round(s.price * 100)::integer, COALESCE(h.timezone, 'Asia/Kolkata'), COALESCE(h.weekly_holidays, '{}')
      INTO STRICT price, v_tz, v_holidays
      FROM services s JOIN shops h ON h.id = s.shop_id
      WHERE s.id = service AND s.shop_id = shop AND s.is_active AND h.status = 'approved'
        AND NOT h.is_queue_paused AND NOT COALESCE(h.emergency_closed, false);
    v_local_date := (timezone(v_tz, now()))::DATE;
    IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_holidays)
       OR EXISTS (SELECT 1 FROM shop_holidays WHERE shop_id = shop AND holiday_date = v_local_date) THEN RAISE EXCEPTION 'Shop closed for holiday'; END IF;
    IF barber IS NOT NULL AND NOT EXISTS (SELECT FROM barbers WHERE id = barber AND shop_id = shop AND is_active) THEN RAISE EXCEPTION 'Unavailable barber'; END IF;
    IF EXISTS (SELECT FROM queue_entries WHERE customer_id = actor AND status::text IN ('waiting', 'called', 'in_service', 'skipped')) THEN RAISE EXCEPTION 'Already queued'; END IF;
    SELECT fees_enabled, CASE WHEN fees_enabled THEN online_paise ELSE 0 END INTO STRICT v_enabled, fee FROM platform_settings WHERE id = 1;
    IF expected IS DISTINCT FROM fee THEN RAISE EXCEPTION 'Fee changed'; END IF;
    IF fee = 0 THEN
      INSERT INTO queue_entries(shop_id, customer_id, service_id, barber_id, is_walkin, status) VALUES(shop, actor, service, barber, false, 'waiting') RETURNING id INTO o.queue_id;
      RETURN jsonb_build_object('ticket', o.queue_id);
    END IF;
  END IF;
  INSERT INTO payment_orders(customer_id, shop_id, service_id, barber_id, price_paise, amount_paise) VALUES(actor, shop, service, barber, price, fee) RETURNING * INTO o;
  RETURN to_jsonb(o);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_settlement_overview() RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_freq TEXT; v_due_days INTEGER;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Administrator required'; END IF;
  SELECT frequency, COALESCE(settlement_due_days, 7) INTO v_freq, v_due_days FROM public.platform_settings WHERE id = 1;
  RETURN (
    WITH ledger_by_shop AS (
      SELECT shop_id,
        COALESCE(SUM(amount_paise) FILTER (WHERE kind IN ('walkin', 'settlement', 'reversal')), 0) AS balance_paise,
        COALESCE(SUM(amount_paise) FILTER (WHERE kind = 'walkin'), 0) AS collected_paise,
        COALESCE(-SUM(amount_paise) FILTER (WHERE kind = 'settlement'), 0) AS settled_paise,
        COALESCE(SUM(amount_paise) FILTER (WHERE kind = 'online'), 0) AS online_paise,
        COALESCE(-SUM(amount_paise) FILTER (WHERE kind = 'refund'), 0) AS refunded_paise,
        COALESCE(-SUM(amount_paise) FILTER (WHERE kind = 'reversal'), 0) AS reversed_paise
      FROM public.financial_ledger GROUP BY shop_id
    ),
    uncollected_by_shop AS (
      SELECT shop_id, COALESCE(SUM(fee_paise), 0) AS uncollected_paise FROM public.queue_entries WHERE status = 'completed' AND is_walkin AND NOT fee_collected GROUP BY shop_id
    ),
    disputes_by_shop AS (
      SELECT shop_id, COUNT(*) FILTER (WHERE status = 'open') AS open_disputes FROM public.settlement_disputes GROUP BY shop_id
    ),
    shop_rows AS (
      SELECT s.id AS shop_id, s.name AS shop_name, s.address, s.city, s.district, s.owner_id, p.full_name AS owner_name, s.status AS shop_status,
        COALESCE(l.balance_paise, 0) AS balance_paise, COALESCE(l.collected_paise, 0) AS collected_paise, COALESCE(l.settled_paise, 0) AS settled_paise,
        COALESCE(l.online_paise, 0) AS online_paise, COALESCE(l.refunded_paise, 0) AS refunded_paise, COALESCE(l.reversed_paise, 0) AS reversed_paise,
        COALESCE(u.uncollected_paise, 0) AS uncollected_paise, COALESCE(d.open_disputes, 0) AS open_disputes,
        CASE
          WHEN COALESCE(d.open_disputes, 0) > 0 THEN 'disputed'
          WHEN COALESCE(l.balance_paise, 0) < 0 THEN 'adjusted'
          WHEN COALESCE(l.balance_paise, 0) = 0 AND COALESCE(l.settled_paise, 0) > 0 THEN 'paid'
          WHEN COALESCE(l.balance_paise, 0) = 0 AND COALESCE(l.reversed_paise, 0) > 0 THEN 'reversed'
          WHEN COALESCE(l.balance_paise, 0) > 0 AND COALESCE(l.settled_paise, 0) > 0 THEN 'partially_paid'
          WHEN COALESCE(l.balance_paise, 0) > 0 THEN 'pending'
          ELSE 'open'
        END AS settlement_status
      FROM public.shops s
      LEFT JOIN public.profiles p ON p.id = s.owner_id
      LEFT JOIN ledger_by_shop l ON l.shop_id = s.id
      LEFT JOIN uncollected_by_shop u ON u.shop_id = s.id
      LEFT JOIN disputes_by_shop d ON d.shop_id = s.id
    )
    SELECT jsonb_build_object(
      'frequency', v_freq, 'settlement_due_days', v_due_days,
      'total_pending_paise', COALESCE((SELECT SUM(GREATEST(balance_paise, 0)) FROM shop_rows), 0),
      'total_collected_paise', COALESCE((SELECT SUM(collected_paise) FROM shop_rows), 0),
      'total_settled_paise', COALESCE((SELECT SUM(settled_paise) FROM shop_rows), 0),
      'total_uncollected_paise', COALESCE((SELECT SUM(uncollected_paise) FROM shop_rows), 0),
      'total_online_paise', COALESCE((SELECT SUM(online_paise) FROM shop_rows), 0),
      'total_refunded_paise', COALESCE((SELECT SUM(refunded_paise) FROM shop_rows), 0),
      'open_disputes_count', COALESCE((SELECT SUM(open_disputes) FROM shop_rows), 0),
      'shops', COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.balance_paise DESC, r.shop_name ASC) FROM shop_rows r), '[]'::jsonb)
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_reported_reviews() RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Administrator required'; END IF;
  RETURN COALESCE(
    (SELECT jsonb_agg(to_jsonb(row_data) ORDER BY row_data.updated_at DESC)
      FROM (
        SELECT r.queue_id, r.shop_id, s.name AS shop_name, r.customer_id, r.rating, r.comment, r.is_reported, r.report_reason, r.moderation_status, r.created_at, r.updated_at
        FROM public.shop_reviews r JOIN public.shops s ON s.id = r.shop_id
        WHERE r.is_reported = true OR r.moderation_status <> 'visible' ORDER BY r.updated_at DESC LIMIT 100
      ) row_data),
    '[]'::jsonb
  );
END;
$$;

-- ============================================================================
-- Stage V (20261213000004): English-Only Configuration Parity
-- ============================================================================
DELETE FROM public.feature_flags WHERE key = 'tamil_language';

REVOKE ALL ON FUNCTION public.reserve_checkout(UUID, UUID, UUID, UUID, INTEGER, INTEGER), public.capture_checkout(UUID, TEXT, TEXT, INTEGER, INTEGER), public.record_refund(UUID, TEXT, BOOLEAN), public.queue_refund(), public.guard_transaction(), public.enqueue_delivery(), public.claim_push(), public.notify_transaction() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_checkout(UUID, UUID, UUID, UUID, INTEGER, INTEGER), public.capture_checkout(UUID, TEXT, TEXT, INTEGER, INTEGER), public.record_refund(UUID, TEXT, BOOLEAN), public.claim_push() TO service_role;
GRANT SELECT, UPDATE ON public.payment_orders TO service_role;
REVOKE UPDATE, DELETE, TRUNCATE ON public.financial_ledger FROM service_role;

REVOKE ALL ON FUNCTION public.get_account_policy(), public.set_account_policy(INTEGER),
  public.admin_set_admin_scope(UUID, TEXT), public.report_shop_review(UUID, TEXT),
  public.moderate_shop_review(UUID, TEXT), public.set_platform_operational_settings(INTEGER, INTEGER, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER),
  public.set_feature_flag(TEXT, BOOLEAN), public.cancel_checkout_order(UUID),
  public.call_queue_entry(UUID, UUID), public.skip_queue_entry(UUID),
  public.recall_skipped_entry(UUID), public.reassign_queue_barber(UUID, UUID),
  public.admin_settlement_overview(), public.admin_list_reported_reviews(), public.get_shop_reviews(UUID),
  public.register_push(TEXT, BOOLEAN) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_account_policy(), public.set_account_policy(INTEGER),
  public.admin_set_admin_scope(UUID, TEXT), public.report_shop_review(UUID, TEXT),
  public.moderate_shop_review(UUID, TEXT), public.set_platform_operational_settings(INTEGER, INTEGER, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER),
  public.set_feature_flag(TEXT, BOOLEAN), public.cancel_checkout_order(UUID),
  public.call_queue_entry(UUID, UUID), public.skip_queue_entry(UUID),
  public.recall_skipped_entry(UUID), public.reassign_queue_barber(UUID, UUID),
  public.admin_settlement_overview(), public.admin_list_reported_reviews(), public.get_shop_reviews(UUID),
  public.register_push(TEXT, BOOLEAN) TO authenticated;

-- ============================================================================
-- Stage W (20261213000005): Operating Hours, Capacity & Zero-Fee RPC
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_shop_currently_open(
  p_open TIME,
  p_close TIME,
  p_tz TEXT DEFAULT 'Asia/Kolkata'
) RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_tz TEXT := COALESCE(NULLIF(trim(p_tz), ''), 'Asia/Kolkata');
  v_local_time TIME;
BEGIN
  IF p_open IS NULL OR p_close IS NULL OR p_open = p_close THEN
    RETURN true;
  END IF;
  IF p_open = TIME '00:00:00' AND p_close >= TIME '23:59:00' THEN
    RETURN true;
  END IF;

  BEGIN
    v_local_time := (timezone(v_tz, now()))::TIME;
  EXCEPTION WHEN OTHERS THEN
    v_local_time := (timezone('Asia/Kolkata', now()))::TIME;
  END;

  IF p_close > p_open THEN
    RETURN v_local_time >= p_open AND v_local_time < p_close;
  END IF;

  RETURN v_local_time >= p_open OR v_local_time < p_close;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_assign_queue_number() RETURNS TRIGGER AS $$
DECLARE
  v_next_number INTEGER;
  v_shop_status shop_status;
  v_is_paused BOOLEAN;
  v_emergency_closed BOOLEAN;
  v_weekly_holidays INTEGER[];
  v_shop_tz TEXT;
  v_open_time TIME;
  v_close_time TIME;
  v_local_date DATE;
BEGIN
  SELECT
    status,
    is_queue_paused,
    COALESCE(emergency_closed, false),
    COALESCE(weekly_holidays, '{}'),
    COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata'),
    opening_time,
    closing_time
  INTO
    v_shop_status,
    v_is_paused,
    v_emergency_closed,
    v_weekly_holidays,
    v_shop_tz,
    v_open_time,
    v_close_time
  FROM public.shops
  WHERE id = NEW.shop_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target barber shop does not exist.';
  END IF;
  IF v_shop_status != 'approved' THEN
    RAISE EXCEPTION 'Cannot join queue for unapproved or suspended shop.';
  END IF;

  v_local_date := (timezone(v_shop_tz, now()))::DATE;

  IF NOT NEW.is_walkin THEN
    IF v_emergency_closed OR v_is_paused THEN
      RAISE EXCEPTION 'Shop paused';
    END IF;
    IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_weekly_holidays)
       OR EXISTS (
         SELECT 1 FROM public.shop_holidays
         WHERE shop_id = NEW.shop_id AND holiday_date = v_local_date
       ) THEN
      RAISE EXCEPTION 'Shop closed for holiday';
    END IF;
    IF NOT public.is_shop_currently_open(v_open_time, v_close_time, v_shop_tz) THEN
      RAISE EXCEPTION 'Shop closed';
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.services
    WHERE id = NEW.service_id AND shop_id = NEW.shop_id AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Service unavailable';
  END IF;

  IF NEW.barber_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.barbers
    WHERE id = NEW.barber_id AND shop_id = NEW.shop_id AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Unavailable barber';
  END IF;

  IF NEW.customer_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.queue_entries
    WHERE customer_id = NEW.customer_id
      AND status::text IN ('waiting', 'called', 'in_service', 'skipped')
      AND id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
  ) THEN
    RAISE EXCEPTION 'Already queued';
  END IF;

  NEW.queue_date := v_local_date;
  INSERT INTO public.shop_daily_counters (shop_id, queue_date, last_number)
    VALUES (NEW.shop_id, NEW.queue_date, 1)
    ON CONFLICT (shop_id, queue_date) DO UPDATE
      SET last_number = public.shop_daily_counters.last_number + 1
    RETURNING last_number INTO v_next_number;

  NEW.queue_number := v_next_number;
  NEW.status := 'waiting';
  NEW.is_billable := false;
  NEW.called_at := NULL;
  NEW.completed_at := NULL;
  NEW.qr_code_token := COALESCE(NEW.qr_code_token, gen_random_uuid());
  NEW.created_at := COALESCE(NEW.created_at, timezone('utc'::text, now()));
  NEW.updated_at := timezone('utc'::text, now());

  IF NEW.is_walkin = true THEN
    NEW.checked_in_at := COALESCE(NEW.checked_in_at, timezone('utc'::text, now()));
  ELSE
    NEW.checked_in_at := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.reserve_checkout(
  actor UUID,
  shop UUID,
  service UUID,
  barber UUID,
  expected INTEGER,
  settlement INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  o public.payment_orders;
  fee INTEGER;
  price INTEGER;
  v_enabled BOOLEAN;
  v_shop RECORD;
  v_local_date DATE;
  v_holidays INTEGER[];
  v_tz TEXT;
  v_active_count INTEGER;
BEGIN
  PERFORM 1 FROM public.profiles WHERE id = actor AND account_state = 'active' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inactive account';
  END IF;

  UPDATE public.payment_orders
    SET status = 'expired'
    WHERE customer_id = actor AND status = 'pending' AND expires_at <= now();

  SELECT * INTO o FROM public.payment_orders WHERE customer_id = actor AND status = 'pending';
  IF FOUND THEN
    IF o.shop_id = shop
       AND o.service_id IS NOT DISTINCT FROM service
       AND o.barber_id IS NOT DISTINCT FROM barber
       AND o.amount_paise = coalesce(settlement, expected) THEN
      RETURN to_jsonb(o);
    END IF;
    RAISE EXCEPTION 'Another checkout pending';
  END IF;

  IF settlement IS NOT NULL THEN
    IF service IS NOT NULL OR settlement <= 0
       OR NOT EXISTS (SELECT FROM public.shops WHERE id = shop AND owner_id = actor)
       OR settlement > (
         SELECT coalesce(sum(amount_paise), 0)
         FROM public.financial_ledger
         WHERE shop_id = shop AND kind IN ('walkin', 'settlement', 'reversal')
       ) THEN
      RAISE EXCEPTION 'Invalid settlement';
    END IF;
    fee := settlement;
  ELSE
    SELECT
      id,
      status,
      is_queue_paused,
      COALESCE(emergency_closed, false) AS emergency_closed,
      COALESCE(weekly_holidays, '{}') AS weekly_holidays,
      COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata') AS tz,
      opening_time,
      closing_time,
      queue_capacity
    INTO v_shop
    FROM public.shops
    WHERE id = shop
    FOR SHARE;

    IF NOT FOUND OR v_shop.status <> 'approved' THEN
      RAISE EXCEPTION 'Shop unavailable';
    END IF;

    IF v_shop.is_queue_paused OR v_shop.emergency_closed THEN
      RAISE EXCEPTION 'Shop paused';
    END IF;

    v_tz := v_shop.tz;
    v_holidays := v_shop.weekly_holidays;
    v_local_date := (timezone(v_tz, now()))::DATE;

    IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_holidays)
       OR EXISTS (SELECT 1 FROM public.shop_holidays WHERE shop_id = shop AND holiday_date = v_local_date) THEN
      RAISE EXCEPTION 'Shop closed for holiday';
    END IF;

    IF NOT public.is_shop_currently_open(v_shop.opening_time, v_shop.closing_time, v_tz) THEN
      RAISE EXCEPTION 'Shop closed';
    END IF;

    IF v_shop.queue_capacity IS NOT NULL THEN
      SELECT count(*) INTO v_active_count
      FROM public.queue_entries
      WHERE shop_id = shop AND status::text IN ('waiting', 'called', 'in_service');
      IF v_active_count >= v_shop.queue_capacity THEN
        RAISE EXCEPTION 'Queue full';
      END IF;
    END IF;

    SELECT round(s.price * 100)::integer
      INTO price
      FROM public.services s
      WHERE s.id = service AND s.shop_id = shop AND s.is_active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Service unavailable';
    END IF;

    IF barber IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.barbers WHERE id = barber AND shop_id = shop AND is_active
      ) THEN
        RAISE EXCEPTION 'Unavailable barber';
      END IF;
    ELSIF EXISTS (SELECT 1 FROM public.barbers WHERE shop_id = shop)
      AND NOT EXISTS (SELECT 1 FROM public.barbers WHERE shop_id = shop AND is_active) THEN
      RAISE EXCEPTION 'Unavailable barber';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.queue_entries
      WHERE customer_id = actor AND status::text IN ('waiting', 'called', 'in_service', 'skipped')
    ) THEN
      RAISE EXCEPTION 'Already queued';
    END IF;

    SELECT fees_enabled, CASE WHEN fees_enabled THEN online_paise ELSE 0 END
      INTO STRICT v_enabled, fee
      FROM public.platform_settings WHERE id = 1;

    IF expected IS DISTINCT FROM fee THEN
      RAISE EXCEPTION 'Fee changed';
    END IF;

    IF fee = 0 THEN
      INSERT INTO public.queue_entries(shop_id, customer_id, service_id, barber_id, is_walkin, status)
        VALUES(shop, actor, service, barber, false, 'waiting')
        RETURNING id INTO o.queue_id;
      RETURN jsonb_build_object('ticket', o.queue_id);
    END IF;
  END IF;

  INSERT INTO public.payment_orders(customer_id, shop_id, service_id, barber_id, price_paise, amount_paise)
    VALUES(actor, shop, service, barber, price, fee)
    RETURNING * INTO o;
  RETURN to_jsonb(o);
END;
$$;

CREATE OR REPLACE FUNCTION public.join_zero_fee_queue(
  p_shop_id UUID,
  p_service_id UUID,
  p_barber_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_fee INTEGER;
  v_res JSONB;
BEGIN
  IF v_actor IS NULL OR NOT public.account_active() THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  SELECT CASE WHEN fees_enabled THEN online_paise ELSE 0 END
    INTO STRICT v_fee
    FROM public.platform_settings
    WHERE id = 1;

  IF v_fee <> 0 THEN
    RAISE EXCEPTION 'Verified checkout required';
  END IF;

  v_res := public.reserve_checkout(v_actor, p_shop_id, p_service_id, p_barber_id, 0, NULL);
  RETURN v_res || jsonb_build_object('test_mode', true);
END;
$$;

REVOKE ALL ON FUNCTION public.is_shop_currently_open(TIME, TIME, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_shop_currently_open(TIME, TIME, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.join_zero_fee_queue(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_zero_fee_queue(UUID, UUID, UUID) TO authenticated;

-- ============================================================================
-- Stage X (20261213000006): Per-Channel Fee Toggles & Payment Readiness Guard
-- ============================================================================
ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS online_fee_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS walkin_fee_enabled BOOLEAN NOT NULL DEFAULT false;

UPDATE public.platform_settings
SET
  online_paise = 0,
  walkin_paise = 0,
  fees_enabled = false,
  online_fee_enabled = false,
  walkin_fee_enabled = false,
  fee_effective_at = now(),
  updated_at = now()
WHERE id = 1 AND updated_by IS NULL;

CREATE OR REPLACE FUNCTION public.get_fee_policy() RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'online_paise', CASE WHEN COALESCE(fees_enabled, true) AND online_fee_enabled THEN online_paise ELSE 0 END,
    'walkin_paise', CASE WHEN COALESCE(fees_enabled, true) AND walkin_fee_enabled THEN walkin_paise ELSE 0 END,
    'configured_online_paise', online_paise,
    'configured_walkin_paise', walkin_paise,
    'online_fee_enabled', (COALESCE(fees_enabled, true) AND online_fee_enabled),
    'walkin_fee_enabled', (COALESCE(fees_enabled, true) AND walkin_fee_enabled),
    'fees_enabled', (COALESCE(fees_enabled, true) AND (online_fee_enabled OR walkin_fee_enabled)),
    'frequency', frequency,
    'maintenance_mode', maintenance_mode,
    'min_app_version', min_app_version,
    'settlement_due_days', settlement_due_days,
    'fee_effective_at', fee_effective_at
  ) FROM public.platform_settings WHERE id = 1;
$$;

CREATE OR REPLACE FUNCTION public.set_payment_fee_settings(
  p_online_fee_enabled BOOLEAN,
  p_walkin_fee_enabled BOOLEAN,
  p_online_paise INTEGER,
  p_walkin_paise INTEGER,
  p_frequency TEXT,
  p_backend_ready BOOLEAN DEFAULT false
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_scope TEXT;
  v_prev JSONB;
  v_next JSONB;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Super Admin access required';
  END IF;
  SELECT admin_scope INTO v_scope FROM public.profiles WHERE id = auth.uid();
  IF v_scope IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Only Super Admin accounts can change convenience fee configuration';
  END IF;

  IF p_online_paise IS NULL OR p_online_paise < 0 OR p_online_paise > 100000 THEN
    RAISE EXCEPTION 'Online fee must be between ₹0 and ₹1000';
  END IF;
  IF p_walkin_paise IS NULL OR p_walkin_paise < 0 OR p_walkin_paise > 100000 THEN
    RAISE EXCEPTION 'Walk-in fee must be between ₹0 and ₹1000';
  END IF;
  IF p_frequency NOT IN ('daily', 'weekly', 'monthly') THEN
    RAISE EXCEPTION 'Invalid settlement frequency';
  END IF;

  IF COALESCE(p_online_fee_enabled, false) AND p_online_paise > 0 AND NOT COALESCE(p_backend_ready, false) THEN
    RAISE EXCEPTION 'Payment backend not configured: deploy checkout Edge Function and Razorpay test credentials before enabling paid online convenience fees';
  END IF;

  v_prev := public.get_fee_policy();

  UPDATE public.platform_settings
  SET
    online_paise = p_online_paise,
    walkin_paise = p_walkin_paise,
    online_fee_enabled = COALESCE(p_online_fee_enabled, false),
    walkin_fee_enabled = COALESCE(p_walkin_fee_enabled, false),
    fees_enabled = (COALESCE(p_online_fee_enabled, false) OR COALESCE(p_walkin_fee_enabled, false)),
    frequency = p_frequency,
    fee_effective_at = now(),
    updated_by = auth.uid(),
    updated_at = now()
  WHERE id = 1;

  v_next := public.get_fee_policy();

  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
  VALUES(
    auth.uid(),
    'FEE_POLICY_CHANGED',
    'platform_settings',
    '1',
    jsonb_build_object(
      'previous', v_prev,
      'next', v_next,
      'backend_ready', COALESCE(p_backend_ready, false)
    )
  );

  RETURN v_next;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_fee_policy(
  p_online_paise INTEGER,
  p_walkin_paise INTEGER,
  p_frequency TEXT
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_scope TEXT;
  v_prev JSONB;
  v_next JSONB;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin required'; END IF;
  SELECT admin_scope INTO v_scope FROM public.profiles WHERE id = auth.uid();
  IF v_scope IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Only Super Admin accounts can change convenience fee configuration';
  END IF;

  v_prev := public.get_fee_policy();
  UPDATE public.platform_settings
  SET
    online_paise = p_online_paise,
    walkin_paise = p_walkin_paise,
    online_fee_enabled = (p_online_paise > 0),
    walkin_fee_enabled = (p_walkin_paise > 0),
    fees_enabled = (p_online_paise > 0 OR p_walkin_paise > 0),
    frequency = p_frequency,
    fee_effective_at = now(),
    updated_by = auth.uid(),
    updated_at = now()
  WHERE id = 1;

  v_next := public.get_fee_policy();
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(auth.uid(), 'FEE_POLICY_CHANGED', 'platform_settings', '1',
      jsonb_build_object('previous', v_prev, 'next', v_next));
  RETURN v_next;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_platform_operational_settings(
  p_online_paise INTEGER,
  p_walkin_paise INTEGER,
  p_frequency TEXT,
  p_fees_enabled BOOLEAN,
  p_maintenance_mode BOOLEAN,
  p_min_app_version TEXT,
  p_settlement_due_days INTEGER
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_scope TEXT;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin required'; END IF;
  SELECT admin_scope INTO v_scope FROM public.profiles WHERE id = auth.uid();
  IF v_scope IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Super Admin scope required';
  END IF;

  UPDATE public.platform_settings
  SET online_paise = p_online_paise,
      walkin_paise = p_walkin_paise,
      online_fee_enabled = CASE WHEN COALESCE(p_fees_enabled, false) THEN (p_online_paise > 0 OR online_fee_enabled) ELSE false END,
      walkin_fee_enabled = CASE WHEN COALESCE(p_fees_enabled, false) THEN (p_walkin_paise > 0 OR walkin_fee_enabled) ELSE false END,
      frequency = p_frequency,
      fees_enabled = COALESCE(p_fees_enabled, false),
      maintenance_mode = COALESCE(p_maintenance_mode, false),
      min_app_version = COALESCE(NULLIF(trim(p_min_app_version), ''), '1.0.0'),
      settlement_due_days = COALESCE(p_settlement_due_days, 7),
      fee_effective_at = now(),
      updated_by = auth.uid(),
      updated_at = now()
  WHERE id = 1;

  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(auth.uid(), 'PLATFORM_SETTINGS_UPDATED', 'platform_settings', '1', public.get_fee_policy());
  RETURN public.get_fee_policy();
END;
$$;

CREATE OR REPLACE FUNCTION public.get_fee_settings_history() RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;
  RETURN COALESCE(
    (
      SELECT jsonb_agg(to_jsonb(row_data) ORDER BY row_data.created_at DESC)
      FROM (
        SELECT
          l.id,
          l.action,
          l.user_id,
          p.full_name AS actor_name,
          l.payload,
          l.created_at
        FROM public.audit_logs l
        LEFT JOIN public.profiles p ON p.id = l.user_id
        WHERE l.action IN ('FEE_POLICY_CHANGED', 'PLATFORM_SETTINGS_UPDATED')
        ORDER BY l.created_at DESC
        LIMIT 25
      ) row_data
    ),
    '[]'::jsonb
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_transaction() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  cap INTEGER;
  o public.payment_orders;
  price INTEGER;
  disc INTEGER;
  v_enabled BOOLEAN;
  v_online_enabled BOOLEAN;
  v_walkin_enabled BOOLEAN;
  v_online_paise INTEGER;
  v_walkin_paise INTEGER;
BEGIN
  IF tg_op = 'INSERT' THEN
    SELECT queue_capacity INTO cap FROM public.shops WHERE id = new.shop_id FOR UPDATE;
    IF cap IS NOT NULL AND (
      SELECT count(*) FROM public.queue_entries
      WHERE shop_id = new.shop_id AND status::text IN ('waiting', 'called', 'in_service')
    ) >= cap THEN
      RAISE EXCEPTION 'Queue full';
    END IF;

    SELECT round(s.price * 100)::integer,
           LEAST(round(s.price * 100)::integer, COALESCE(s.discount_paise, 0))
      INTO STRICT price, disc
      FROM public.services s
      WHERE s.id = new.service_id AND s.shop_id = new.shop_id AND s.is_active;

    new.original_price_paise := price;
    new.discount_paise := disc;
    new.refund_paise := 0;
    new.collected_paise := 0;
    new.payment_status := 'unpaid';
    new.service_started_at := NULL;
    new.created_at := now();

    SELECT COALESCE(fees_enabled, false), online_fee_enabled, walkin_fee_enabled, online_paise, walkin_paise
      INTO STRICT v_enabled, v_online_enabled, v_walkin_enabled, v_online_paise, v_walkin_paise
      FROM public.platform_settings WHERE id = 1;

    IF new.is_walkin THEN
      new.fee_paise := CASE WHEN v_enabled AND v_walkin_enabled THEN v_walkin_paise ELSE 0 END;
    ELSE
      new.fee_paise := CASE WHEN v_enabled AND v_online_enabled THEN v_online_paise ELSE 0 END;
      SELECT * INTO o FROM public.payment_orders
        WHERE payment_id IS NOT NULL AND status = 'paid' AND queue_id IS NULL
          AND customer_id = new.customer_id AND shop_id = new.shop_id
          AND service_id = new.service_id AND barber_id IS NOT DISTINCT FROM new.barber_id
        FOR UPDATE;
      IF FOUND THEN
        new.original_price_paise := o.price_paise;
        new.discount_paise := LEAST(o.price_paise, disc);
        new.fee_paise := o.amount_paise;
        new.fee_collected := true;
      ELSIF new.fee_paise <> 0 THEN
        RAISE EXCEPTION 'Verified checkout required';
      END IF;
    END IF;
  ELSE
    IF old.status::text IN ('completed', 'cancelled', 'no_show') AND new.status::text <> old.status::text THEN
      RAISE EXCEPTION 'Ticket already closed';
    END IF;
    IF old.status::text = 'in_service' AND (new.status::text IN ('waiting', 'called', 'skipped') OR new.barber_id IS DISTINCT FROM old.barber_id) THEN
      RAISE EXCEPTION 'Invalid service transition';
    END IF;
    IF new.status::text = 'called' AND old.status::text IN ('waiting', 'skipped') THEN
      new.called_at := COALESCE(new.called_at, now());
    END IF;
    IF new.status::text = 'in_service' AND old.status::text IN ('waiting', 'called') THEN
      PERFORM 1 FROM public.shops WHERE id = new.shop_id FOR UPDATE;
      IF new.barber_id IS NULL THEN
        SELECT b.id INTO new.barber_id FROM public.barbers b
          WHERE b.shop_id = new.shop_id AND b.is_active
            AND NOT EXISTS (SELECT FROM public.queue_entries q WHERE q.barber_id = b.id AND q.status::text = 'in_service')
          ORDER BY b.id LIMIT 1 FOR UPDATE;
        IF new.barber_id IS NULL AND (EXISTS (SELECT FROM public.barbers WHERE shop_id = new.shop_id) OR EXISTS (SELECT FROM public.queue_entries WHERE shop_id = new.shop_id AND status::text = 'in_service')) THEN
          RAISE EXCEPTION 'No free chair';
        END IF;
      END IF;
      IF new.barber_id IS NOT NULL THEN
        PERFORM 1 FROM public.barbers WHERE id = new.barber_id AND shop_id = new.shop_id AND is_active FOR UPDATE;
        IF NOT FOUND OR EXISTS (SELECT FROM public.queue_entries WHERE barber_id = new.barber_id AND status::text = 'in_service' AND id <> new.id) THEN
          RAISE EXCEPTION 'Chair unavailable';
        END IF;
      END IF;
      new.service_started_at := now();
      new.called_at := COALESCE(new.called_at, now());
    END IF;
    IF new.status::text = 'completed' AND old.status::text <> 'completed' THEN
      new.completed_at := now();
    END IF;
  END IF;
  RETURN new;
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_checkout(
  actor UUID,
  shop UUID,
  service UUID,
  barber UUID,
  expected INTEGER,
  settlement INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  o public.payment_orders;
  fee INTEGER;
  price INTEGER;
  v_shop RECORD;
  v_local_date DATE;
  v_holidays INTEGER[];
  v_tz TEXT;
  v_active_count INTEGER;
BEGIN
  PERFORM 1 FROM public.profiles WHERE id = actor AND account_state = 'active' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inactive account';
  END IF;

  UPDATE public.payment_orders
    SET status = 'expired'
    WHERE customer_id = actor AND status = 'pending' AND expires_at <= now();

  SELECT * INTO o FROM public.payment_orders WHERE customer_id = actor AND status = 'pending';
  IF FOUND THEN
    IF o.shop_id = shop
       AND o.service_id IS NOT DISTINCT FROM service
       AND o.barber_id IS NOT DISTINCT FROM barber
       AND o.amount_paise = coalesce(settlement, expected) THEN
      RETURN to_jsonb(o);
    END IF;
    RAISE EXCEPTION 'Another checkout pending';
  END IF;

  IF settlement IS NOT NULL THEN
    IF service IS NOT NULL OR settlement <= 0
       OR NOT EXISTS (SELECT FROM public.shops WHERE id = shop AND owner_id = actor)
       OR settlement > (
         SELECT coalesce(sum(amount_paise), 0)
         FROM public.financial_ledger
         WHERE shop_id = shop AND kind IN ('walkin', 'settlement', 'reversal')
       ) THEN
      RAISE EXCEPTION 'Invalid settlement';
    END IF;
    fee := settlement;
  ELSE
    SELECT
      id,
      status,
      is_queue_paused,
      COALESCE(emergency_closed, false) AS emergency_closed,
      COALESCE(weekly_holidays, '{}') AS weekly_holidays,
      COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata') AS tz,
      opening_time,
      closing_time,
      queue_capacity
    INTO v_shop
    FROM public.shops
    WHERE id = shop
    FOR SHARE;

    IF NOT FOUND OR v_shop.status <> 'approved' THEN
      RAISE EXCEPTION 'Shop unavailable';
    END IF;

    IF v_shop.is_queue_paused OR v_shop.emergency_closed THEN
      RAISE EXCEPTION 'Shop paused';
    END IF;

    v_tz := v_shop.tz;
    v_holidays := v_shop.weekly_holidays;
    v_local_date := (timezone(v_tz, now()))::DATE;

    IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_holidays)
       OR EXISTS (SELECT 1 FROM public.shop_holidays WHERE shop_id = shop AND holiday_date = v_local_date) THEN
      RAISE EXCEPTION 'Shop closed for holiday';
    END IF;

    IF NOT public.is_shop_currently_open(v_shop.opening_time, v_shop.closing_time, v_tz) THEN
      RAISE EXCEPTION 'Shop closed';
    END IF;

    IF v_shop.queue_capacity IS NOT NULL THEN
      SELECT count(*) INTO v_active_count
      FROM public.queue_entries
      WHERE shop_id = shop AND status::text IN ('waiting', 'called', 'in_service');
      IF v_active_count >= v_shop.queue_capacity THEN
        RAISE EXCEPTION 'Queue full';
      END IF;
    END IF;

    SELECT round(s.price * 100)::integer
      INTO price
      FROM public.services s
      WHERE s.id = service AND s.shop_id = shop AND s.is_active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Service unavailable';
    END IF;

    IF barber IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.barbers WHERE id = barber AND shop_id = shop AND is_active
      ) THEN
        RAISE EXCEPTION 'Unavailable barber';
      END IF;
    ELSIF EXISTS (SELECT 1 FROM public.barbers WHERE shop_id = shop)
      AND NOT EXISTS (SELECT 1 FROM public.barbers WHERE shop_id = shop AND is_active) THEN
      RAISE EXCEPTION 'Unavailable barber';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.queue_entries
      WHERE customer_id = actor AND status::text IN ('waiting', 'called', 'in_service', 'skipped')
    ) THEN
      RAISE EXCEPTION 'Already queued';
    END IF;

    SELECT CASE WHEN COALESCE(fees_enabled, false) AND online_fee_enabled THEN online_paise ELSE 0 END
      INTO STRICT fee
      FROM public.platform_settings WHERE id = 1;

    IF expected IS DISTINCT FROM fee THEN
      RAISE EXCEPTION 'Fee changed';
    END IF;

    IF fee = 0 THEN
      INSERT INTO public.queue_entries(shop_id, customer_id, service_id, barber_id, is_walkin, status)
        VALUES(shop, actor, service, barber, false, 'waiting')
        RETURNING id INTO o.queue_id;
      RETURN jsonb_build_object('ticket', o.queue_id);
    END IF;
  END IF;

  INSERT INTO public.payment_orders(customer_id, shop_id, service_id, barber_id, price_paise, amount_paise)
    VALUES(actor, shop, service, barber, price, fee)
    RETURNING * INTO o;
  RETURN to_jsonb(o);
END;
$$;

CREATE OR REPLACE FUNCTION public.join_zero_fee_queue(
  p_shop_id UUID,
  p_service_id UUID,
  p_barber_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_fee INTEGER;
  v_res JSONB;
BEGIN
  IF v_actor IS NULL OR NOT public.account_active() THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  SELECT CASE WHEN COALESCE(fees_enabled, false) AND online_fee_enabled THEN online_paise ELSE 0 END
    INTO STRICT v_fee
    FROM public.platform_settings
    WHERE id = 1;

  IF v_fee <> 0 THEN
    RAISE EXCEPTION 'Verified checkout required';
  END IF;

  v_res := public.reserve_checkout(v_actor, p_shop_id, p_service_id, p_barber_id, 0, NULL);
  RETURN v_res || jsonb_build_object('test_mode', true);
END;
$$;

REVOKE ALL ON FUNCTION public.set_payment_fee_settings(BOOLEAN, BOOLEAN, INTEGER, INTEGER, TEXT, BOOLEAN),
  public.get_fee_settings_history(), public.join_zero_fee_queue(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_payment_fee_settings(BOOLEAN, BOOLEAN, INTEGER, INTEGER, TEXT, BOOLEAN),
  public.get_fee_settings_history(), public.join_zero_fee_queue(UUID, UUID, UUID) TO authenticated;

-- ============================================================================
-- Stage Y (20261213000007 + 20261213000008): Exact Customer Location Preferences (Default On)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.customer_location_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  location_sharing_enabled BOOLEAN NOT NULL DEFAULT true,
  approximate_latitude DOUBLE PRECISION CHECK (
    approximate_latitude IS NULL OR (approximate_latitude >= -90 AND approximate_latitude <= 90)
  ),
  approximate_longitude DOUBLE PRECISION CHECK (
    approximate_longitude IS NULL OR (approximate_longitude >= -180 AND approximate_longitude <= 180)
  ),
  city TEXT,
  district TEXT,
  location_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT chk_customer_loc_disabled_clears_coords CHECK (
    location_sharing_enabled = true
    OR (approximate_latitude IS NULL AND approximate_longitude IS NULL)
  )
);

ALTER TABLE public.customer_location_preferences
  ALTER COLUMN location_sharing_enabled SET DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_customer_loc_shared_active
  ON public.customer_location_preferences(location_updated_at DESC)
  WHERE location_sharing_enabled = true
    AND approximate_latitude IS NOT NULL
    AND approximate_longitude IS NOT NULL;

CREATE OR REPLACE FUNCTION public.fn_sync_customer_location_privacy()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT COALESCE(NEW.location_sharing_enabled, true) THEN
    NEW.location_sharing_enabled := false;
    NEW.approximate_latitude := NULL;
    NEW.approximate_longitude := NULL;
    NEW.city := NULL;
    NEW.district := NULL;
    NEW.location_updated_at := NULL;
  ELSE
    NEW.location_sharing_enabled := true;
    NEW.location_updated_at := COALESCE(NEW.location_updated_at, timezone('utc'::text, now()));
  END IF;

  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_customer_location_privacy ON public.customer_location_preferences;
CREATE TRIGGER trg_sync_customer_location_privacy
  BEFORE INSERT OR UPDATE ON public.customer_location_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_sync_customer_location_privacy();

ALTER TABLE public.customer_location_preferences ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.customer_location_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_location_preferences TO authenticated;

DROP POLICY IF EXISTS active_only ON public.customer_location_preferences;
CREATE POLICY active_only ON public.customer_location_preferences
  AS RESTRICTIVE TO authenticated
  USING ((SELECT public.account_active()));

DROP POLICY IF EXISTS customer_loc_select_policy ON public.customer_location_preferences;
CREATE POLICY customer_loc_select_policy ON public.customer_location_preferences
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (
      (SELECT public.is_admin())
      AND location_sharing_enabled = true
    )
  );

DROP POLICY IF EXISTS customer_loc_insert_policy ON public.customer_location_preferences;
CREATE POLICY customer_loc_insert_policy ON public.customer_location_preferences
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS customer_loc_update_policy ON public.customer_location_preferences;
CREATE POLICY customer_loc_update_policy ON public.customer_location_preferences
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS customer_loc_delete_policy ON public.customer_location_preferences;
CREATE POLICY customer_loc_delete_policy ON public.customer_location_preferences
  FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN VALUES ('customer_location_preferences'), ('shop_staff') LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- Stage Z (20261214000001): Men's, Women's & Unisex Smart Salon Platform Upgrade
-- ============================================================================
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
ON CONFLICT (audience, name) DO UPDATE
SET name_tamil = EXCLUDED.name_tamil,
    updated_at = timezone('utc'::text, now())
WHERE public.service_categories.name_tamil IS NULL
   OR public.service_categories.name_tamil LIKE '%à®%'
   OR public.service_categories.name_tamil LIKE '%Ã%';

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

-- ============================================================================
-- Stage AA (20261214000002): Multi-Service/Appointment Checkout,
-- Owner Appointment Status, Stylist Profile RPC & Notification Events
-- ============================================================================
ALTER TABLE public.payment_orders
  ADD COLUMN IF NOT EXISTS service_snapshots JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE OR REPLACE FUNCTION public.guard_transaction() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  cap INTEGER;
  o public.payment_orders;
  price INTEGER;
  disc INTEGER;
  v_enabled BOOLEAN;
  v_online_enabled BOOLEAN;
  v_walkin_enabled BOOLEAN;
  v_online_paise INTEGER;
  v_walkin_paise INTEGER;
BEGIN
  IF tg_op = 'INSERT' THEN
    SELECT queue_capacity INTO cap FROM public.shops WHERE id = new.shop_id FOR UPDATE;
    IF cap IS NOT NULL AND (
      SELECT count(*) FROM public.queue_entries
      WHERE shop_id = new.shop_id AND status::text IN ('waiting', 'called', 'in_service')
    ) >= cap THEN
      RAISE EXCEPTION 'Queue full';
    END IF;

    SELECT round(s.price * 100)::integer,
           LEAST(round(s.price * 100)::integer, COALESCE(s.discount_paise, 0))
      INTO STRICT price, disc
      FROM public.services s
      WHERE s.id = new.service_id AND s.shop_id = new.shop_id AND s.is_active;

    IF new.total_price_paise IS NOT NULL AND new.original_price_paise IS NOT NULL THEN
      new.discount_paise := LEAST(new.original_price_paise, COALESCE(new.discount_paise, 0));
    ELSE
      new.original_price_paise := price;
      new.discount_paise := disc;
    END IF;

    new.refund_paise := 0;
    new.collected_paise := 0;
    new.payment_status := 'unpaid';
    new.service_started_at := NULL;
    new.created_at := now();

    SELECT COALESCE(fees_enabled, false), online_fee_enabled, walkin_fee_enabled, online_paise, walkin_paise
      INTO STRICT v_enabled, v_online_enabled, v_walkin_enabled, v_online_paise, v_walkin_paise
      FROM public.platform_settings WHERE id = 1;

    IF new.is_walkin THEN
      new.fee_paise := CASE WHEN v_enabled AND v_walkin_enabled THEN v_walkin_paise ELSE 0 END;
    ELSE
      new.fee_paise := CASE WHEN v_enabled AND v_online_enabled THEN v_online_paise ELSE 0 END;
      SELECT * INTO o FROM public.payment_orders
        WHERE payment_id IS NOT NULL AND status = 'paid' AND queue_id IS NULL
          AND customer_id = new.customer_id AND shop_id = new.shop_id
          AND service_id = new.service_id AND barber_id IS NOT DISTINCT FROM new.barber_id
        FOR UPDATE;
      IF FOUND THEN
        new.original_price_paise := o.price_paise;
        new.discount_paise := LEAST(o.price_paise, COALESCE(new.discount_paise, disc));
        new.fee_paise := o.amount_paise;
        new.fee_collected := true;
      ELSIF new.fee_paise <> 0 THEN
        RAISE EXCEPTION 'Verified checkout required';
      END IF;
    END IF;
  ELSE
    IF old.status::text IN ('completed', 'cancelled', 'no_show') AND new.status::text <> old.status::text THEN
      RAISE EXCEPTION 'Ticket already closed';
    END IF;
    IF old.status::text = 'in_service' AND (new.status::text IN ('waiting', 'called', 'skipped') OR new.barber_id IS DISTINCT FROM old.barber_id) THEN
      RAISE EXCEPTION 'Invalid service transition';
    END IF;
    IF new.status::text = 'called' AND old.status::text IN ('waiting', 'skipped') THEN
      new.called_at := COALESCE(new.called_at, now());
    END IF;
    IF new.status::text = 'in_service' AND old.status::text IN ('waiting', 'called') THEN
      PERFORM 1 FROM public.shops WHERE id = new.shop_id FOR UPDATE;
      IF new.barber_id IS NULL THEN
        SELECT b.id INTO new.barber_id FROM public.barbers b
          WHERE b.shop_id = new.shop_id AND b.is_active
            AND NOT EXISTS (SELECT FROM public.queue_entries q WHERE q.barber_id = b.id AND q.status::text = 'in_service')
          ORDER BY b.id LIMIT 1 FOR UPDATE;
        IF new.barber_id IS NULL AND (EXISTS (SELECT FROM public.barbers WHERE shop_id = new.shop_id) OR EXISTS (SELECT FROM public.queue_entries WHERE shop_id = new.shop_id AND status::text = 'in_service')) THEN
          RAISE EXCEPTION 'No free chair';
        END IF;
      END IF;
      IF new.barber_id IS NOT NULL THEN
        PERFORM 1 FROM public.barbers WHERE id = new.barber_id AND shop_id = new.shop_id AND is_active FOR UPDATE;
        IF NOT FOUND OR EXISTS (SELECT FROM public.queue_entries WHERE barber_id = new.barber_id AND status::text = 'in_service' AND id <> new.id) THEN
          RAISE EXCEPTION 'Chair unavailable';
        END IF;
      END IF;
      new.service_started_at := now();
      new.called_at := COALESCE(new.called_at, now());
    END IF;
    IF new.status::text = 'completed' AND old.status::text <> 'completed' THEN
      new.completed_at := now();
    END IF;
  END IF;
  RETURN new;
END;
$$;

DROP FUNCTION IF EXISTS public.reserve_checkout(UUID, UUID, UUID, UUID, INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION public.reserve_checkout(
  actor UUID,
  shop UUID,
  service UUID,
  barber UUID,
  expected INTEGER,
  settlement INTEGER,
  p_service_ids UUID[] DEFAULT NULL,
  p_appointment_id UUID DEFAULT NULL,
  p_preferred_gender TEXT DEFAULT NULL,
  p_customer_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  o public.payment_orders;
  fee INTEGER;
  v_price INTEGER := 0;
  v_shop RECORD;
  v_local_date DATE;
  v_holidays INTEGER[];
  v_tz TEXT;
  v_active_count INTEGER;
  v_service_ids UUID[];
  v_svc_id UUID;
  v_svc RECORD;
  v_total_original_paise INTEGER := 0;
  v_total_discount_paise INTEGER := 0;
  v_total_duration INTEGER := 0;
  v_seq INTEGER := 0;
  v_appt public.appointments%ROWTYPE;
  v_snapshots JSONB := '[]'::jsonb;
BEGIN
  PERFORM 1 FROM public.profiles WHERE id = actor AND account_state = 'active' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inactive account';
  END IF;

  UPDATE public.payment_orders
    SET status = 'expired'
    WHERE customer_id = actor AND status = 'pending' AND expires_at <= now();

  SELECT * INTO o FROM public.payment_orders WHERE customer_id = actor AND status = 'pending';
  IF FOUND THEN
    IF o.shop_id = shop
       AND o.appointment_id IS NOT DISTINCT FROM p_appointment_id
       AND o.service_id IS NOT DISTINCT FROM service
       AND o.barber_id IS NOT DISTINCT FROM barber
       AND o.amount_paise = coalesce(settlement, expected) THEN
      RETURN to_jsonb(o);
    END IF;
    RAISE EXCEPTION 'Another checkout pending';
  END IF;

  IF settlement IS NOT NULL THEN
    IF service IS NOT NULL OR p_appointment_id IS NOT NULL OR settlement <= 0
       OR NOT EXISTS (SELECT FROM public.shops WHERE id = shop AND owner_id = actor)
       OR settlement > (
         SELECT coalesce(sum(amount_paise), 0)
         FROM public.financial_ledger
         WHERE shop_id = shop AND kind IN ('walkin', 'settlement', 'reversal')
       ) THEN
      RAISE EXCEPTION 'Invalid settlement';
    END IF;
    fee := settlement;
  ELSIF p_appointment_id IS NOT NULL THEN
    SELECT * INTO v_appt
    FROM public.appointments
    WHERE id = p_appointment_id AND customer_id = actor AND shop_id = shop
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Appointment unavailable';
    END IF;
    IF v_appt.appointment_status = 'confirmed' AND v_appt.payment_status = 'paid' THEN
      RETURN jsonb_build_object('appointment_id', v_appt.id, 'confirmed', true);
    END IF;
    IF v_appt.appointment_status NOT IN ('pending_payment', 'confirmed') THEN
      RAISE EXCEPTION 'Appointment unavailable';
    END IF;

    SELECT CASE WHEN COALESCE(fees_enabled, false) AND online_fee_enabled THEN online_paise ELSE 0 END
      INTO STRICT fee
      FROM public.platform_settings WHERE id = 1;

    IF expected IS DISTINCT FROM fee THEN
      RAISE EXCEPTION 'Fee changed';
    END IF;

    v_price := COALESCE(v_appt.total_service_amount_paise, 0);
    IF fee = 0 THEN
      UPDATE public.appointments
      SET appointment_status = 'confirmed',
          payment_status = 'not_required',
          convenience_fee_paise = 0,
          updated_at = timezone('utc'::text, now())
      WHERE id = v_appt.id;
      RETURN jsonb_build_object('appointment_id', v_appt.id, 'confirmed', true);
    END IF;

    SELECT array_agg(service_id ORDER BY sequence_number)
      INTO v_service_ids
      FROM public.appointment_services
      WHERE appointment_id = v_appt.id AND service_id IS NOT NULL;

    INSERT INTO public.payment_orders(
      customer_id, shop_id, service_id, barber_id, price_paise, amount_paise,
      service_ids, appointment_id, preferred_stylist_gender, customer_notes
    ) VALUES (
      actor, shop, v_service_ids[1], COALESCE(v_appt.selected_stylist_id, barber),
      v_price, fee, COALESCE(v_service_ids, '{}'::uuid[]), p_appointment_id,
      COALESCE(p_preferred_gender, v_appt.preferred_stylist_gender),
      COALESCE(NULLIF(trim(COALESCE(p_customer_notes, '')), ''), v_appt.customer_notes)
    ) RETURNING * INTO o;
    RETURN to_jsonb(o);
  ELSE
    IF p_service_ids IS NOT NULL AND array_length(p_service_ids, 1) > 0 THEN
      v_service_ids := p_service_ids;
    ELSIF service IS NOT NULL THEN
      v_service_ids := ARRAY[service];
    ELSE
      RAISE EXCEPTION 'Service unavailable';
    END IF;

    SELECT
      id, status, is_queue_paused,
      COALESCE(emergency_closed, false) AS emergency_closed,
      COALESCE(weekly_holidays, '{}') AS weekly_holidays,
      COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata') AS tz,
      opening_time, closing_time, queue_capacity,
      COALESCE(supports_live_queue, true) AS supports_live_queue
    INTO v_shop
    FROM public.shops
    WHERE id = shop
    FOR SHARE;

    IF NOT FOUND OR v_shop.status <> 'approved' THEN
      RAISE EXCEPTION 'Shop unavailable';
    END IF;
    IF NOT v_shop.supports_live_queue THEN
      RAISE EXCEPTION 'Shop unavailable';
    END IF;
    IF v_shop.is_queue_paused OR v_shop.emergency_closed THEN
      RAISE EXCEPTION 'Shop paused';
    END IF;

    v_tz := v_shop.tz;
    v_holidays := v_shop.weekly_holidays;
    v_local_date := (timezone(v_tz, now()))::DATE;

    IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_holidays)
       OR EXISTS (SELECT 1 FROM public.shop_holidays WHERE shop_id = shop AND holiday_date = v_local_date) THEN
      RAISE EXCEPTION 'Shop closed for holiday';
    END IF;
    IF NOT public.is_shop_currently_open(v_shop.opening_time, v_shop.closing_time, v_tz) THEN
      RAISE EXCEPTION 'Shop closed';
    END IF;

    IF v_shop.queue_capacity IS NOT NULL THEN
      SELECT count(*) INTO v_active_count
      FROM public.queue_entries
      WHERE shop_id = shop AND status::text IN ('waiting', 'called', 'in_service');
      IF v_active_count >= v_shop.queue_capacity THEN
        RAISE EXCEPTION 'Queue full';
      END IF;
    END IF;

    FOR v_svc_id IN SELECT unnest(v_service_ids) LOOP
      SELECT s.id, s.name, s.service_audience, s.price, COALESCE(s.discount_paise, 0) AS discount_paise, s.avg_minutes,
             COALESCE(s.supports_live_queue, true) AS supports_live_queue
      INTO v_svc
      FROM public.services s
      WHERE s.id = v_svc_id AND s.shop_id = shop AND s.is_active = true;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Service unavailable';
      END IF;
      IF NOT v_svc.supports_live_queue THEN
        RAISE EXCEPTION 'Service unavailable';
      END IF;
      v_total_original_paise := v_total_original_paise + GREATEST(0, round(v_svc.price * 100)::integer);
      v_total_discount_paise := v_total_discount_paise + LEAST(GREATEST(0, round(v_svc.price * 100)::integer), v_svc.discount_paise);
      v_total_duration := v_total_duration + GREATEST(1, v_svc.avg_minutes);
      v_snapshots := v_snapshots || jsonb_build_object(
        'service_id', v_svc.id,
        'name', v_svc.name,
        'audience', COALESCE(v_svc.service_audience, 'all'),
        'price_paise', GREATEST(0, round(v_svc.price * 100)::integer - LEAST(GREATEST(0, round(v_svc.price * 100)::integer), v_svc.discount_paise)),
        'duration_minutes', GREATEST(1, v_svc.avg_minutes)
      );
    END LOOP;
    v_price := GREATEST(0, v_total_original_paise - v_total_discount_paise);

    IF barber IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.barbers WHERE id = barber AND shop_id = shop AND is_active
      ) THEN
        RAISE EXCEPTION 'Unavailable barber';
      END IF;
    ELSIF EXISTS (SELECT 1 FROM public.barbers WHERE shop_id = shop)
      AND NOT EXISTS (SELECT 1 FROM public.barbers WHERE shop_id = shop AND is_active) THEN
      RAISE EXCEPTION 'Unavailable barber';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.queue_entries
      WHERE customer_id = actor AND status::text IN ('waiting', 'called', 'in_service', 'skipped')
    ) THEN
      RAISE EXCEPTION 'Already queued';
    END IF;

    SELECT CASE WHEN COALESCE(fees_enabled, false) AND online_fee_enabled THEN online_paise ELSE 0 END
      INTO STRICT fee
      FROM public.platform_settings WHERE id = 1;

    IF expected IS DISTINCT FROM fee THEN
      RAISE EXCEPTION 'Fee changed';
    END IF;

    IF fee = 0 THEN
      INSERT INTO public.queue_entries(
        shop_id, customer_id, service_id, barber_id, is_walkin, status,
        original_price_paise, discount_paise,
        total_price_paise, total_duration_minutes, booking_type,
        preferred_stylist_gender, customer_notes, fee_paise
      ) VALUES (
        shop, actor, v_service_ids[1], barber, false, 'waiting',
        v_total_original_paise, v_total_discount_paise,
        v_price, v_total_duration, 'live_queue',
        p_preferred_gender, NULLIF(trim(COALESCE(p_customer_notes, '')), ''), 0
      ) RETURNING id INTO o.queue_id;

      FOREACH v_svc_id IN ARRAY v_service_ids LOOP
        v_seq := v_seq + 1;
        SELECT s.id, s.name, s.service_audience, s.price, COALESCE(s.discount_paise, 0) AS discount_paise, s.avg_minutes
        INTO v_svc FROM public.services s WHERE s.id = v_svc_id;
        INSERT INTO public.queue_entry_services (
          queue_entry_id, shop_id, service_id, service_name_snapshot,
          service_audience_snapshot, price_snapshot_paise, duration_snapshot_minutes,
          assigned_stylist_id, sequence_number, service_status
        ) VALUES (
          o.queue_id, shop, v_svc.id, v_svc.name,
          COALESCE(v_svc.service_audience, 'all'),
          GREATEST(0, GREATEST(0, round(v_svc.price * 100)::integer) - v_svc.discount_paise),
          GREATEST(1, v_svc.avg_minutes),
          barber, v_seq, CASE WHEN v_seq = 1 THEN 'ready' ELSE 'pending' END
        );
      END LOOP;
      RETURN jsonb_build_object('ticket', o.queue_id);
    END IF;
  END IF;

  INSERT INTO public.payment_orders(
    customer_id, shop_id, service_id, barber_id, price_paise, amount_paise,
    service_ids, service_snapshots, appointment_id, preferred_stylist_gender, customer_notes
  ) VALUES (
    actor, shop, COALESCE(v_service_ids[1], service), barber, v_price, fee,
    COALESCE(v_service_ids, CASE WHEN service IS NOT NULL THEN ARRAY[service] ELSE '{}'::uuid[] END),
    v_snapshots, p_appointment_id, p_preferred_gender, NULLIF(trim(COALESCE(p_customer_notes, '')), '')
  ) RETURNING * INTO o;
  RETURN to_jsonb(o);
END;
$$;

CREATE OR REPLACE FUNCTION public.capture_checkout(
  ref UUID,
  link TEXT,
  payment TEXT,
  amount INTEGER,
  charges INTEGER
)
RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  o public.payment_orders;
  ticket UUID;
  v_svc_ids UUID[];
  v_svc_id UUID;
  v_svc RECORD;
  v_seq INTEGER := 0;
  v_orig_paise INTEGER := 0;
  v_disc_paise INTEGER := 0;
  v_final_paise INTEGER := 0;
  v_total_dur INTEGER := 0;
BEGIN
  SELECT * INTO STRICT o FROM public.payment_orders WHERE id = ref FOR UPDATE;
  IF o.provider_link IS DISTINCT FROM link OR payment IS NULL OR o.amount_paise IS DISTINCT FROM amount THEN
    RAISE EXCEPTION 'Payment mismatch';
  END IF;
  IF o.payment_id = payment THEN
    RETURN o.status;
  END IF;
  IF o.payment_id IS NOT NULL THEN
    RAISE EXCEPTION 'Conflicting payment';
  END IF;

  UPDATE public.payment_orders
  SET payment_id = payment, gateway_paise = charges, status = 'paid'
  WHERE id = ref;

  BEGIN
    IF o.expires_at <= now()
       OR NOT EXISTS (SELECT FROM public.profiles WHERE id = o.customer_id AND account_state = 'active') THEN
      RAISE EXCEPTION 'Expired';
    END IF;
    PERFORM 1 FROM public.shops WHERE id = o.shop_id FOR UPDATE;

    IF o.appointment_id IS NOT NULL THEN
      UPDATE public.appointments
      SET appointment_status = 'confirmed',
          payment_status = 'paid',
          convenience_fee_paise = o.amount_paise,
          updated_at = timezone('utc'::text, now())
      WHERE id = o.appointment_id AND shop_id = o.shop_id;
      INSERT INTO public.financial_ledger(shop_id, order_id, kind, amount_paise)
      VALUES (o.shop_id, ref, 'online', amount);
    ELSIF o.service_id IS NULL THEN
      IF NOT EXISTS (SELECT FROM public.shops WHERE id = o.shop_id AND owner_id = o.customer_id)
         OR amount > (
           SELECT coalesce(sum(amount_paise), 0)
           FROM public.financial_ledger
           WHERE shop_id = o.shop_id AND kind IN ('walkin', 'settlement', 'reversal')
         ) THEN
        RAISE EXCEPTION 'Balance changed';
      END IF;
      INSERT INTO public.financial_ledger(shop_id, order_id, kind, amount_paise)
      VALUES (o.shop_id, ref, 'settlement', -amount);
    ELSE
      PERFORM 1 FROM public.shops WHERE id = o.shop_id AND status = 'approved' AND NOT is_queue_paused AND NOT COALESCE(emergency_closed, false);
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Shop unavailable';
      END IF;

      v_svc_ids := CASE
        WHEN o.service_ids IS NOT NULL AND array_length(o.service_ids, 1) > 0 THEN o.service_ids
        ELSE ARRAY[o.service_id]
      END;

      IF o.service_snapshots IS NOT NULL AND jsonb_array_length(o.service_snapshots) > 0 THEN
        SELECT COALESCE(sum((elem->>'duration_minutes')::integer), 0)
          INTO v_total_dur
          FROM jsonb_array_elements(o.service_snapshots) AS elem;
        v_orig_paise := COALESCE(o.price_paise, 0);
      ELSE
        FOR v_svc_id IN SELECT unnest(v_svc_ids) LOOP
          SELECT s.avg_minutes INTO v_svc FROM public.services s WHERE s.id = v_svc_id;
          IF FOUND THEN
            v_total_dur := v_total_dur + GREATEST(1, v_svc.avg_minutes);
          END IF;
        END LOOP;
        v_orig_paise := COALESCE(o.price_paise, 0);
      END IF;
      v_final_paise := v_orig_paise;

      INSERT INTO public.queue_entries(
        shop_id, customer_id, service_id, barber_id, is_walkin, status,
        original_price_paise, discount_paise,
        total_price_paise, total_duration_minutes, booking_type,
        preferred_stylist_gender, customer_notes, fee_paise
      ) VALUES (
        o.shop_id, o.customer_id, v_svc_ids[1], o.barber_id, false, 'waiting',
        v_orig_paise, 0,
        v_final_paise, NULLIF(v_total_dur, 0), 'live_queue',
        o.preferred_stylist_gender, o.customer_notes, amount
      ) RETURNING id INTO ticket;

      IF o.service_snapshots IS NOT NULL AND jsonb_array_length(o.service_snapshots) > 0 THEN
        FOR v_svc IN
          SELECT (elem->>'service_id')::uuid AS id,
                 elem->>'name' AS name,
                 COALESCE(elem->>'audience', 'all') AS service_audience,
                 COALESCE((elem->>'price_paise')::integer, 0) AS price_paise,
                 GREATEST(1, COALESCE((elem->>'duration_minutes')::integer, 20)) AS avg_minutes
          FROM jsonb_array_elements(o.service_snapshots) AS elem
        LOOP
          v_seq := v_seq + 1;
          INSERT INTO public.queue_entry_services (
            queue_entry_id, shop_id, service_id, service_name_snapshot,
            service_audience_snapshot, price_snapshot_paise, duration_snapshot_minutes,
            assigned_stylist_id, sequence_number, service_status
          ) VALUES (
            ticket, o.shop_id, v_svc.id, v_svc.name,
            v_svc.service_audience, v_svc.price_paise, v_svc.avg_minutes,
            o.barber_id, v_seq, CASE WHEN v_seq = 1 THEN 'ready' ELSE 'pending' END
          );
        END LOOP;
      ELSE
        FOREACH v_svc_id IN ARRAY v_svc_ids LOOP
          v_seq := v_seq + 1;
          SELECT s.id, s.name, s.service_audience, s.avg_minutes
          INTO v_svc FROM public.services s WHERE s.id = v_svc_id;
          IF FOUND THEN
            INSERT INTO public.queue_entry_services (
              queue_entry_id, shop_id, service_id, service_name_snapshot,
              service_audience_snapshot, price_snapshot_paise, duration_snapshot_minutes,
              assigned_stylist_id, sequence_number, service_status
            ) VALUES (
              ticket, o.shop_id, v_svc.id, v_svc.name,
              COALESCE(v_svc.service_audience, 'all'),
              CASE WHEN v_seq = 1 THEN v_final_paise ELSE 0 END,
              GREATEST(1, v_svc.avg_minutes),
              o.barber_id, v_seq, CASE WHEN v_seq = 1 THEN 'ready' ELSE 'pending' END
            );
          END IF;
        END LOOP;
      END IF;

      UPDATE public.payment_orders SET queue_id = ticket WHERE id = ref;
      INSERT INTO public.financial_ledger(shop_id, queue_id, order_id, kind, amount_paise)
      VALUES (o.shop_id, ticket, ref, 'online', amount);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.payment_orders SET status = 'refund_pending' WHERE id = ref;
    RETURN 'refund_pending';
  END;

  RETURN 'paid';
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_checkout(UUID, UUID, UUID, UUID, INTEGER, INTEGER, UUID[], UUID, TEXT, TEXT),
  public.capture_checkout(UUID, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_checkout(UUID, UUID, UUID, UUID, INTEGER, INTEGER, UUID[], UUID, TEXT, TEXT),
  public.capture_checkout(UUID, TEXT, TEXT, INTEGER, INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.owner_update_appointment_status(
  p_appointment_id UUID,
  p_next_status TEXT,
  p_barber_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_appt public.appointments%ROWTYPE;
  v_shop RECORD;
  v_queue_id UUID;
  v_primary_service_id UUID;
  v_conflict_queue_id UUID;
  v_effective_stylist_id UUID;
  v_local_today DATE;
  v_grace_cutoff TIMESTAMPTZ;
  v_service_lines_count INTEGER := 0;
  v_copied_count INTEGER := 0;
BEGIN
  IF (auth.uid() IS NULL OR NOT public.account_active()) AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  IF p_next_status NOT IN ('confirmed', 'checked_in', 'in_service', 'completed', 'cancelled', 'no_show') THEN
    RAISE EXCEPTION 'Invalid appointment status';
  END IF;

  SELECT * INTO v_appt
  FROM public.appointments
  WHERE id = p_appointment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Appointment not found';
  END IF;

  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT (public.is_shop_owner(v_appt.shop_id) OR public.is_shop_staff(v_appt.shop_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('appt_lifecycle:' || v_appt.id::text));

  SELECT
    id,
    status,
    COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata') AS tz,
    COALESCE(arrival_grace_minutes, 15) AS grace_minutes
  INTO STRICT v_shop
  FROM public.shops
  WHERE id = v_appt.shop_id
  FOR SHARE;

  IF p_barber_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.barbers
    WHERE id = p_barber_id AND shop_id = v_appt.shop_id AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Selected stylist unavailable';
  END IF;

  IF v_appt.appointment_status IN ('completed', 'cancelled', 'no_show', 'rescheduled') THEN
    IF p_next_status = v_appt.appointment_status THEN
      RETURN jsonb_build_object(
        'success', true,
        'appointment_id', v_appt.id,
        'appointment_status', v_appt.appointment_status,
        'queue_entry_id', v_appt.queue_id
      );
    END IF;
    RAISE EXCEPTION 'Closed appointments cannot be updated';
  END IF;

  v_effective_stylist_id := COALESCE(p_barber_id, v_appt.selected_stylist_id);

  IF p_next_status = 'checked_in' THEN
    v_queue_id := v_appt.queue_id;
    IF v_queue_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.queue_entries WHERE id = v_queue_id
    ) THEN
      v_queue_id := NULL;
    END IF;

    IF v_queue_id IS NULL THEN
      SELECT id INTO v_queue_id
      FROM public.queue_entries
      WHERE appointment_id = v_appt.id
      ORDER BY created_at DESC
      LIMIT 1
      FOR UPDATE;
    END IF;

    IF v_appt.appointment_status = 'checked_in' THEN
      IF v_queue_id IS NULL THEN
        RAISE EXCEPTION 'Appointment has no linked queue entry';
      END IF;
      RETURN jsonb_build_object(
        'success', true,
        'appointment_id', v_appt.id,
        'appointment_status', v_appt.appointment_status,
        'queue_entry_id', v_queue_id,
        'already_checked_in', true
      );
    END IF;

    IF v_appt.appointment_status = 'pending_payment' THEN
      RAISE EXCEPTION 'Appointment payment must be completed before check-in';
    END IF;

    IF v_appt.appointment_status <> 'confirmed' THEN
      RAISE EXCEPTION 'Only confirmed appointments can be checked in';
    END IF;

    IF v_shop.status <> 'approved' THEN
      RAISE EXCEPTION 'Salon unavailable';
    END IF;

    v_local_today := (timezone(v_shop.tz, now()))::DATE;
    v_grace_cutoff := GREATEST(
      v_appt.appointment_end,
      v_appt.appointment_start + make_interval(mins => v_shop.grace_minutes)
    );

    IF v_appt.appointment_date < v_local_today OR now() > v_grace_cutoff THEN
      RAISE EXCEPTION 'Appointment check-in window has expired';
    END IF;

    IF v_queue_id IS NULL THEN
      SELECT count(*) INTO v_service_lines_count
      FROM public.appointment_services
      WHERE appointment_id = v_appt.id;

      IF v_service_lines_count = 0 THEN
        RAISE EXCEPTION 'Appointment is missing services and cannot be checked in';
      END IF;

      SELECT aps.service_id INTO v_primary_service_id
      FROM public.appointment_services aps
      JOIN public.services s ON s.id = aps.service_id AND s.shop_id = v_appt.shop_id
      WHERE aps.appointment_id = v_appt.id
      ORDER BY aps.sequence_number ASC
      LIMIT 1;

      IF v_primary_service_id IS NULL THEN
        RAISE EXCEPTION 'Appointment has no valid service for queue check-in';
      END IF;

      IF v_appt.customer_id IS NOT NULL THEN
        SELECT id INTO v_conflict_queue_id
        FROM public.queue_entries
        WHERE customer_id = v_appt.customer_id
          AND status::text IN ('waiting', 'called', 'in_service', 'skipped')
          AND id IS DISTINCT FROM v_queue_id
        LIMIT 1;

        IF FOUND THEN
          RAISE EXCEPTION 'Customer already holds an active queue ticket';
        END IF;
      END IF;

      INSERT INTO public.queue_entries(
        shop_id, customer_id, service_id, barber_id, is_walkin, status,
        checked_in_at, called_at, original_price_paise, discount_paise,
        total_price_paise, total_duration_minutes, booking_type,
        preferred_stylist_gender, customer_notes, appointment_id, fee_paise
      ) VALUES (
        v_appt.shop_id,
        v_appt.customer_id,
        v_primary_service_id,
        v_effective_stylist_id,
        false,
        'called',
        timezone('utc'::text, now()),
        timezone('utc'::text, now()),
        v_appt.total_service_amount_paise,
        0,
        v_appt.total_service_amount_paise,
        v_appt.total_duration_minutes,
        'appointment',
        v_appt.preferred_stylist_gender,
        v_appt.customer_notes,
        v_appt.id,
        0
      ) RETURNING id INTO v_queue_id;

      IF v_queue_id IS NULL THEN
        RAISE EXCEPTION 'Unable to create queue ticket for check-in';
      END IF;

      INSERT INTO public.queue_entry_services(
        queue_entry_id, shop_id, service_id, service_name_snapshot,
        service_audience_snapshot, price_snapshot_paise, duration_snapshot_minutes,
        assigned_stylist_id, sequence_number, service_status
      )
      SELECT
        v_queue_id,
        aps.shop_id,
        aps.service_id,
        aps.service_name_snapshot,
        aps.service_audience_snapshot,
        aps.price_snapshot_paise,
        aps.duration_snapshot_minutes,
        COALESCE(aps.assigned_stylist_id, v_effective_stylist_id),
        aps.sequence_number,
        CASE WHEN aps.sequence_number = 1 THEN 'ready' ELSE 'pending' END
      FROM public.appointment_services aps
      WHERE aps.appointment_id = v_appt.id
      ORDER BY aps.sequence_number ASC;

      GET DIAGNOSTICS v_copied_count = ROW_COUNT;
      IF v_copied_count = 0 THEN
        RAISE EXCEPTION 'Unable to copy appointment services to queue ticket';
      END IF;
    END IF;

    IF v_queue_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.queue_entries WHERE id = v_queue_id) THEN
      RAISE EXCEPTION 'Unable to verify linked queue ticket for check-in';
    END IF;

    UPDATE public.appointments
    SET appointment_status = 'checked_in',
        selected_stylist_id = COALESCE(p_barber_id, selected_stylist_id),
        queue_id = v_queue_id,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_appointment_id
    RETURNING * INTO v_appt;

  ELSIF p_next_status = 'in_service' THEN
    IF v_appt.appointment_status = 'in_service' THEN
      RETURN jsonb_build_object(
        'success', true,
        'appointment_id', v_appt.id,
        'appointment_status', v_appt.appointment_status,
        'queue_entry_id', v_appt.queue_id
      );
    END IF;

    IF v_appt.appointment_status <> 'checked_in' THEN
      RAISE EXCEPTION 'Appointment must be checked in before starting service';
    END IF;

    UPDATE public.appointments
    SET appointment_status = 'in_service',
        selected_stylist_id = COALESCE(p_barber_id, selected_stylist_id),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_appointment_id
    RETURNING * INTO v_appt;

    IF v_appt.queue_id IS NOT NULL THEN
      UPDATE public.queue_entries
      SET status = 'in_service',
          barber_id = COALESCE(p_barber_id, barber_id),
          called_at = COALESCE(called_at, timezone('utc'::text, now())),
          updated_at = timezone('utc'::text, now())
      WHERE id = v_appt.queue_id
        AND status::text IN ('waiting', 'called');

      UPDATE public.queue_entry_services
      SET service_status = 'in_progress',
          started_at = COALESCE(started_at, timezone('utc'::text, now()))
      WHERE id = (
        SELECT id FROM public.queue_entry_services
        WHERE queue_entry_id = v_appt.queue_id
          AND service_status IN ('ready', 'pending')
        ORDER BY sequence_number ASC
        LIMIT 1
      );
    END IF;

  ELSIF p_next_status = 'completed' THEN
    IF v_appt.appointment_status NOT IN ('checked_in', 'in_service') THEN
      RAISE EXCEPTION 'Only checked-in or in-service appointments can be completed';
    END IF;

    UPDATE public.appointments
    SET appointment_status = 'completed',
        selected_stylist_id = COALESCE(p_barber_id, selected_stylist_id),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_appointment_id
    RETURNING * INTO v_appt;

    UPDATE public.appointment_services
    SET service_status = 'completed'
    WHERE appointment_id = v_appt.id
      AND service_status IN ('pending', 'ready', 'in_progress');

    IF v_appt.queue_id IS NOT NULL THEN
      UPDATE public.queue_entries
      SET status = 'completed',
          updated_at = timezone('utc'::text, now())
      WHERE id = v_appt.queue_id
        AND status::text IN ('waiting', 'called', 'in_service', 'skipped');

      UPDATE public.queue_entry_services
      SET service_status = 'completed',
          completed_at = COALESCE(completed_at, timezone('utc'::text, now()))
      WHERE queue_entry_id = v_appt.queue_id
        AND service_status IN ('pending', 'ready', 'in_progress');
    END IF;

  ELSIF p_next_status IN ('cancelled', 'no_show') THEN
    IF v_appt.appointment_status NOT IN ('pending_payment', 'confirmed', 'checked_in', 'in_service') THEN
      RAISE EXCEPTION 'Appointment cannot be moved to %', p_next_status;
    END IF;

    UPDATE public.appointments
    SET appointment_status = p_next_status,
        selected_stylist_id = COALESCE(p_barber_id, selected_stylist_id),
        payment_status = CASE
          WHEN p_next_status = 'cancelled' AND payment_status = 'paid' THEN 'refunded'
          ELSE payment_status
        END,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_appointment_id
    RETURNING * INTO v_appt;

    UPDATE public.appointment_services
    SET service_status = 'cancelled'
    WHERE appointment_id = v_appt.id
      AND service_status <> 'completed';

    IF v_appt.queue_id IS NOT NULL THEN
      UPDATE public.queue_entries
      SET status = p_next_status::queue_status,
          updated_at = timezone('utc'::text, now())
      WHERE id = v_appt.queue_id
        AND status::text IN ('waiting', 'called', 'in_service', 'skipped');
    END IF;

    IF p_next_status = 'cancelled' THEN
      UPDATE public.payment_orders
      SET status = 'refund_pending'
      WHERE appointment_id = v_appt.id
        AND status = 'paid';
    END IF;

  ELSIF p_next_status = 'confirmed' THEN
    IF v_appt.appointment_status = 'confirmed' THEN
      RETURN jsonb_build_object(
        'success', true,
        'appointment_id', v_appt.id,
        'appointment_status', v_appt.appointment_status,
        'queue_entry_id', v_appt.queue_id
      );
    END IF;
    RAISE EXCEPTION 'Cannot revert appointment back to confirmed';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'appointment_id', v_appt.id,
    'appointment_status', v_appt.appointment_status,
    'queue_entry_id', v_appt.queue_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_update_barber_profile(
  p_shop_id UUID,
  p_barber_id UUID,
  p_gender TEXT DEFAULT NULL,
  p_specialization TEXT DEFAULT NULL,
  p_years_experience INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_gender TEXT := NULLIF(trim(COALESCE(p_gender, '')), '');
  v_barber public.barbers%ROWTYPE;
BEGIN
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Shop owner or admin required';
  END IF;
  IF v_gender IS NOT NULL AND v_gender NOT IN ('male', 'female', 'non_binary', 'prefer_not_to_say') THEN
    RAISE EXCEPTION 'Invalid stylist gender value';
  END IF;

  UPDATE public.barbers
  SET gender = v_gender,
      specialization = NULLIF(trim(COALESCE(p_specialization, '')), ''),
      years_experience = CASE WHEN p_years_experience IS NOT NULL THEN GREATEST(0, p_years_experience) ELSE years_experience END,
      updated_at = timezone('utc'::text, now())
  WHERE id = p_barber_id AND shop_id = p_shop_id
  RETURNING * INTO v_barber;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stylist not found in this salon';
  END IF;

  RETURN to_jsonb(v_barber);
END;
$$;

REVOKE ALL ON FUNCTION public.owner_update_appointment_status(UUID, TEXT, UUID),
  public.owner_update_barber_profile(UUID, UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_update_appointment_status(UUID, TEXT, UUID),
  public.owner_update_barber_profile(UUID, UUID, TEXT, TEXT, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.enqueue_salon_notification(
  p_user_id UUID,
  p_title TEXT,
  p_message TEXT,
  p_type TEXT,
  p_event_key TEXT,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;
  INSERT INTO public.notifications(user_id, title, message, type, metadata)
  VALUES (
    p_user_id,
    p_title,
    p_message,
    COALESCE(NULLIF(trim(p_type), ''), 'queue_update'),
    COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object('event_key', p_event_key)
  );
EXCEPTION WHEN OTHERS THEN
  NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_notify_appointment_events()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_shop RECORD;
  v_stylist_user UUID;
  v_when TEXT;
BEGIN
  SELECT name, owner_id, COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata') AS tz
  INTO v_shop FROM public.shops WHERE id = NEW.shop_id;
  IF NOT FOUND THEN RETURN NEW; END IF;

  v_when := to_char(timezone(v_shop.tz, NEW.appointment_start), 'DD Mon, HH12:MI AM');

  IF NEW.selected_stylist_id IS NOT NULL THEN
    SELECT user_id INTO v_stylist_user FROM public.barbers WHERE id = NEW.selected_stylist_id;
  END IF;

  IF (TG_OP = 'INSERT' AND NEW.appointment_status = 'confirmed')
     OR (TG_OP = 'UPDATE' AND OLD.appointment_status IS DISTINCT FROM NEW.appointment_status AND NEW.appointment_status = 'confirmed') THEN
    PERFORM public.enqueue_salon_notification(
      NEW.customer_id,
      'Appointment Confirmed',
      format('%s booked for %s.', v_shop.name, v_when),
      'appointment_confirmed',
      'appointment_confirmed:' || NEW.id::text,
      jsonb_build_object('appointment_id', NEW.id, 'shop_id', NEW.shop_id)
    );
    PERFORM public.enqueue_salon_notification(
      v_shop.owner_id,
      'New Salon Appointment',
      format('New appointment scheduled for %s.', v_when),
      'appointment_created',
      'owner_appointment:' || NEW.id::text,
      jsonb_build_object('appointment_id', NEW.id, 'shop_id', NEW.shop_id)
    );
    IF v_stylist_user IS NOT NULL AND v_stylist_user <> v_shop.owner_id THEN
      PERFORM public.enqueue_salon_notification(
        v_stylist_user,
        'Stylist Appointment Assigned',
        format('You have a scheduled appointment at %s on %s.', v_shop.name, v_when),
        'appointment_assigned',
        'stylist_appointment:' || NEW.id::text,
        jsonb_build_object('appointment_id', NEW.id, 'shop_id', NEW.shop_id)
      );
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.appointment_status IS DISTINCT FROM NEW.appointment_status THEN
    IF NEW.appointment_status = 'checked_in' THEN
      PERFORM public.enqueue_salon_notification(
        NEW.customer_id,
        'Checked In',
        format('You are checked in at %s.', v_shop.name),
        'appointment_checked_in',
        'appointment_checked_in:' || NEW.id::text,
        jsonb_build_object('appointment_id', NEW.id, 'shop_id', NEW.shop_id)
      );
    ELSIF NEW.appointment_status = 'cancelled' THEN
      PERFORM public.enqueue_salon_notification(
        NEW.customer_id,
        'Appointment Cancelled',
        format('Your %s appointment for %s was cancelled.', v_shop.name, v_when),
        'appointment_cancelled',
        'appointment_cancelled:' || NEW.id::text,
        jsonb_build_object('appointment_id', NEW.id, 'shop_id', NEW.shop_id)
      );
      PERFORM public.enqueue_salon_notification(
        v_shop.owner_id,
        'Appointment Cancelled',
        format('Appointment for %s was cancelled.', v_when),
        'appointment_cancelled',
        'owner_appointment_cancelled:' || NEW.id::text,
        jsonb_build_object('appointment_id', NEW.id, 'shop_id', NEW.shop_id)
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_appointment_events ON public.appointments;
CREATE TRIGGER trg_notify_appointment_events
  AFTER INSERT OR UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.fn_notify_appointment_events();

REVOKE ALL ON FUNCTION public.enqueue_salon_notification(UUID, TEXT, TEXT, TEXT, TEXT, JSONB),
  public.fn_notify_appointment_events() FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- Stage Z (20261215000001): Appointment Check-In Trigger Interop, Lifecycle,
-- Cancel/Reschedule Hardening & Appointment QR Verification
-- ============================================================================
CREATE OR REPLACE FUNCTION public.fn_assign_queue_number() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_next_number INTEGER;
  v_shop_status shop_status;
  v_is_paused BOOLEAN;
  v_emergency_closed BOOLEAN;
  v_weekly_holidays INTEGER[];
  v_shop_tz TEXT;
  v_open_time TIME;
  v_close_time TIME;
  v_local_date DATE;
  v_is_appointment BOOLEAN := (COALESCE(NEW.booking_type, 'live_queue') = 'appointment' AND NEW.appointment_id IS NOT NULL);
BEGIN
  SELECT
    status,
    is_queue_paused,
    COALESCE(emergency_closed, false),
    COALESCE(weekly_holidays, '{}'),
    COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata'),
    opening_time,
    closing_time
  INTO
    v_shop_status,
    v_is_paused,
    v_emergency_closed,
    v_weekly_holidays,
    v_shop_tz,
    v_open_time,
    v_close_time
  FROM public.shops
  WHERE id = NEW.shop_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target barber shop does not exist.';
  END IF;
  IF v_shop_status != 'approved' THEN
    RAISE EXCEPTION 'Cannot join queue for unapproved or suspended shop.';
  END IF;

  v_local_date := (timezone(v_shop_tz, now()))::DATE;

  IF NOT NEW.is_walkin AND NOT v_is_appointment THEN
    IF v_emergency_closed OR v_is_paused THEN
      RAISE EXCEPTION 'Shop paused';
    END IF;
    IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_weekly_holidays)
       OR EXISTS (
         SELECT 1 FROM public.shop_holidays
         WHERE shop_id = NEW.shop_id AND holiday_date = v_local_date
       ) THEN
      RAISE EXCEPTION 'Shop closed for holiday';
    END IF;
    IF NOT public.is_shop_currently_open(v_open_time, v_close_time, v_shop_tz) THEN
      RAISE EXCEPTION 'Shop closed';
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.services
    WHERE id = NEW.service_id
      AND shop_id = NEW.shop_id
      AND (is_active = true OR v_is_appointment)
  ) THEN
    RAISE EXCEPTION 'Service unavailable';
  END IF;

  IF NEW.barber_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.barbers
    WHERE id = NEW.barber_id AND shop_id = NEW.shop_id AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Unavailable barber';
  END IF;

  IF NEW.customer_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.queue_entries
    WHERE customer_id = NEW.customer_id
      AND status::text IN ('waiting', 'called', 'in_service', 'skipped')
      AND id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
  ) THEN
    RAISE EXCEPTION 'Already queued';
  END IF;

  NEW.queue_date := v_local_date;
  INSERT INTO public.shop_daily_counters (shop_id, queue_date, last_number)
    VALUES (NEW.shop_id, NEW.queue_date, 1)
    ON CONFLICT (shop_id, queue_date) DO UPDATE
      SET last_number = public.shop_daily_counters.last_number + 1
    RETURNING last_number INTO v_next_number;

  NEW.queue_number := v_next_number;
  NEW.is_billable := false;
  NEW.completed_at := NULL;
  NEW.qr_code_token := COALESCE(NEW.qr_code_token, gen_random_uuid());
  NEW.created_at := COALESCE(NEW.created_at, timezone('utc'::text, now()));
  NEW.updated_at := timezone('utc'::text, now());

  IF v_is_appointment THEN
    NEW.status := COALESCE(NEW.status, 'called');
    NEW.called_at := COALESCE(NEW.called_at, timezone('utc'::text, now()));
    NEW.checked_in_at := COALESCE(NEW.checked_in_at, timezone('utc'::text, now()));
  ELSIF NEW.is_walkin = true THEN
    NEW.status := 'waiting';
    NEW.called_at := NULL;
    NEW.checked_in_at := COALESCE(NEW.checked_in_at, timezone('utc'::text, now()));
  ELSE
    NEW.status := 'waiting';
    NEW.called_at := NULL;
    NEW.checked_in_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_transaction() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  cap INTEGER;
  o public.payment_orders;
  price INTEGER;
  disc INTEGER;
  v_enabled BOOLEAN;
  v_online_enabled BOOLEAN;
  v_walkin_enabled BOOLEAN;
  v_online_paise INTEGER;
  v_walkin_paise INTEGER;
  v_is_appointment BOOLEAN := (COALESCE(NEW.booking_type, 'live_queue') = 'appointment' AND NEW.appointment_id IS NOT NULL);
  v_appt_paid BOOLEAN := false;
BEGIN
  IF tg_op = 'INSERT' THEN
    SELECT queue_capacity INTO cap FROM public.shops WHERE id = new.shop_id FOR UPDATE;
    IF NOT v_is_appointment AND cap IS NOT NULL AND (
      SELECT count(*) FROM public.queue_entries
      WHERE shop_id = new.shop_id AND status::text IN ('waiting', 'called', 'in_service')
    ) >= cap THEN
      RAISE EXCEPTION 'Queue full';
    END IF;

    SELECT round(s.price * 100)::integer,
           LEAST(round(s.price * 100)::integer, COALESCE(s.discount_paise, 0))
      INTO STRICT price, disc
      FROM public.services s
      WHERE s.id = new.service_id AND s.shop_id = new.shop_id AND (s.is_active OR v_is_appointment);

    IF new.total_price_paise IS NOT NULL AND new.original_price_paise IS NOT NULL THEN
      new.discount_paise := LEAST(new.original_price_paise, COALESCE(new.discount_paise, 0));
    ELSE
      new.original_price_paise := price;
      new.discount_paise := disc;
    END IF;

    new.refund_paise := 0;
    new.collected_paise := 0;
    new.payment_status := 'unpaid';
    new.service_started_at := NULL;
    new.created_at := now();

    IF v_is_appointment THEN
      SELECT (payment_status = 'paid') INTO v_appt_paid
      FROM public.appointments
      WHERE id = new.appointment_id;

      new.fee_paise := 0;
      new.fee_collected := COALESCE(v_appt_paid, false);
    ELSE
      SELECT COALESCE(fees_enabled, false), online_fee_enabled, walkin_fee_enabled, online_paise, walkin_paise
        INTO STRICT v_enabled, v_online_enabled, v_walkin_enabled, v_online_paise, v_walkin_paise
        FROM public.platform_settings WHERE id = 1;

      IF new.is_walkin THEN
        new.fee_paise := CASE WHEN v_enabled AND v_walkin_enabled THEN v_walkin_paise ELSE 0 END;
      ELSE
        new.fee_paise := CASE WHEN v_enabled AND v_online_enabled THEN v_online_paise ELSE 0 END;
        SELECT * INTO o FROM public.payment_orders
          WHERE payment_id IS NOT NULL AND status = 'paid' AND queue_id IS NULL
            AND customer_id = new.customer_id AND shop_id = new.shop_id
            AND service_id = new.service_id AND barber_id IS NOT DISTINCT FROM new.barber_id
          FOR UPDATE;
        IF FOUND THEN
          new.original_price_paise := o.price_paise;
          new.discount_paise := LEAST(o.price_paise, COALESCE(new.discount_paise, disc));
          new.fee_paise := o.amount_paise;
          new.fee_collected := true;
        ELSIF new.fee_paise <> 0 THEN
          RAISE EXCEPTION 'Verified checkout required';
        END IF;
      END IF;
    END IF;
  ELSE
    IF old.status::text IN ('completed', 'cancelled', 'no_show') AND new.status::text <> old.status::text THEN
      RAISE EXCEPTION 'Ticket already closed';
    END IF;
    IF old.status::text = 'in_service' AND (new.status::text IN ('waiting', 'called', 'skipped') OR new.barber_id IS DISTINCT FROM old.barber_id) THEN
      RAISE EXCEPTION 'Invalid service transition';
    END IF;
    IF new.status::text = 'called' AND old.status::text IN ('waiting', 'skipped') THEN
      new.called_at := COALESCE(new.called_at, now());
    END IF;
    IF new.status::text = 'in_service' AND old.status::text IN ('waiting', 'called') THEN
      PERFORM 1 FROM public.shops WHERE id = new.shop_id FOR UPDATE;
      IF new.barber_id IS NULL THEN
        SELECT b.id INTO new.barber_id FROM public.barbers b
          WHERE b.shop_id = new.shop_id AND b.is_active
            AND NOT EXISTS (SELECT FROM public.queue_entries q WHERE q.barber_id = b.id AND q.status::text = 'in_service')
          ORDER BY b.id LIMIT 1 FOR UPDATE;
        IF new.barber_id IS NULL AND (EXISTS (SELECT FROM public.barbers WHERE shop_id = new.shop_id) OR EXISTS (SELECT FROM public.queue_entries WHERE shop_id = new.shop_id AND status::text = 'in_service')) THEN
          RAISE EXCEPTION 'No free chair';
        END IF;
      END IF;
      IF new.barber_id IS NOT NULL THEN
        PERFORM 1 FROM public.barbers WHERE id = new.barber_id AND shop_id = new.shop_id AND is_active FOR UPDATE;
        IF NOT FOUND OR EXISTS (SELECT FROM public.queue_entries WHERE barber_id = new.barber_id AND status::text = 'in_service' AND id <> new.id) THEN
          RAISE EXCEPTION 'Chair unavailable';
        END IF;
      END IF;
      new.service_started_at := now();
      new.called_at := COALESCE(new.called_at, now());
    END IF;
    IF new.status::text = 'completed' AND old.status::text <> 'completed' THEN
      new.completed_at := now();
    END IF;

    IF new.appointment_id IS NOT NULL AND new.status::text IS DISTINCT FROM old.status::text THEN
      IF new.status::text = 'in_service' THEN
        UPDATE public.appointments
        SET appointment_status = 'in_service',
            selected_stylist_id = COALESCE(new.barber_id, selected_stylist_id),
            updated_at = timezone('utc'::text, now())
        WHERE id = new.appointment_id
          AND appointment_status IN ('confirmed', 'checked_in');
      ELSIF new.status::text = 'completed' THEN
        UPDATE public.appointments
        SET appointment_status = 'completed',
            updated_at = timezone('utc'::text, now())
        WHERE id = new.appointment_id
          AND appointment_status IN ('confirmed', 'checked_in', 'in_service');
      ELSIF new.status::text IN ('cancelled', 'no_show') THEN
        UPDATE public.appointments
        SET appointment_status = new.status::text,
            payment_status = CASE
              WHEN new.status::text = 'cancelled' AND payment_status = 'paid' THEN 'refunded'
              ELSE payment_status
            END,
            updated_at = timezone('utc'::text, now())
        WHERE id = new.appointment_id
          AND appointment_status IN ('pending_payment', 'confirmed', 'checked_in', 'in_service');

        UPDATE public.appointment_services
        SET service_status = 'cancelled'
        WHERE appointment_id = new.appointment_id
          AND service_status NOT IN ('completed', 'cancelled');
      END IF;
    END IF;
  END IF;
  RETURN new;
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

  IF v_appt.appointment_status IN ('completed', 'cancelled', 'no_show', 'rescheduled') THEN
    RETURN jsonb_build_object('success', true, 'appointment_id', v_appt.id, 'appointment_status', v_appt.appointment_status);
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

  IF v_appt.queue_id IS NOT NULL THEN
    UPDATE public.queue_entries
    SET status = 'cancelled',
        updated_at = timezone('utc'::text, now())
    WHERE id = v_appt.queue_id
      AND status::text IN ('waiting', 'called', 'skipped');
  END IF;

  UPDATE public.payment_orders
  SET status = 'refund_pending'
  WHERE appointment_id = v_appt.id
    AND status = 'paid';

  RETURN jsonb_build_object('success', true, 'appointment_id', v_appt.id, 'appointment_status', 'cancelled');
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
  IF v_appt.appointment_status NOT IN ('pending_payment', 'confirmed') THEN
    RAISE EXCEPTION 'Only pending or confirmed appointments can be rescheduled';
  END IF;

  IF p_new_stylist_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.barbers WHERE id = p_new_stylist_id AND shop_id = v_appt.shop_id AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Selected stylist unavailable';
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

CREATE OR REPLACE FUNCTION public.verify_qr_checkin(p_entry_id UUID, p_qr_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_entry public.queue_entries%ROWTYPE;
  v_appt public.appointments%ROWTYPE;
  v_shop_tz TEXT;
  v_current_local_date DATE;
  v_is_staff BOOLEAN;
  v_is_owner BOOLEAN;
  v_is_admin BOOLEAN;
  v_is_service_role BOOLEAN;
  v_token_clean TEXT;
  v_json_payload JSONB;
  v_token_matched BOOLEAN := false;
BEGIN
  v_is_service_role := (COALESCE(auth.role(), '') = 'service_role');
  v_is_admin := public.is_admin();

  SELECT * INTO v_entry FROM public.queue_entries WHERE id = p_entry_id FOR UPDATE;
  IF FOUND THEN
    SELECT COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata') INTO v_shop_tz FROM public.shops WHERE id = v_entry.shop_id;
    v_current_local_date := (timezone(v_shop_tz, now()))::DATE;
    v_is_staff := public.is_shop_staff(v_entry.shop_id);
    v_is_owner := public.is_shop_owner(v_entry.shop_id);
    IF NOT (v_is_service_role OR v_is_admin OR v_is_staff OR v_is_owner) THEN
      RAISE EXCEPTION 'Unauthorized: Only authorized shop staff, shop owners, or platform administrators can verify arrival check-in.';
    END IF;
    IF v_entry.queue_date < v_current_local_date OR v_entry.created_at < (now() - INTERVAL '24 hours') THEN
      RAISE EXCEPTION 'This check-in QR code has expired and cannot be used.';
    END IF;
    IF v_entry.checked_in_at IS NOT NULL THEN
      RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'queue_number', v_entry.queue_number, 'checked_in_at', v_entry.checked_in_at, 'already_checked_in', true);
    END IF;
    IF v_entry.status::text NOT IN ('waiting', 'called') THEN
      RAISE EXCEPTION 'This queue ticket cannot be checked in because it is no longer waiting or called.';
    END IF;
    v_token_clean := TRIM(p_qr_token);
    IF v_token_clean = '' THEN RAISE EXCEPTION 'Check-in token cannot be empty.'; END IF;
    IF v_token_clean LIKE '{%' THEN
      BEGIN
        v_json_payload := v_token_clean::jsonb;
        IF (v_json_payload->>'platform') = 'QuickCut' AND (v_json_payload->>'entryId') = v_entry.id::text
           AND (v_json_payload->>'shopId') = v_entry.shop_id::text AND (v_json_payload->>'token') = v_entry.qr_code_token::text THEN
          v_token_matched := true;
        END IF;
      EXCEPTION WHEN OTHERS THEN v_token_matched := false;
      END;
    END IF;
    IF NOT v_token_matched AND v_entry.qr_code_token::text = v_token_clean THEN v_token_matched := true; END IF;
    IF NOT v_token_matched THEN RAISE EXCEPTION 'Invalid check-in QR code or token. Cryptographic QR proof of arrival required.'; END IF;
    UPDATE public.queue_entries SET checked_in_at = timezone('utc'::text, now()), updated_at = timezone('utc'::text, now()) WHERE id = p_entry_id;
    RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'queue_number', v_entry.queue_number, 'checked_in_at', timezone('utc'::text, now()), 'already_checked_in', false);
  END IF;

  SELECT * INTO v_appt FROM public.appointments WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Queue entry ticket not found.';
  END IF;

  v_is_staff := public.is_shop_staff(v_appt.shop_id);
  v_is_owner := public.is_shop_owner(v_appt.shop_id);
  IF NOT (v_is_service_role OR v_is_admin OR v_is_staff OR v_is_owner) THEN
    RAISE EXCEPTION 'Unauthorized: Only authorized shop staff, shop owners, or platform administrators can verify arrival check-in.';
  END IF;

  v_token_clean := TRIM(p_qr_token);
  IF v_token_clean = '' THEN RAISE EXCEPTION 'Check-in token cannot be empty.'; END IF;
  IF v_token_clean LIKE '{%' THEN
    BEGIN
      v_json_payload := v_token_clean::jsonb;
      IF (v_json_payload->>'platform') = 'QuickCut' AND (v_json_payload->>'entryId') = v_appt.id::text
         AND (v_json_payload->>'shopId') = v_appt.shop_id::text AND (v_json_payload->>'token') = v_appt.qr_code_token::text THEN
        v_token_matched := true;
      END IF;
    EXCEPTION WHEN OTHERS THEN v_token_matched := false;
    END;
  END IF;
  IF NOT v_token_matched AND v_appt.qr_code_token::text = v_token_clean THEN v_token_matched := true; END IF;
  IF NOT v_token_matched THEN
    RAISE EXCEPTION 'Invalid check-in QR code or token. Cryptographic QR proof of arrival required.';
  END IF;

  RETURN public.owner_update_appointment_status(v_appt.id, 'checked_in', v_appt.selected_stylist_id);
END;
$$;

REVOKE ALL ON FUNCTION public.owner_update_appointment_status(UUID, TEXT, UUID),
  public.cancel_salon_appointment(UUID, TEXT),
  public.reschedule_salon_appointment(UUID, TIMESTAMPTZ, UUID),
  public.verify_qr_checkin(UUID, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.owner_update_appointment_status(UUID, TEXT, UUID),
  public.cancel_salon_appointment(UUID, TEXT),
  public.reschedule_salon_appointment(UUID, TIMESTAMPTZ, UUID) TO authenticated;

GRANT EXECUTE ON FUNCTION public.verify_qr_checkin(UUID, TEXT) TO authenticated, service_role;

DO $$
DECLARE tbl text;
BEGIN
  FOR tbl IN VALUES ('appointments'), ('appointment_services'), ('queue_entries'), ('queue_entry_services') LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- 20261215000002: Customer Profile Optional Private Gender Selection
-- ============================================================================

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

-- ============================================================================
-- 20261215000003: Super Admin Customer Gender Demographics & Analytics RPCs
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_profiles_role_gender_created
  ON public.profiles (role, gender, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_queue_entries_status_created_customer
  ON public.queue_entries (status, created_at DESC, customer_id, shop_id);

CREATE OR REPLACE FUNCTION public.get_admin_customer_demographics()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_role user_role;
  v_total BIGINT := 0;
  v_male BIGINT := 0;
  v_female BIGINT := 0;
  v_unspecified BIGINT := 0;
BEGIN
  SELECT role INTO v_caller_role FROM public.profiles WHERE id = auth.uid();
  IF v_caller_role IS DISTINCT FROM 'admin'::user_role THEN
    RAISE EXCEPTION 'Unauthorized: admin role required.';
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'male'),
    COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'female'),
    COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) NOT IN ('male', 'female'))
  INTO v_total, v_male, v_female, v_unspecified
  FROM public.profiles
  WHERE role = 'customer'::user_role;

  RETURN jsonb_build_object(
    'total_customers', v_total,
    'male_count', v_male,
    'female_count', v_female,
    'unspecified_count', v_unspecified
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_admin_customer_analytics(
  p_start_date DATE DEFAULT NULL,
  p_end_date DATE DEFAULT NULL,
  p_tz TEXT DEFAULT 'Asia/Kolkata'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_role user_role;
  v_tz TEXT := COALESCE(NULLIF(TRIM(p_tz), ''), 'Asia/Kolkata');
  v_start_ts TIMESTAMPTZ;
  v_end_ts TIMESTAMPTZ;
  v_demo JSONB;
  v_daily JSONB;
  v_bookings JSONB;
  v_retention JSONB;
  v_prefs JSONB;
  v_revenue JSONB;
BEGIN
  SELECT role INTO v_caller_role FROM public.profiles WHERE id = auth.uid();
  IF v_caller_role IS DISTINCT FROM 'admin'::user_role THEN
    RAISE EXCEPTION 'Unauthorized: admin role required.';
  END IF;

  v_start_ts := CASE WHEN p_start_date IS NOT NULL THEN (p_start_date::timestamp AT TIME ZONE v_tz) ELSE NULL END;
  v_end_ts := CASE WHEN p_end_date IS NOT NULL THEN ((p_end_date + 1)::timestamp AT TIME ZONE v_tz) ELSE NULL END;

  SELECT jsonb_build_object(
    'total_customers', COUNT(*),
    'male_count', COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'male'),
    'female_count', COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'female'),
    'unspecified_count', COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) NOT IN ('male', 'female')),
    'new_registrations', COUNT(*) FILTER (WHERE (v_start_ts IS NULL OR created_at >= v_start_ts) AND (v_end_ts IS NULL OR created_at < v_end_ts)),
    'male_registrations', COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'male' AND (v_start_ts IS NULL OR created_at >= v_start_ts) AND (v_end_ts IS NULL OR created_at < v_end_ts)),
    'female_registrations', COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'female' AND (v_start_ts IS NULL OR created_at >= v_start_ts) AND (v_end_ts IS NULL OR created_at < v_end_ts)),
    'unspecified_registrations', COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) NOT IN ('male', 'female') AND (v_start_ts IS NULL OR created_at >= v_start_ts) AND (v_end_ts IS NULL OR created_at < v_end_ts))
  ) INTO v_demo FROM public.profiles WHERE role = 'customer'::user_role;

  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.day), '[]'::jsonb) INTO v_daily FROM (
    SELECT to_char((created_at AT TIME ZONE v_tz)::date, 'YYYY-MM-DD') AS day,
      COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'male') AS male,
      COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) = 'female') AS female,
      COUNT(*) FILTER (WHERE LOWER(TRIM(COALESCE(gender, ''))) NOT IN ('male', 'female')) AS unspecified,
      COUNT(*) AS total
    FROM public.profiles
    WHERE role = 'customer'::user_role AND (v_start_ts IS NULL OR created_at >= v_start_ts) AND (v_end_ts IS NULL OR created_at < v_end_ts)
    GROUP BY (created_at AT TIME ZONE v_tz)::date ORDER BY (created_at AT TIME ZONE v_tz)::date DESC LIMIT 90
  ) t;

  WITH scoped_entries AS (
    SELECT qe.id, qe.customer_id, qe.shop_id, qe.status, qe.is_walkin, qe.appointment_id,
      qe.called_at, qe.service_started_at, qe.total_duration_minutes,
      COALESCE(qe.final_price_paise, qe.total_price_paise, qe.original_price_paise, qe.collected_paise, 0)::BIGINT AS service_paise,
      COALESCE(qe.fee_paise, ROUND(COALESCE(qe.platform_fee_inr, 0) * 100)::BIGINT, 0) AS fee_paise, qe.created_at,
      CASE WHEN qe.customer_id IS NULL THEN 'guest' WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'male' THEN 'male'
           WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'female' THEN 'female' ELSE 'unspecified' END AS gender_bucket
    FROM public.queue_entries qe LEFT JOIN public.profiles p ON p.id = qe.customer_id
    WHERE (v_start_ts IS NULL OR qe.created_at >= v_start_ts) AND (v_end_ts IS NULL OR qe.created_at < v_end_ts)
  ), customer_booking_counts AS (
    SELECT customer_id, COUNT(*) AS cnt FROM scoped_entries WHERE customer_id IS NOT NULL GROUP BY customer_id
  )
  SELECT jsonb_build_object(
    'total_bookings', COUNT(*),
    'male_bookings', COUNT(*) FILTER (WHERE gender_bucket = 'male'),
    'female_bookings', COUNT(*) FILTER (WHERE gender_bucket = 'female'),
    'unspecified_bookings', COUNT(*) FILTER (WHERE gender_bucket = 'unspecified'),
    'guest_bookings', COUNT(*) FILTER (WHERE gender_bucket = 'guest'),
    'online_bookings', COUNT(*) FILTER (WHERE COALESCE(is_walkin, false) = false AND appointment_id IS NULL),
    'walkin_bookings', COUNT(*) FILTER (WHERE COALESCE(is_walkin, false) = true),
    'appointment_bookings', COUNT(*) FILTER (WHERE appointment_id IS NOT NULL),
    'completed_bookings', COUNT(*) FILTER (WHERE status = 'completed'),
    'cancelled_bookings', COUNT(*) FILTER (WHERE status = 'cancelled'),
    'no_show_bookings', COUNT(*) FILTER (WHERE status = 'no_show'),
    'unique_booking_customers', (SELECT COUNT(*) FROM customer_booking_counts),
    'repeat_customers', (SELECT COUNT(*) FROM customer_booking_counts WHERE cnt > 1),
    'avg_wait_minutes', COALESCE(ROUND(AVG(CASE WHEN COALESCE(service_started_at, called_at) IS NOT NULL THEN GREATEST(0, EXTRACT(EPOCH FROM (COALESCE(service_started_at, called_at) - created_at)) / 60.0) END)::numeric, 1), 0),
    'avg_service_duration_minutes', COALESCE(ROUND(AVG(NULLIF(total_duration_minutes, 0))::numeric, 1), 0),
    'avg_booking_value_paise', COALESCE(ROUND(AVG(service_paise)::numeric), 0)
  ) INTO v_bookings FROM scoped_entries;

  WITH scoped_customers AS (
    SELECT qe.customer_id,
      CASE WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'male' THEN 'male'
           WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'female' THEN 'female' ELSE 'unspecified' END AS gender_bucket,
      COUNT(*) AS period_count,
      (SELECT COUNT(*) FROM public.queue_entries qe2 WHERE qe2.customer_id = qe.customer_id) AS lifetime_count
    FROM public.queue_entries qe JOIN public.profiles p ON p.id = qe.customer_id
    WHERE qe.customer_id IS NOT NULL AND (v_start_ts IS NULL OR qe.created_at >= v_start_ts) AND (v_end_ts IS NULL OR qe.created_at < v_end_ts)
    GROUP BY qe.customer_id, p.gender
  )
  SELECT jsonb_build_object(
    'active_customers', COUNT(*),
    'first_time_customers', COUNT(*) FILTER (WHERE lifetime_count = 1),
    'returning_customers', COUNT(*) FILTER (WHERE lifetime_count > 1),
    'repeat_booking_customers', COUNT(*) FILTER (WHERE period_count > 1),
    'male_active', COUNT(*) FILTER (WHERE gender_bucket = 'male'),
    'male_returning', COUNT(*) FILTER (WHERE gender_bucket = 'male' AND lifetime_count > 1),
    'female_active', COUNT(*) FILTER (WHERE gender_bucket = 'female'),
    'female_returning', COUNT(*) FILTER (WHERE gender_bucket = 'female' AND lifetime_count > 1),
    'unspecified_active', COUNT(*) FILTER (WHERE gender_bucket = 'unspecified'),
    'unspecified_returning', COUNT(*) FILTER (WHERE gender_bucket = 'unspecified' AND lifetime_count > 1)
  ) INTO v_retention FROM scoped_customers;

  WITH completed_prefs AS (
    SELECT
      CASE WHEN qe.customer_id IS NULL THEN 'guest' WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'male' THEN 'male'
           WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'female' THEN 'female' ELSE 'unspecified' END AS gender_bucket,
      COALESCE(s.salon_type::text, 'unclassified') AS salon_category
    FROM public.queue_entries qe LEFT JOIN public.profiles p ON p.id = qe.customer_id LEFT JOIN public.shops s ON s.id = qe.shop_id
    WHERE qe.status = 'completed' AND (v_start_ts IS NULL OR qe.created_at >= v_start_ts) AND (v_end_ts IS NULL OR qe.created_at < v_end_ts)
  )
  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_prefs FROM (
    SELECT g.bucket AS customer_group,
      COUNT(cp.*) FILTER (WHERE cp.salon_category = 'men') AS men_count,
      COUNT(cp.*) FILTER (WHERE cp.salon_category = 'women') AS women_count,
      COUNT(cp.*) FILTER (WHERE cp.salon_category = 'unisex') AS unisex_count,
      COUNT(cp.*) FILTER (WHERE cp.salon_category = 'unclassified') AS unclassified_count,
      COUNT(cp.*) AS total_count
    FROM (VALUES ('male'), ('female'), ('unspecified'), ('guest')) AS g(bucket)
    LEFT JOIN completed_prefs cp ON cp.gender_bucket = g.bucket GROUP BY g.bucket
  ) t;

  WITH completed_fin AS (
    SELECT
      CASE WHEN qe.customer_id IS NULL THEN 'guest' WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'male' THEN 'male'
           WHEN LOWER(TRIM(COALESCE(p.gender, ''))) = 'female' THEN 'female' ELSE 'unspecified' END AS gender_bucket,
      COALESCE(qe.is_walkin, false) AS is_walkin,
      COALESCE(qe.final_price_paise, qe.total_price_paise, qe.original_price_paise, qe.collected_paise, 0)::BIGINT AS service_paise,
      COALESCE(qe.fee_paise, ROUND(COALESCE(qe.platform_fee_inr, 0) * 100)::BIGINT, 0) AS fee_paise
    FROM public.queue_entries qe LEFT JOIN public.profiles p ON p.id = qe.customer_id
    WHERE qe.status = 'completed' AND (v_start_ts IS NULL OR qe.created_at >= v_start_ts) AND (v_end_ts IS NULL OR qe.created_at < v_end_ts)
  ), refunds_sum AS (
    SELECT COALESCE(SUM(amount_paise), 0)::BIGINT AS refund_paise FROM public.payment_orders
    WHERE status = 'refunded' AND (v_start_ts IS NULL OR created_at >= v_start_ts) AND (v_end_ts IS NULL OR created_at < v_end_ts)
  )
  SELECT jsonb_build_object(
    'male_service_paise', COALESCE(SUM(service_paise) FILTER (WHERE gender_bucket = 'male'), 0),
    'female_service_paise', COALESCE(SUM(service_paise) FILTER (WHERE gender_bucket = 'female'), 0),
    'unspecified_service_paise', COALESCE(SUM(service_paise) FILTER (WHERE gender_bucket = 'unspecified'), 0),
    'guest_service_paise', COALESCE(SUM(service_paise) FILTER (WHERE gender_bucket = 'guest'), 0),
    'online_fees_paise', COALESCE(SUM(fee_paise) FILTER (WHERE NOT is_walkin), 0),
    'walkin_fees_paise', COALESCE(SUM(fee_paise) FILTER (WHERE is_walkin), 0),
    'refund_paise', (SELECT refund_paise FROM refunds_sum),
    'net_fees_paise', GREATEST(0, COALESCE(SUM(fee_paise), 0) - (SELECT refund_paise FROM refunds_sum))
  ) INTO v_revenue FROM completed_fin;

  RETURN jsonb_build_object(
    'demographics', v_demo || jsonb_build_object('daily_registrations', v_daily),
    'bookings', v_bookings, 'retention', v_retention, 'salon_preferences', v_prefs, 'revenue', v_revenue
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_customer_demographics() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_admin_customer_analytics(DATE, DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_customer_demographics() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_customer_analytics(DATE, DATE, TEXT) TO authenticated;

-- ============================================================================
-- Migration: 20261216000001_admin_record_settlement.sql
-- ============================================================================
ALTER TABLE public.financial_ledger
  ADD COLUMN IF NOT EXISTS payment_method TEXT CHECK (payment_method IN ('upi', 'bank_transfer', 'cash', 'gateway')),
  ADD COLUMN IF NOT EXISTS reference_number TEXT,
  ADD COLUMN IF NOT EXISTS payment_date DATE,
  ADD COLUMN IF NOT EXISTS notes TEXT CHECK (length(notes) <= 500),
  ADD COLUMN IF NOT EXISTS verified_by UUID REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS financial_ledger_unique_settlement_ref
  ON public.financial_ledger (shop_id, reference_number)
  WHERE kind = 'settlement' AND reference_number IS NOT NULL;

CREATE OR REPLACE FUNCTION public.admin_record_settlement(
  p_shop_id UUID,
  p_amount_paise INTEGER,
  p_method TEXT,
  p_reference TEXT,
  p_payment_date DATE DEFAULT CURRENT_DATE,
  p_notes TEXT DEFAULT NULL,
  p_allow_adjustment BOOLEAN DEFAULT FALSE
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_balance INTEGER;
  v_clean_ref TEXT := NULLIF(TRIM(p_reference), '');
  v_entry_id UUID;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Settlement amount must be greater than zero';
  END IF;

  IF p_method NOT IN ('upi', 'bank_transfer', 'cash', 'gateway') THEN
    RAISE EXCEPTION 'Unsupported payment method';
  END IF;

  IF v_clean_ref IS NULL THEN
    RAISE EXCEPTION 'Transaction reference is required';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.financial_ledger
    WHERE shop_id = p_shop_id AND kind = 'settlement' AND reference_number = v_clean_ref
  ) THEN
    RAISE EXCEPTION 'Duplicate settlement reference for this salon';
  END IF;

  v_balance := COALESCE((
    SELECT SUM(amount_paise)
    FROM public.financial_ledger
    WHERE shop_id = p_shop_id AND kind IN ('walkin', 'settlement', 'reversal')
  ), 0);

  IF NOT p_allow_adjustment AND p_amount_paise > v_balance THEN
    RAISE EXCEPTION 'Settlement amount (%) exceeds verified outstanding balance (%)', p_amount_paise, v_balance;
  END IF;

  INSERT INTO public.financial_ledger (
    shop_id,
    kind,
    amount_paise,
    payment_method,
    reference_number,
    payment_date,
    notes,
    verified_by,
    verified_at
  ) VALUES (
    p_shop_id,
    'settlement',
    -p_amount_paise,
    p_method,
    v_clean_ref,
    COALESCE(p_payment_date, CURRENT_DATE),
    NULLIF(TRIM(p_notes), ''),
    v_admin_id,
    NOW()
  )
  RETURNING id INTO v_entry_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_admin_id,
    'ADMIN_SETTLEMENT_RECORDED',
    'financial_ledger',
    v_entry_id::TEXT,
    jsonb_build_object(
      'shop_id', p_shop_id,
      'amount_paise', p_amount_paise,
      'method', p_method,
      'reference', v_clean_ref,
      'payment_date', COALESCE(p_payment_date, CURRENT_DATE)
    )
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'entry_id', v_entry_id,
    'previous_balance_paise', v_balance,
    'new_balance_paise', v_balance - p_amount_paise
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_settlement(UUID, INTEGER, TEXT, TEXT, DATE, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_settlement(UUID, INTEGER, TEXT, TEXT, DATE, TEXT, BOOLEAN) TO authenticated;

-- ============================================================================
-- Migration: 20261216000002_admin_provision_gender_and_staff.sql
-- ============================================================================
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

-- ============================================================================
-- Migration: 20261216000003_admin_rbac_six_roles.sql
-- ============================================================================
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
  ('super_admin', 'shops.view'), ('super_admin', 'shops.approve'), ('super_admin', 'shops.suspend'),
  ('super_admin', 'queues.manage'), ('super_admin', 'accounts.view'), ('super_admin', 'accounts.create'),
  ('super_admin', 'accounts.suspend'), ('super_admin', 'admins.manage'), ('super_admin', 'payments.view'),
  ('super_admin', 'settlements.verify'), ('super_admin', 'refunds.process'), ('super_admin', 'fees.configure'),
  ('super_admin', 'support.manage'), ('super_admin', 'analytics.view'), ('super_admin', 'locations.view'),
  ('super_admin', 'audit.view'), ('super_admin', 'platform.manage'),
  ('operations_admin', 'shops.view'), ('operations_admin', 'shops.approve'),
  ('operations_admin', 'shops.suspend'), ('operations_admin', 'queues.manage'),
  ('finance_admin', 'payments.view'), ('finance_admin', 'settlements.verify'), ('finance_admin', 'refunds.process'),
  ('support_admin', 'support.manage'), ('support_admin', 'accounts.view'),
  ('support_admin', 'payments.view'), ('support_admin', 'audit.view'),
  ('account_admin', 'accounts.view'), ('account_admin', 'accounts.create'),
  ('account_admin', 'accounts.suspend'), ('account_admin', 'audit.view'),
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

-- ============================================================================
-- Migration: 20261216000004_fix_service_categories_tamil_utf8.sql
-- ============================================================================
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
ON CONFLICT (audience, name) DO UPDATE
SET name_tamil = EXCLUDED.name_tamil,
    updated_at = timezone('utc'::text, now())
WHERE public.service_categories.name_tamil IS NULL
   OR public.service_categories.name_tamil LIKE '%à®%'
   OR public.service_categories.name_tamil LIKE '%Ã%';


-- ============================================================================
-- Migration: 20261216000005_trimly_wallet_system.sql
-- ============================================================================
-- Trimly Wallet System, Gift Cards, Promotional Credits & Admin Reconciliation
-- Migration: 20261216000005_trimly_wallet_system.sql
-- Backward-compatible additive migration; preserves all existing tables, data, and ₹0 free mode.

-- 1. Singleton Wallet Settings
CREATE TABLE IF NOT EXISTS public.wallet_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  operating_mode TEXT NOT NULL DEFAULT 'free' CHECK (operating_mode IN ('free', 'sandbox', 'live')),
  recharge_enabled BOOLEAN NOT NULL DEFAULT false,
  gift_cards_enabled BOOLEAN NOT NULL DEFAULT false,
  referral_rewards_enabled BOOLEAN NOT NULL DEFAULT false,
  referrer_reward_paise INTEGER NOT NULL DEFAULT 0 CHECK (referrer_reward_paise >= 0),
  referee_reward_paise INTEGER NOT NULL DEFAULT 0 CHECK (referee_reward_paise >= 0),
  reward_expiry_days INTEGER NOT NULL DEFAULT 30 CHECK (reward_expiry_days >= 1),
  max_reward_paise_per_user INTEGER NOT NULL DEFAULT 50000 CHECK (max_reward_paise_per_user >= 0),
  min_topup_paise INTEGER NOT NULL DEFAULT 5000 CHECK (min_topup_paise >= 100),
  max_topup_paise INTEGER NOT NULL DEFAULT 500000 CHECK (max_topup_paise >= min_topup_paise),
  max_wallet_balance_paise INTEGER NOT NULL DEFAULT 2000000 CHECK (max_wallet_balance_paise >= max_topup_paise),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.wallet_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 2. Customer Wallets (one per customer per environment)
CREATE TABLE IF NOT EXISTS public.customer_wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  environment TEXT NOT NULL DEFAULT 'live' CHECK (environment IN ('sandbox', 'live')),
  cash_paise INTEGER NOT NULL DEFAULT 0 CHECK (cash_paise >= 0),
  credits_paise INTEGER NOT NULL DEFAULT 0 CHECK (credits_paise >= 0),
  gift_card_paise INTEGER NOT NULL DEFAULT 0 CHECK (gift_card_paise >= 0),
  frozen_paise INTEGER NOT NULL DEFAULT 0 CHECK (frozen_paise >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'frozen', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_customer_wallet_env UNIQUE (customer_id, environment)
);

CREATE INDEX IF NOT EXISTS idx_customer_wallets_customer ON public.customer_wallets(customer_id);

-- 3. Immutable Wallet Ledger Entries (Source of Truth)
CREATE TABLE IF NOT EXISTS public.wallet_ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  entry_type TEXT NOT NULL CHECK (entry_type IN (
    'topup_credit',
    'booking_fee_debit',
    'booking_refund_credit',
    'referral_reward_credit',
    'promo_credit',
    'gift_card_redeem',
    'credit_expired',
    'admin_adjustment',
    'reversal'
  )),
  direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'failed', 'reversed')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  cash_component_paise INTEGER NOT NULL DEFAULT 0 CHECK (cash_component_paise >= 0),
  credits_component_paise INTEGER NOT NULL DEFAULT 0 CHECK (credits_component_paise >= 0),
  gift_card_component_paise INTEGER NOT NULL DEFAULT 0 CHECK (gift_card_component_paise >= 0),
  balance_before_paise INTEGER NOT NULL CHECK (balance_before_paise >= 0),
  balance_after_paise INTEGER NOT NULL CHECK (balance_after_paise >= 0),
  payment_method TEXT,
  related_booking_type TEXT CHECK (related_booking_type IN ('queue_entry', 'appointment')),
  related_booking_id UUID,
  shop_id UUID REFERENCES public.shops(id) ON DELETE SET NULL,
  payment_reference TEXT,
  idempotency_key TEXT NOT NULL,
  description TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_wallet_ledger_idempotency UNIQUE (idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_wallet_ledger_customer_created
  ON public.wallet_ledger_entries(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_ledger_booking
  ON public.wallet_ledger_entries(related_booking_id) WHERE related_booking_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_wallet_ledger_payment_ref
  ON public.wallet_ledger_entries(payment_reference) WHERE payment_reference IS NOT NULL;

-- 4. Wallet Top-Ups (Server-authoritative Razorpay Recharge Orders)
CREATE TABLE IF NOT EXISTS public.wallet_topups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  environment TEXT NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'live')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  payment_method TEXT,
  razorpay_order_id TEXT UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'pending', 'captured', 'failed', 'cancelled', 'refunded')),
  idempotency_key TEXT NOT NULL UNIQUE,
  failure_reason TEXT,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_wallet_topups_customer ON public.wallet_topups(customer_id, created_at DESC);

-- 5. Wallet Reservations (Atomic booking fee hold/finalise/release)
CREATE TABLE IF NOT EXISTS public.wallet_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  booking_type TEXT NOT NULL CHECK (booking_type IN ('queue_entry', 'appointment')),
  booking_id UUID NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  cash_component_paise INTEGER NOT NULL DEFAULT 0,
  credits_component_paise INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'finalised', 'released')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_wallet_res_booking UNIQUE (booking_type, booking_id)
);

-- 6. Wallet Refunds
CREATE TABLE IF NOT EXISTS public.wallet_refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  original_ledger_id UUID NOT NULL REFERENCES public.wallet_ledger_entries(id) ON DELETE RESTRICT,
  booking_type TEXT NOT NULL CHECK (booking_type IN ('queue_entry', 'appointment')),
  booking_id UUID NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  cash_restored_paise INTEGER NOT NULL DEFAULT 0 CHECK (cash_restored_paise >= 0),
  credits_restored_paise INTEGER NOT NULL DEFAULT 0 CHECK (credits_restored_paise >= 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'rejected')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_wallet_refund_original UNIQUE (original_ledger_id)
);

-- 7. Promotional Credit Grants (with expiry tracking)
CREATE TABLE IF NOT EXISTS public.wallet_credit_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  source_type TEXT NOT NULL CHECK (source_type IN ('referral_referrer', 'referral_referee', 'promo', 'goodwill')),
  source_ref_id TEXT,
  initial_paise INTEGER NOT NULL CHECK (initial_paise > 0),
  remaining_paise INTEGER NOT NULL CHECK (remaining_paise >= 0),
  expires_at TIMESTAMPTZ NOT NULL,
  expired_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_credit_grant_source UNIQUE (customer_id, source_type, source_ref_id)
);

CREATE INDEX IF NOT EXISTS idx_wallet_credit_grants_active
  ON public.wallet_credit_grants(customer_id, expires_at) WHERE remaining_paise > 0 AND expired_at IS NULL;

-- 8. Gift Cards (Paid liability kept separate from promotional credits)
CREATE TABLE IF NOT EXISTS public.wallet_gift_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash TEXT NOT NULL UNIQUE,
  last4 TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  purchaser_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  recipient_name TEXT,
  recipient_contact TEXT,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending_payment', 'active', 'redeemed', 'expired', 'cancelled')),
  redeemed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  redeemed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 9. Webhook Events (Idempotent Razorpay webhook deduplication)
CREATE TABLE IF NOT EXISTS public.wallet_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL DEFAULT 'razorpay',
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 10. Wallet Audit Logs
CREATE TABLE IF NOT EXISTS public.wallet_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_customer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Enable RLS on all wallet tables
ALTER TABLE public.wallet_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_topups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_credit_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_gift_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_audit_logs ENABLE ROW LEVEL SECURITY;

-- RLS Policies (read-only for owning customer; mutations only via SECURITY DEFINER RPCs / Edge Functions)
DROP POLICY IF EXISTS wallet_settings_read ON public.wallet_settings;
CREATE POLICY wallet_settings_read ON public.wallet_settings
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS customer_wallets_select_own ON public.customer_wallets;
CREATE POLICY customer_wallets_select_own ON public.customer_wallets
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = customer_id);

DROP POLICY IF EXISTS wallet_ledger_select_own ON public.wallet_ledger_entries;
CREATE POLICY wallet_ledger_select_own ON public.wallet_ledger_entries
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = customer_id);

DROP POLICY IF EXISTS wallet_topups_select_own ON public.wallet_topups;
CREATE POLICY wallet_topups_select_own ON public.wallet_topups
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = customer_id);

DROP POLICY IF EXISTS wallet_reservations_select_own ON public.wallet_reservations;
CREATE POLICY wallet_reservations_select_own ON public.wallet_reservations
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = customer_id);

DROP POLICY IF EXISTS wallet_refunds_select_own ON public.wallet_refunds;
CREATE POLICY wallet_refunds_select_own ON public.wallet_refunds
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = customer_id);

DROP POLICY IF EXISTS wallet_credit_grants_select_own ON public.wallet_credit_grants;
CREATE POLICY wallet_credit_grants_select_own ON public.wallet_credit_grants
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = customer_id);

DROP POLICY IF EXISTS wallet_gift_cards_select_own ON public.wallet_gift_cards;
CREATE POLICY wallet_gift_cards_select_own ON public.wallet_gift_cards
  FOR SELECT TO authenticated USING (
    (SELECT auth.uid()) = purchaser_id OR (SELECT auth.uid()) = redeemed_by
  );

-- Explicit GRANTS (read-only for authenticated; no direct INSERT/UPDATE/DELETE)
GRANT SELECT ON public.wallet_settings TO authenticated;
GRANT SELECT ON public.customer_wallets TO authenticated;
GRANT SELECT ON public.wallet_ledger_entries TO authenticated;
GRANT SELECT ON public.wallet_topups TO authenticated;
GRANT SELECT ON public.wallet_reservations TO authenticated;
GRANT SELECT ON public.wallet_refunds TO authenticated;
GRANT SELECT ON public.wallet_credit_grants TO authenticated;
GRANT SELECT ON public.wallet_gift_cards TO authenticated;

-- Helper: Ensure Wallet Exists (zero balance by default)
CREATE OR REPLACE FUNCTION public.ensure_customer_wallet()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_settings public.wallet_settings%ROWTYPE;
  v_env TEXT;
  v_wallet public.customer_wallets%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_settings FROM public.wallet_settings WHERE id = 1;
  v_env := CASE WHEN v_settings.operating_mode = 'live' THEN 'live' ELSE 'sandbox' END;

  INSERT INTO public.customer_wallets (customer_id, environment)
  VALUES (v_uid, v_env)
  ON CONFLICT (customer_id, environment) DO NOTHING;

  SELECT * INTO v_wallet
  FROM public.customer_wallets
  WHERE customer_id = v_uid AND environment = v_env;

  RETURN jsonb_build_object(
    'wallet', to_jsonb(v_wallet),
    'settings', to_jsonb(v_settings)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_customer_wallet() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ensure_customer_wallet() TO authenticated;

-- Atomic Booking Fee Payment Using Wallet (Credits-first, Cash-second)
CREATE OR REPLACE FUNCTION public.pay_booking_fee_with_wallet(
  p_booking_type TEXT,
  p_booking_id UUID,
  p_fee_paise INTEGER,
  p_shop_id UUID DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_settings public.wallet_settings%ROWTYPE;
  v_env TEXT;
  v_wallet public.customer_wallets%ROWTYPE;
  v_idem TEXT;
  v_existing public.wallet_ledger_entries%ROWTYPE;
  v_before INTEGER;
  v_credits_used INTEGER := 0;
  v_cash_used INTEGER := 0;
  v_after INTEGER;
  v_grant RECORD;
  v_rem INTEGER;
  v_take INTEGER;
  v_ledger_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_booking_type NOT IN ('queue_entry', 'appointment') THEN
    RAISE EXCEPTION 'Invalid booking type';
  END IF;
  IF p_fee_paise IS NULL OR p_fee_paise < 0 THEN
    RAISE EXCEPTION 'Invalid fee amount';
  END IF;

  v_idem := COALESCE(NULLIF(trim(p_idempotency_key), ''), 'booking-fee:' || p_booking_type || ':' || p_booking_id::TEXT);

  SELECT * INTO v_existing FROM public.wallet_ledger_entries WHERE idempotency_key = v_idem;
  IF FOUND THEN
    RETURN jsonb_build_object('success', true, 'idempotent', true, 'ledger', to_jsonb(v_existing));
  END IF;

  SELECT * INTO v_settings FROM public.wallet_settings WHERE id = 1;
  v_env := CASE WHEN v_settings.operating_mode = 'live' THEN 'live' ELSE 'sandbox' END;

  INSERT INTO public.customer_wallets (customer_id, environment)
  VALUES (v_uid, v_env)
  ON CONFLICT (customer_id, environment) DO NOTHING;

  SELECT * INTO v_wallet
  FROM public.customer_wallets
  WHERE customer_id = v_uid AND environment = v_env
  FOR UPDATE;

  IF v_wallet.status <> 'active' THEN
    RAISE EXCEPTION 'Wallet is not active';
  END IF;

  -- Free mode / zero fee: no deduction
  IF p_fee_paise = 0 OR v_settings.operating_mode = 'free' THEN
    RETURN jsonb_build_object(
      'success', true,
      'free_mode', true,
      'deducted_paise', 0,
      'cash_component_paise', 0,
      'credits_component_paise', 0
    );
  END IF;

  v_before := v_wallet.cash_paise + v_wallet.credits_paise;
  IF v_before < p_fee_paise THEN
    RAISE EXCEPTION 'Insufficient wallet balance.';
  END IF;

  -- Priority 1: Promotional Trimly Credits (oldest expiring grant first)
  v_credits_used := LEAST(v_wallet.credits_paise, p_fee_paise);
  v_cash_used := p_fee_paise - v_credits_used;
  v_rem := v_credits_used;

  IF v_rem > 0 THEN
    FOR v_grant IN
      SELECT id, remaining_paise
      FROM public.wallet_credit_grants
      WHERE wallet_id = v_wallet.id
        AND remaining_paise > 0
        AND expired_at IS NULL
        AND expires_at > timezone('utc'::text, now())
      ORDER BY expires_at ASC, created_at ASC
      FOR UPDATE
    LOOP
      EXIT WHEN v_rem <= 0;
      v_take := LEAST(v_grant.remaining_paise, v_rem);
      UPDATE public.wallet_credit_grants
      SET remaining_paise = remaining_paise - v_take
      WHERE id = v_grant.id;
      v_rem := v_rem - v_take;
    END LOOP;
  END IF;

  v_after := v_before - p_fee_paise;

  UPDATE public.customer_wallets
  SET credits_paise = credits_paise - v_credits_used,
      cash_paise = cash_paise - v_cash_used,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, credits_component_paise,
    balance_before_paise, balance_after_paise, payment_method,
    related_booking_type, related_booking_id, shop_id,
    idempotency_key, description
  ) VALUES (
    v_wallet.id, v_uid, 'booking_fee_debit', 'debit', 'completed',
    p_fee_paise, v_cash_used, v_credits_used,
    v_before, v_after, 'trimly_wallet',
    p_booking_type, p_booking_id, p_shop_id,
    v_idem, 'Booking Convenience Fee'
  ) RETURNING id INTO v_ledger_id;

  RETURN jsonb_build_object(
    'success', true,
    'ledger_id', v_ledger_id,
    'deducted_paise', p_fee_paise,
    'cash_component_paise', v_cash_used,
    'credits_component_paise', v_credits_used,
    'balance_after_paise', v_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.pay_booking_fee_with_wallet(TEXT, UUID, INTEGER, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pay_booking_fee_with_wallet(TEXT, UUID, INTEGER, UUID, TEXT) TO authenticated;

-- Atomic Booking Fee Refund (Restores exact cash & credits allocation, prevents duplicates)
CREATE OR REPLACE FUNCTION public.refund_wallet_booking_fee(
  p_booking_type TEXT,
  p_booking_id UUID,
  p_reason TEXT DEFAULT 'Booking cancelled',
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_orig public.wallet_ledger_entries%ROWTYPE;
  v_wallet public.customer_wallets%ROWTYPE;
  v_idem TEXT;
  v_before INTEGER;
  v_after INTEGER;
  v_refund_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_orig
  FROM public.wallet_ledger_entries
  WHERE related_booking_type = p_booking_type
    AND related_booking_id = p_booking_id
    AND entry_type = 'booking_fee_debit'
    AND status = 'completed'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'reason', 'No wallet fee debit found for booking');
  END IF;

  IF v_orig.customer_id <> v_uid AND NOT EXISTS (
    SELECT 1 FROM public.admin_users au WHERE au.user_id = v_uid AND au.is_active = true
  ) THEN
    RAISE EXCEPTION 'Unauthorized refund request';
  END IF;

  IF EXISTS (SELECT 1 FROM public.wallet_refunds WHERE original_ledger_id = v_orig.id) THEN
    RETURN jsonb_build_object('success', true, 'idempotent', true, 'message', 'Already refunded');
  END IF;

  v_idem := COALESCE(NULLIF(trim(p_idempotency_key), ''), 'refund:' || v_orig.id::TEXT);

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE id = v_orig.wallet_id FOR UPDATE;
  v_before := v_wallet.cash_paise + v_wallet.credits_paise;
  v_after := v_before + v_orig.amount_paise;

  UPDATE public.customer_wallets
  SET cash_paise = cash_paise + v_orig.cash_component_paise,
      credits_paise = credits_paise + v_orig.credits_component_paise,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_refunds (
    wallet_id, customer_id, original_ledger_id, booking_type, booking_id,
    amount_paise, cash_restored_paise, credits_restored_paise, reason, idempotency_key
  ) VALUES (
    v_wallet.id, v_orig.customer_id, v_orig.id, p_booking_type, p_booking_id,
    v_orig.amount_paise, v_orig.cash_component_paise, v_orig.credits_component_paise,
    COALESCE(NULLIF(trim(p_reason), ''), 'Booking cancelled'), v_idem
  ) RETURNING id INTO v_refund_id;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, credits_component_paise,
    balance_before_paise, balance_after_paise, payment_method,
    related_booking_type, related_booking_id, shop_id,
    idempotency_key, description
  ) VALUES (
    v_wallet.id, v_orig.customer_id, 'booking_refund_credit', 'credit', 'completed',
    v_orig.amount_paise, v_orig.cash_component_paise, v_orig.credits_component_paise,
    v_before, v_after, 'trimly_wallet',
    p_booking_type, p_booking_id, v_orig.shop_id,
    v_idem, 'Booking Refund'
  );

  RETURN jsonb_build_object(
    'success', true,
    'refund_id', v_refund_id,
    'amount_paise', v_orig.amount_paise,
    'cash_restored_paise', v_orig.cash_component_paise,
    'credits_restored_paise', v_orig.credits_component_paise,
    'balance_after_paise', v_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refund_wallet_booking_fee(TEXT, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.refund_wallet_booking_fee(TEXT, UUID, TEXT, TEXT) TO authenticated;

-- Atomic Gift Card Redemption (Single-use, separate gift card accounting)
CREATE OR REPLACE FUNCTION public.redeem_wallet_gift_card(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_hash TEXT;
  v_card public.wallet_gift_cards%ROWTYPE;
  v_settings public.wallet_settings%ROWTYPE;
  v_env TEXT;
  v_wallet public.customer_wallets%ROWTYPE;
  v_before INTEGER;
  v_after INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_code IS NULL OR length(trim(p_code)) < 6 THEN
    RAISE EXCEPTION 'Invalid gift card code';
  END IF;

  v_hash := encode(digest(upper(trim(p_code)), 'sha256'), 'hex');

  SELECT * INTO v_card
  FROM public.wallet_gift_cards
  WHERE code_hash = v_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Gift card not found';
  END IF;
  IF v_card.status = 'redeemed' THEN
    RAISE EXCEPTION 'Gift card has already been redeemed';
  END IF;
  IF v_card.status <> 'active' THEN
    RAISE EXCEPTION 'Gift card is not active';
  END IF;
  IF v_card.expires_at IS NOT NULL AND v_card.expires_at <= timezone('utc'::text, now()) THEN
    RAISE EXCEPTION 'Gift card has expired';
  END IF;

  SELECT * INTO v_settings FROM public.wallet_settings WHERE id = 1;
  v_env := CASE WHEN v_settings.operating_mode = 'live' THEN 'live' ELSE 'sandbox' END;

  INSERT INTO public.customer_wallets (customer_id, environment)
  VALUES (v_uid, v_env)
  ON CONFLICT (customer_id, environment) DO NOTHING;

  SELECT * INTO v_wallet
  FROM public.customer_wallets
  WHERE customer_id = v_uid AND environment = v_env
  FOR UPDATE;

  v_before := v_wallet.cash_paise + v_wallet.credits_paise;
  v_after := v_before + v_card.amount_paise;

  UPDATE public.wallet_gift_cards
  SET status = 'redeemed',
      redeemed_by = v_uid,
      redeemed_at = timezone('utc'::text, now())
  WHERE id = v_card.id;

  UPDATE public.customer_wallets
  SET cash_paise = cash_paise + v_card.amount_paise,
      gift_card_paise = gift_card_paise + v_card.amount_paise,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, gift_card_component_paise,
    balance_before_paise, balance_after_paise, payment_method,
    payment_reference, idempotency_key, description
  ) VALUES (
    v_wallet.id, v_uid, 'gift_card_redeem', 'credit', 'completed',
    v_card.amount_paise, v_card.amount_paise, v_card.amount_paise,
    v_before, v_after, 'gift_card',
    'GC-' || v_card.last4, 'giftcard:' || v_card.id::TEXT, 'Gift Card Redeemed'
  );

  RETURN jsonb_build_object(
    'success', true,
    'amount_paise', v_card.amount_paise,
    'balance_after_paise', v_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_wallet_gift_card(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_wallet_gift_card(TEXT) TO authenticated;

-- Admin Wallet Summary & Search (RBAC-gated)
CREATE OR REPLACE FUNCTION public.get_admin_wallet_summary()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role INTO v_role
  FROM public.admin_users
  WHERE user_id = v_uid AND is_active = true;

  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'finance_admin', 'support_admin', 'analytics_admin') THEN
    RAISE EXCEPTION 'Unauthorized admin wallet access';
  END IF;

  RETURN jsonb_build_object(
    'total_wallets', (SELECT COUNT(*) FROM public.customer_wallets),
    'total_cash_outstanding_paise', (SELECT COALESCE(SUM(cash_paise), 0) FROM public.customer_wallets),
    'total_credits_outstanding_paise', (SELECT COALESCE(SUM(credits_paise), 0) FROM public.customer_wallets),
    'total_gift_card_liability_paise', (SELECT COALESCE(SUM(gift_card_paise), 0) FROM public.customer_wallets),
    'verified_recharges_paise', (SELECT COALESCE(SUM(amount_paise), 0) FROM public.wallet_ledger_entries WHERE entry_type = 'topup_credit' AND status = 'completed'),
    'wallet_fee_deductions_paise', (SELECT COALESCE(SUM(amount_paise), 0) FROM public.wallet_ledger_entries WHERE entry_type = 'booking_fee_debit' AND status = 'completed'),
    'wallet_refunds_paise', (SELECT COALESCE(SUM(amount_paise), 0) FROM public.wallet_refunds WHERE status = 'completed'),
    'pending_topups_count', (SELECT COUNT(*) FROM public.wallet_topups WHERE status IN ('created', 'pending')),
    'failed_topups_count', (SELECT COUNT(*) FROM public.wallet_topups WHERE status = 'failed'),
    'settings', (SELECT to_jsonb(ws) FROM public.wallet_settings ws WHERE ws.id = 1)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_wallet_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_wallet_summary() TO authenticated;

CREATE OR REPLACE FUNCTION public.search_admin_wallet_transactions(
  p_query TEXT DEFAULT '',
  p_limit INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
  v_q TEXT := '%' || lower(trim(COALESCE(p_query, ''))) || '%';
  v_rows JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role INTO v_role
  FROM public.admin_users
  WHERE user_id = v_uid AND is_active = true;

  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'finance_admin', 'support_admin') THEN
    RAISE EXCEPTION 'Unauthorized admin transaction search';
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT
      e.id,
      e.customer_id,
      p.customer_code,
      p.full_name,
      e.entry_type,
      e.direction,
      e.status,
      e.amount_paise,
      e.cash_component_paise,
      e.credits_component_paise,
      e.payment_method,
      e.related_booking_id,
      e.payment_reference,
      e.description,
      e.created_at
    FROM public.wallet_ledger_entries e
    LEFT JOIN public.profiles p ON p.id = e.customer_id
    WHERE v_q = '%%'
       OR lower(e.id::TEXT) LIKE v_q
       OR lower(COALESCE(p.customer_code, '')) LIKE v_q
       OR lower(COALESCE(e.related_booking_id::TEXT, '')) LIKE v_q
       OR lower(COALESCE(e.payment_reference, '')) LIKE v_q
       OR lower(COALESCE(p.full_name, '')) LIKE v_q
    ORDER BY e.created_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100)
  ) t;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.search_admin_wallet_transactions(TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_admin_wallet_transactions(TEXT, INTEGER) TO authenticated;

-- ============================================================================
-- Migration: 20261216000006_admin_wallet_management.sql
-- ============================================================================
-- Trimly Admin Wallet Management, Restrictions, Campaigns, Adjustments & Reconciliation
-- Migration: 20261216000006_admin_wallet_management.sql
-- Extends 20261216000005_trimly_wallet_system.sql without duplicating existing tables.

-- 1. Extend wallet_settings with full Admin controls
ALTER TABLE public.wallet_settings
  ADD COLUMN IF NOT EXISTS wallet_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS wallet_payments_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS promo_credits_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS auto_refunds_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS maintenance_mode BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS daily_recharge_limit_paise INTEGER NOT NULL DEFAULT 200000,
  ADD COLUMN IF NOT EXISTS max_credits_per_customer_paise INTEGER NOT NULL DEFAULT 100000,
  ADD COLUMN IF NOT EXISTS max_credits_per_booking_paise INTEGER NOT NULL DEFAULT 5000,
  ADD COLUMN IF NOT EXISTS referral_max_per_customer INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS referral_monthly_limit_paise INTEGER NOT NULL DEFAULT 50000,
  ADD COLUMN IF NOT EXISTS referral_campaign_start TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS referral_campaign_end TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS gift_card_denominations INTEGER[] NOT NULL DEFAULT ARRAY[5000, 10000, 20000, 50000];

-- 2. Extend customer_wallets with granular restriction state
ALTER TABLE public.customer_wallets
  ADD COLUMN IF NOT EXISTS restriction_type TEXT NOT NULL DEFAULT 'none'
    CHECK (restriction_type IN ('none', 'block_spend', 'block_recharge', 'block_both')),
  ADD COLUMN IF NOT EXISTS restricted_reason TEXT,
  ADD COLUMN IF NOT EXISTS restricted_notes TEXT,
  ADD COLUMN IF NOT EXISTS restricted_review_at TIMESTAMPTZ;

-- 3. Wallet Restrictions History
CREATE TABLE IF NOT EXISTS public.wallet_restrictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('freeze', 'unfreeze')),
  restriction_type TEXT NOT NULL CHECK (restriction_type IN ('none', 'block_spend', 'block_recharge', 'block_both')),
  reason TEXT NOT NULL,
  admin_notes TEXT,
  review_at TIMESTAMPTZ,
  actor_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  actor_role TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 4. Promotional Campaigns
CREATE TABLE IF NOT EXISTS public.wallet_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  reason TEXT NOT NULL,
  amount_per_customer_paise INTEGER NOT NULL CHECK (amount_per_customer_paise > 0),
  max_budget_paise INTEGER NOT NULL CHECK (max_budget_paise >= amount_per_customer_paise),
  issued_total_paise INTEGER NOT NULL DEFAULT 0 CHECK (issued_total_paise >= 0),
  expiry_days INTEGER NOT NULL DEFAULT 30 CHECK (expiry_days >= 1),
  eligibility_notes TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending_approval', 'active', 'paused', 'completed')),
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 5. Controlled Financial Adjustments (Dual-Control: requester != approver)
CREATE TABLE IF NOT EXISTS public.wallet_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  reason TEXT NOT NULL,
  supporting_reference TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  requested_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  requested_role TEXT NOT NULL,
  approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_role TEXT,
  decision_notes TEXT,
  decided_at TIMESTAMPTZ,
  ledger_entry_id UUID REFERENCES public.wallet_ledger_entries(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT chk_no_self_approval CHECK (approved_by IS NULL OR approved_by <> requested_by)
);

-- 6. Wallet Disputes
CREATE TABLE IF NOT EXISTS public.wallet_disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES public.customer_wallets(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  ledger_entry_id UUID REFERENCES public.wallet_ledger_entries(id) ON DELETE SET NULL,
  support_ticket_id UUID REFERENCES public.support_tickets(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'under_review', 'resolved', 'rejected')),
  raised_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  resolution_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 7. Wallet Reconciliation Records
CREATE TABLE IF NOT EXISTS public.wallet_reconciliation_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_type TEXT NOT NULL CHECK (issue_type IN (
    'verified_payment_uncredited',
    'duplicate_reference',
    'pending_payment_review',
    'failed_credit',
    'refund_mismatch',
    'ledger_balance_mismatch',
    'unreleased_reservation'
  )),
  wallet_id UUID REFERENCES public.customer_wallets(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reference_id TEXT,
  expected_paise INTEGER NOT NULL DEFAULT 0,
  actual_paise INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'ignored')),
  first_detected_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  last_checked_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  notes TEXT
);

-- Enable RLS (admin-only via SECURITY DEFINER RPCs; no direct client mutations)
ALTER TABLE public.wallet_restrictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_reconciliation_records ENABLE ROW LEVEL SECURITY;

-- Enforce wallet restriction inside pay_booking_fee_with_wallet
CREATE OR REPLACE FUNCTION public.pay_booking_fee_with_wallet(
  p_booking_type TEXT,
  p_booking_id UUID,
  p_fee_paise INTEGER,
  p_shop_id UUID DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_settings public.wallet_settings%ROWTYPE;
  v_env TEXT;
  v_wallet public.customer_wallets%ROWTYPE;
  v_idem TEXT;
  v_existing public.wallet_ledger_entries%ROWTYPE;
  v_before INTEGER;
  v_credits_used INTEGER := 0;
  v_cash_used INTEGER := 0;
  v_after INTEGER;
  v_grant RECORD;
  v_rem INTEGER;
  v_take INTEGER;
  v_ledger_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_booking_type NOT IN ('queue_entry', 'appointment') THEN
    RAISE EXCEPTION 'Invalid booking type';
  END IF;
  IF p_fee_paise IS NULL OR p_fee_paise < 0 THEN
    RAISE EXCEPTION 'Invalid fee amount';
  END IF;

  v_idem := COALESCE(NULLIF(trim(p_idempotency_key), ''), 'booking-fee:' || p_booking_type || ':' || p_booking_id::TEXT);

  SELECT * INTO v_existing FROM public.wallet_ledger_entries WHERE idempotency_key = v_idem;
  IF FOUND THEN
    RETURN jsonb_build_object('success', true, 'idempotent', true, 'ledger', to_jsonb(v_existing));
  END IF;

  SELECT * INTO v_settings FROM public.wallet_settings WHERE id = 1;
  v_env := CASE WHEN v_settings.operating_mode = 'live' THEN 'live' ELSE 'sandbox' END;

  INSERT INTO public.customer_wallets (customer_id, environment)
  VALUES (v_uid, v_env)
  ON CONFLICT (customer_id, environment) DO NOTHING;

  SELECT * INTO v_wallet
  FROM public.customer_wallets
  WHERE customer_id = v_uid AND environment = v_env
  FOR UPDATE;

  IF v_wallet.status <> 'active' OR v_wallet.restriction_type IN ('block_spend', 'block_both') THEN
    RAISE EXCEPTION 'Your wallet is temporarily restricted. Please contact Trimly Support.';
  END IF;

  IF p_fee_paise = 0 OR v_settings.operating_mode = 'free' THEN
    RETURN jsonb_build_object(
      'success', true,
      'free_mode', true,
      'deducted_paise', 0,
      'cash_component_paise', 0,
      'credits_component_paise', 0
    );
  END IF;

  v_before := v_wallet.cash_paise + v_wallet.credits_paise;
  IF v_before < p_fee_paise THEN
    RAISE EXCEPTION 'Insufficient wallet balance.';
  END IF;

  v_credits_used := LEAST(v_wallet.credits_paise, p_fee_paise);
  v_cash_used := p_fee_paise - v_credits_used;
  v_rem := v_credits_used;

  IF v_rem > 0 THEN
    FOR v_grant IN
      SELECT id, remaining_paise
      FROM public.wallet_credit_grants
      WHERE wallet_id = v_wallet.id
        AND remaining_paise > 0
        AND expired_at IS NULL
        AND expires_at > timezone('utc'::text, now())
      ORDER BY expires_at ASC, created_at ASC
      FOR UPDATE
    LOOP
      EXIT WHEN v_rem <= 0;
      v_take := LEAST(v_grant.remaining_paise, v_rem);
      UPDATE public.wallet_credit_grants
      SET remaining_paise = remaining_paise - v_take
      WHERE id = v_grant.id;
      v_rem := v_rem - v_take;
    END LOOP;
  END IF;

  v_after := v_before - p_fee_paise;

  UPDATE public.customer_wallets
  SET credits_paise = credits_paise - v_credits_used,
      cash_paise = cash_paise - v_cash_used,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, credits_component_paise,
    balance_before_paise, balance_after_paise, payment_method,
    related_booking_type, related_booking_id, shop_id,
    idempotency_key, description
  ) VALUES (
    v_wallet.id, v_uid, 'booking_fee_debit', 'debit', 'completed',
    p_fee_paise, v_cash_used, v_credits_used,
    v_before, v_after, 'trimly_wallet',
    p_booking_type, p_booking_id, p_shop_id,
    v_idem, 'Booking Convenience Fee'
  ) RETURNING id INTO v_ledger_id;

  RETURN jsonb_build_object(
    'success', true,
    'ledger_id', v_ledger_id,
    'deducted_paise', p_fee_paise,
    'cash_component_paise', v_cash_used,
    'credits_component_paise', v_credits_used,
    'balance_after_paise', v_after
  );
END;
$$;

-- Admin: Freeze / Unfreeze Wallet
CREATE OR REPLACE FUNCTION public.admin_freeze_unfreeze_wallet(
  p_customer_id UUID,
  p_action TEXT,
  p_restriction_type TEXT,
  p_reason TEXT,
  p_notes TEXT DEFAULT NULL,
  p_review_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
  v_wallet public.customer_wallets%ROWTYPE;
  v_next_status TEXT;
  v_next_rest TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT role INTO v_role FROM public.admin_users WHERE user_id = v_uid AND is_active = true;
  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'finance_admin') THEN
    RAISE EXCEPTION 'Insufficient permissions to modify wallet restrictions';
  END IF;
  IF p_action NOT IN ('freeze', 'unfreeze') THEN
    RAISE EXCEPTION 'Invalid restriction action';
  END IF;
  IF trim(COALESCE(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'Restriction reason is required';
  END IF;

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE customer_id = p_customer_id LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer wallet not found'; END IF;

  v_next_status := CASE WHEN p_action = 'freeze' THEN 'frozen' ELSE 'active' END;
  v_next_rest := CASE WHEN p_action = 'freeze' THEN COALESCE(NULLIF(p_restriction_type, 'none'), 'block_both') ELSE 'none' END;

  UPDATE public.customer_wallets
  SET status = v_next_status,
      restriction_type = v_next_rest,
      restricted_reason = CASE WHEN p_action = 'freeze' THEN p_reason ELSE NULL END,
      restricted_notes = p_notes,
      restricted_review_at = CASE WHEN p_action = 'freeze' THEN p_review_at ELSE NULL END,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_restrictions (
    wallet_id, customer_id, action, restriction_type, reason, admin_notes, review_at, actor_id, actor_role
  ) VALUES (
    v_wallet.id, p_customer_id, p_action, v_next_rest, p_reason, p_notes, p_review_at, v_uid, v_role
  );

  INSERT INTO public.wallet_audit_logs (actor_id, action, target_customer_id, details)
  VALUES (
    v_uid,
    CASE WHEN p_action = 'freeze' THEN 'wallet_frozen' ELSE 'wallet_unfrozen' END,
    p_customer_id,
    jsonb_build_object('role', v_role, 'restriction_type', v_next_rest, 'reason', p_reason, 'notes', p_notes)
  );

  RETURN jsonb_build_object('success', true, 'status', v_next_status, 'restriction_type', v_next_rest);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_freeze_unfreeze_wallet(UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_freeze_unfreeze_wallet(UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) TO authenticated;

-- Admin: Issue Promotional Credits to Individual Customer (Super Admin only)
CREATE OR REPLACE FUNCTION public.admin_issue_promo_credits(
  p_customer_id UUID,
  p_amount_paise INTEGER,
  p_campaign_name TEXT,
  p_reason TEXT,
  p_expiry_days INTEGER DEFAULT 30,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
  v_settings public.wallet_settings%ROWTYPE;
  v_env TEXT;
  v_wallet public.customer_wallets%ROWTYPE;
  v_before INTEGER;
  v_after INTEGER;
  v_expires TIMESTAMPTZ;
  v_idem TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT role INTO v_role FROM public.admin_users WHERE user_id = v_uid AND is_active = true;
  IF v_role IS NULL OR v_role <> 'super_admin' THEN
    RAISE EXCEPTION 'Only Super Admin can directly issue promotional credits';
  END IF;
  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Credit amount must be positive';
  END IF;

  SELECT * INTO v_settings FROM public.wallet_settings WHERE id = 1;
  v_env := CASE WHEN v_settings.operating_mode = 'live' THEN 'live' ELSE 'sandbox' END;

  INSERT INTO public.customer_wallets (customer_id, environment)
  VALUES (p_customer_id, v_env)
  ON CONFLICT (customer_id, environment) DO NOTHING;

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE customer_id = p_customer_id AND environment = v_env FOR UPDATE;
  v_before := v_wallet.cash_paise + v_wallet.credits_paise;
  v_after := v_before + p_amount_paise;
  v_expires := timezone('utc'::text, now()) + make_interval(days => GREATEST(COALESCE(p_expiry_days, 30), 1));
  v_idem := 'promo:' || p_customer_id::TEXT || ':' || gen_random_uuid()::TEXT;

  INSERT INTO public.wallet_credit_grants (
    wallet_id, customer_id, source_type, source_ref_id, initial_paise, remaining_paise, expires_at
  ) VALUES (
    v_wallet.id, p_customer_id, 'promo', p_campaign_name, p_amount_paise, p_amount_paise, v_expires
  );

  UPDATE public.customer_wallets
  SET credits_paise = credits_paise + p_amount_paise,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, credits_component_paise,
    balance_before_paise, balance_after_paise, payment_method,
    idempotency_key, description, metadata
  ) VALUES (
    v_wallet.id, p_customer_id, 'promo_credit', 'credit', 'completed',
    p_amount_paise, 0, p_amount_paise,
    v_before, v_after, 'promo_campaign',
    v_idem, COALESCE(NULLIF(trim(p_campaign_name), ''), 'Promotional Credit'),
    jsonb_build_object('reason', p_reason, 'notes', p_notes, 'issued_by', v_uid)
  );

  INSERT INTO public.wallet_audit_logs (actor_id, action, target_customer_id, details)
  VALUES (
    v_uid, 'promo_credits_issued', p_customer_id,
    jsonb_build_object('role', v_role, 'amount_paise', p_amount_paise, 'campaign', p_campaign_name, 'reason', p_reason)
  );

  RETURN jsonb_build_object('success', true, 'balance_after_paise', v_after);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_issue_promo_credits(UUID, INTEGER, TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_issue_promo_credits(UUID, INTEGER, TEXT, TEXT, INTEGER, TEXT) TO authenticated;

-- Admin: Request & Approve Financial Adjustment (Dual Control: no self-approval!)
CREATE OR REPLACE FUNCTION public.admin_request_wallet_adjustment(
  p_customer_id UUID,
  p_direction TEXT,
  p_amount_paise INTEGER,
  p_reason TEXT,
  p_reference TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
  v_wallet public.customer_wallets%ROWTYPE;
  v_adj_id UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT role INTO v_role FROM public.admin_users WHERE user_id = v_uid AND is_active = true;
  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'finance_admin') THEN
    RAISE EXCEPTION 'Insufficient permissions to request financial adjustment';
  END IF;
  IF p_direction NOT IN ('credit', 'debit') OR p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Invalid adjustment amount or direction';
  END IF;

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE customer_id = p_customer_id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer wallet not found'; END IF;

  INSERT INTO public.wallet_adjustments (
    wallet_id, customer_id, direction, amount_paise, reason, supporting_reference, requested_by, requested_role
  ) VALUES (
    v_wallet.id, p_customer_id, p_direction, p_amount_paise, p_reason, p_reference, v_uid, v_role
  ) RETURNING id INTO v_adj_id;

  INSERT INTO public.wallet_audit_logs (actor_id, action, target_customer_id, details)
  VALUES (
    v_uid, 'adjustment_requested', p_customer_id,
    jsonb_build_object('adjustment_id', v_adj_id, 'direction', p_direction, 'amount_paise', p_amount_paise, 'reason', p_reason)
  );

  RETURN jsonb_build_object('success', true, 'adjustment_id', v_adj_id, 'status', 'pending');
END;
$$;

REVOKE ALL ON FUNCTION public.admin_request_wallet_adjustment(UUID, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_request_wallet_adjustment(UUID, TEXT, INTEGER, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_decide_wallet_adjustment(
  p_adjustment_id UUID,
  p_decision TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
  v_adj public.wallet_adjustments%ROWTYPE;
  v_wallet public.customer_wallets%ROWTYPE;
  v_before INTEGER;
  v_after INTEGER;
  v_ledger_id UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT role INTO v_role FROM public.admin_users WHERE user_id = v_uid AND is_active = true;
  IF v_role IS NULL OR v_role <> 'super_admin' THEN
    RAISE EXCEPTION 'Only Super Admin can approve or reject financial adjustments';
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid decision';
  END IF;

  SELECT * INTO v_adj FROM public.wallet_adjustments WHERE id = p_adjustment_id FOR UPDATE;
  IF NOT FOUND OR v_adj.status <> 'pending' THEN
    RAISE EXCEPTION 'Adjustment not found or already decided';
  END IF;
  IF v_adj.requested_by = v_uid THEN
    RAISE EXCEPTION 'Self-approval is prohibited for financial adjustments';
  END IF;

  IF p_decision = 'rejected' THEN
    UPDATE public.wallet_adjustments
    SET status = 'rejected', approved_by = v_uid, approved_role = v_role,
        decision_notes = p_notes, decided_at = timezone('utc'::text, now())
    WHERE id = v_adj.id;
    RETURN jsonb_build_object('success', true, 'status', 'rejected');
  END IF;

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE id = v_adj.wallet_id FOR UPDATE;
  v_before := v_wallet.cash_paise + v_wallet.credits_paise;
  IF v_adj.direction = 'debit' AND v_wallet.cash_paise < v_adj.amount_paise THEN
    RAISE EXCEPTION 'Insufficient cash balance for debit adjustment';
  END IF;
  v_after := CASE WHEN v_adj.direction = 'credit' THEN v_before + v_adj.amount_paise ELSE v_before - v_adj.amount_paise END;

  UPDATE public.customer_wallets
  SET cash_paise = CASE WHEN v_adj.direction = 'credit' THEN cash_paise + v_adj.amount_paise ELSE cash_paise - v_adj.amount_paise END,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, credits_component_paise,
    balance_before_paise, balance_after_paise, payment_method,
    payment_reference, idempotency_key, description
  ) VALUES (
    v_wallet.id, v_adj.customer_id, 'admin_adjustment', v_adj.direction, 'completed',
    v_adj.amount_paise, v_adj.amount_paise, 0,
    v_before, v_after, 'admin_adjustment',
    v_adj.supporting_reference, 'adj:' || v_adj.id::TEXT, 'Authorised Adjustment: ' || v_adj.reason
  ) RETURNING id INTO v_ledger_id;

  UPDATE public.wallet_adjustments
  SET status = 'approved', approved_by = v_uid, approved_role = v_role,
      decision_notes = p_notes, decided_at = timezone('utc'::text, now()),
      ledger_entry_id = v_ledger_id
  WHERE id = v_adj.id;

  INSERT INTO public.wallet_audit_logs (actor_id, action, target_customer_id, details)
  VALUES (
    v_uid, 'adjustment_approved', v_adj.customer_id,
    jsonb_build_object('adjustment_id', v_adj.id, 'ledger_id', v_ledger_id, 'amount_paise', v_adj.amount_paise)
  );

  RETURN jsonb_build_object('success', true, 'status', 'approved', 'ledger_id', v_ledger_id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_decide_wallet_adjustment(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_decide_wallet_adjustment(UUID, TEXT, TEXT) TO authenticated;

-- Admin: Update Wallet Settings (Super Admin only)
CREATE OR REPLACE FUNCTION public.admin_update_wallet_settings(p_patch JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT;
  v_updated public.wallet_settings%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT role INTO v_role FROM public.admin_users WHERE user_id = v_uid AND is_active = true;
  IF v_role IS NULL OR v_role <> 'super_admin' THEN
    RAISE EXCEPTION 'Only Super Admin can update wallet settings';
  END IF;

  UPDATE public.wallet_settings
  SET operating_mode = COALESCE(NULLIF(p_patch->>'operating_mode', ''), operating_mode),
      wallet_enabled = COALESCE((p_patch->>'wallet_enabled')::BOOLEAN, wallet_enabled),
      wallet_payments_enabled = COALESCE((p_patch->>'wallet_payments_enabled')::BOOLEAN, wallet_payments_enabled),
      recharge_enabled = COALESCE((p_patch->>'recharge_enabled')::BOOLEAN, recharge_enabled),
      promo_credits_enabled = COALESCE((p_patch->>'promo_credits_enabled')::BOOLEAN, promo_credits_enabled),
      gift_cards_enabled = COALESCE((p_patch->>'gift_cards_enabled')::BOOLEAN, gift_cards_enabled),
      referral_rewards_enabled = COALESCE((p_patch->>'referral_rewards_enabled')::BOOLEAN, referral_rewards_enabled),
      auto_refunds_enabled = COALESCE((p_patch->>'auto_refunds_enabled')::BOOLEAN, auto_refunds_enabled),
      maintenance_mode = COALESCE((p_patch->>'maintenance_mode')::BOOLEAN, maintenance_mode),
      min_topup_paise = COALESCE((p_patch->>'min_topup_paise')::INTEGER, min_topup_paise),
      max_topup_paise = COALESCE((p_patch->>'max_topup_paise')::INTEGER, max_topup_paise),
      max_wallet_balance_paise = COALESCE((p_patch->>'max_wallet_balance_paise')::INTEGER, max_wallet_balance_paise),
      daily_recharge_limit_paise = COALESCE((p_patch->>'daily_recharge_limit_paise')::INTEGER, daily_recharge_limit_paise),
      referrer_reward_paise = COALESCE((p_patch->>'referrer_reward_paise')::INTEGER, referrer_reward_paise),
      referee_reward_paise = COALESCE((p_patch->>'referee_reward_paise')::INTEGER, referee_reward_paise),
      reward_expiry_days = COALESCE((p_patch->>'reward_expiry_days')::INTEGER, reward_expiry_days),
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE id = 1
  RETURNING * INTO v_updated;

  INSERT INTO public.wallet_audit_logs (actor_id, action, details)
  VALUES (v_uid, 'wallet_settings_updated', p_patch);

  RETURN to_jsonb(v_updated);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_wallet_settings(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_wallet_settings(JSONB) TO authenticated;

-- ============================================================================
-- Migration: 20261216000007_customer_favourites_stylists_alerts.sql
-- ============================================================================
-- ============================================================================
-- Migration: 20261216000007_customer_favourites_stylists_alerts.sql
-- Purpose: Extend customer favourites to support saved stylists and optional
--          availability alerts while preserving existing customer_favourites.
-- ============================================================================

-- 1. Saved Stylists (separate from salons, with unique constraint & RLS)
CREATE TABLE IF NOT EXISTS public.customer_favourite_stylists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_customer_favourite_stylist UNIQUE (customer_id, barber_id)
);

CREATE INDEX IF NOT EXISTS idx_customer_favourite_stylists_customer
  ON public.customer_favourite_stylists (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_customer_favourite_stylists_barber
  ON public.customer_favourite_stylists (barber_id);

ALTER TABLE public.customer_favourite_stylists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_favourite_stylists FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.customer_favourite_stylists TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'customer_favourite_stylists'
      AND policyname = 'active_customer_favourite_stylists'
  ) THEN
    CREATE POLICY active_customer_favourite_stylists
      ON public.customer_favourite_stylists
      AS RESTRICTIVE
      FOR ALL
      TO authenticated
      USING ((SELECT public.account_active()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'customer_favourite_stylists'
      AND policyname = 'own_customer_favourite_stylists'
  ) THEN
    CREATE POLICY own_customer_favourite_stylists
      ON public.customer_favourite_stylists
      FOR ALL
      TO authenticated
      USING (customer_id = auth.uid())
      WITH CHECK (customer_id = auth.uid());
  END IF;
END $$;

-- 2. Optional Availability Alerts for Favourite Salons & Stylists
CREATE TABLE IF NOT EXISTS public.customer_favourite_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('salon', 'stylist')),
  target_id UUID NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT false,
  alert_on_open BOOLEAN NOT NULL DEFAULT false,
  alert_on_queue_reopen BOOLEAN NOT NULL DEFAULT false,
  alert_on_short_wait BOOLEAN NOT NULL DEFAULT false,
  alert_on_stylist_available BOOLEAN NOT NULL DEFAULT false,
  alert_on_slot_available BOOLEAN NOT NULL DEFAULT false,
  last_notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_customer_favourite_alert UNIQUE (customer_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS idx_customer_favourite_alerts_customer
  ON public.customer_favourite_alerts (customer_id, target_type);

ALTER TABLE public.customer_favourite_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_favourite_alerts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_favourite_alerts TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'customer_favourite_alerts'
      AND policyname = 'active_customer_favourite_alerts'
  ) THEN
    CREATE POLICY active_customer_favourite_alerts
      ON public.customer_favourite_alerts
      AS RESTRICTIVE
      FOR ALL
      TO authenticated
      USING ((SELECT public.account_active()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'customer_favourite_alerts'
      AND policyname = 'own_customer_favourite_alerts'
  ) THEN
    CREATE POLICY own_customer_favourite_alerts
      ON public.customer_favourite_alerts
      FOR ALL
      TO authenticated
      USING (customer_id = auth.uid())
      WITH CHECK (customer_id = auth.uid());
  END IF;
END $$;

-- ============================================================================
-- Migration: 20261217000001_salon_logo_management.sql
-- ============================================================================
-- ============================================================================
-- Migration: 20261217000001_salon_logo_management.sql
-- Purpose: Complete Salon Logo Management System (one approved logo + at most
--          one pending replacement per salon, <= 10,000 bytes, <= 256x256,
--          private 'salon-logos' bucket, admin moderation, audit & notifications).
-- ============================================================================

-- 1. Additive columns on public.shops (preserving all existing salon records)
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS logo_path TEXT,
  ADD COLUMN IF NOT EXISTS pending_logo_path TEXT,
  ADD COLUMN IF NOT EXISTS logo_status TEXT NOT NULL DEFAULT 'none'
    CHECK (logo_status IN ('none', 'pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS logo_size_bytes INTEGER
    CHECK (logo_size_bytes IS NULL OR (logo_size_bytes > 0 AND logo_size_bytes <= 10000)),
  ADD COLUMN IF NOT EXISTS logo_width INTEGER
    CHECK (logo_width IS NULL OR (logo_width > 0 AND logo_width <= 256)),
  ADD COLUMN IF NOT EXISTS logo_height INTEGER
    CHECK (logo_height IS NULL OR (logo_height > 0 AND logo_height <= 256)),
  ADD COLUMN IF NOT EXISTS pending_logo_size_bytes INTEGER
    CHECK (pending_logo_size_bytes IS NULL OR (pending_logo_size_bytes > 0 AND pending_logo_size_bytes <= 10000)),
  ADD COLUMN IF NOT EXISTS pending_logo_width INTEGER
    CHECK (pending_logo_width IS NULL OR (pending_logo_width > 0 AND pending_logo_width <= 256)),
  ADD COLUMN IF NOT EXISTS pending_logo_height INTEGER
    CHECK (pending_logo_height IS NULL OR (pending_logo_height > 0 AND pending_logo_height <= 256)),
  ADD COLUMN IF NOT EXISTS logo_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS logo_uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS logo_reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS logo_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS logo_rejection_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_shops_logo_status
  ON public.shops (logo_status)
  WHERE logo_status IN ('pending', 'rejected');

-- 2. Private Storage Bucket: salon-logos (max 10,000 bytes, WebP/JPEG/PNG only)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'salon-logos',
      'salon-logos',
      false,
      10000,
      ARRAY['image/webp', 'image/jpeg', 'image/png']
    )
    ON CONFLICT (id) DO UPDATE SET
      public = false,
      file_size_limit = 10000,
      allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png'];

    DROP POLICY IF EXISTS "salon_logos_admin_select" ON storage.objects;
    CREATE POLICY "salon_logos_admin_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (bucket_id = 'salon-logos' AND public.is_admin());

    DROP POLICY IF EXISTS "salon_logos_owner_select" ON storage.objects;
    CREATE POLICY "salon_logos_owner_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'salon-logos'
        AND EXISTS (
          SELECT 1 FROM public.shops s
          WHERE s.id::text = (storage.foldername(name))[1]
            AND s.owner_id = auth.uid()
        )
      );

    DROP POLICY IF EXISTS "salon_logos_owner_insert" ON storage.objects;
    CREATE POLICY "salon_logos_owner_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'salon-logos'
        AND (
          public.is_admin()
          OR EXISTS (
            SELECT 1 FROM public.shops s
            WHERE s.id::text = (storage.foldername(name))[1]
              AND s.owner_id = auth.uid()
          )
        )
      );

    DROP POLICY IF EXISTS "salon_logos_admin_delete" ON storage.objects;
    CREATE POLICY "salon_logos_admin_delete" ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'salon-logos'
        AND (
          public.is_admin()
          OR (
            EXISTS (
              SELECT 1 FROM public.shops s
              WHERE s.id::text = (storage.foldername(name))[1]
                AND s.owner_id = auth.uid()
                AND COALESCE(s.logo_path, '') <> name
            )
          )
        )
      );
  END IF;
END $$;

-- 3. Prevent owners or staff from self-approving logos via direct table updates
CREATE OR REPLACE FUNCTION public.fn_protect_shop_logo_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (
    OLD.logo_status IS DISTINCT FROM NEW.logo_status
    OR OLD.logo_path IS DISTINCT FROM NEW.logo_path
    OR OLD.logo_reviewed_by IS DISTINCT FROM NEW.logo_reviewed_by
    OR OLD.logo_reviewed_at IS DISTINCT FROM NEW.logo_reviewed_at
    OR OLD.logo_rejection_reason IS DISTINCT FROM NEW.logo_rejection_reason
  ) THEN
    IF NOT (
      public.is_admin()
      OR COALESCE(current_setting('trimly.logo_rpc_bypass', true), '') = 'on'
    ) THEN
      RAISE EXCEPTION 'Unauthorized: Salon logo moderation fields can only be updated through verified server operations.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_shop_logo_fields ON public.shops;
CREATE TRIGGER trg_protect_shop_logo_fields
  BEFORE UPDATE ON public.shops
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_protect_shop_logo_fields();

-- 4. Owner RPC: Submit or Replace Pending Salon Logo (keeps existing approved logo_path)
CREATE OR REPLACE FUNCTION public.owner_submit_salon_logo(
  p_shop_id UUID,
  p_pending_path TEXT,
  p_size_bytes INTEGER,
  p_width INTEGER,
  p_height INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_old_pending TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only the salon owner can upload a salon logo.';
  END IF;

  IF p_pending_path IS NULL OR length(trim(p_pending_path)) = 0 THEN
    RAISE EXCEPTION 'Logo storage path is required.';
  END IF;

  IF p_size_bytes IS NULL OR p_size_bytes <= 0 OR p_size_bytes > 10000 THEN
    RAISE EXCEPTION 'Logo file size must be between 1 and 10,000 bytes.';
  END IF;

  IF p_width IS NULL OR p_height IS NULL OR p_width <= 0 OR p_height <= 0 OR p_width > 256 OR p_height > 256 THEN
    RAISE EXCEPTION 'Logo dimensions must be at most 256x256 pixels.';
  END IF;

  v_old_pending := v_shop.pending_logo_path;

  PERFORM set_config('trimly.logo_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET pending_logo_path = trim(p_pending_path),
      pending_logo_size_bytes = p_size_bytes,
      pending_logo_width = p_width,
      pending_logo_height = p_height,
      logo_status = 'pending',
      logo_uploaded_by = v_uid,
      logo_updated_at = now(),
      logo_rejection_reason = NULL,
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.logo_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_LOGO_SUBMITTED',
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'pending_logo_path', trim(p_pending_path),
      'size_bytes', p_size_bytes,
      'width', p_width,
      'height', p_height
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'logo_status', 'pending',
    'old_pending_path', v_old_pending
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_submit_salon_logo(UUID, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_submit_salon_logo(UUID, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

-- 5. Owner RPC: Remove Salon Logo (clears active & pending references)
CREATE OR REPLACE FUNCTION public.owner_remove_salon_logo(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only the salon owner can remove this salon logo.';
  END IF;

  PERFORM set_config('trimly.logo_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET logo_path = NULL,
      logo_url = NULL,
      pending_logo_path = NULL,
      logo_status = 'none',
      logo_size_bytes = NULL,
      logo_width = NULL,
      logo_height = NULL,
      pending_logo_size_bytes = NULL,
      pending_logo_width = NULL,
      pending_logo_height = NULL,
      logo_rejection_reason = NULL,
      logo_updated_at = now(),
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.logo_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_LOGO_REMOVED',
    'shops',
    p_shop_id::text,
    jsonb_build_object('removed_logo_path', v_shop.logo_path, 'removed_pending_path', v_shop.pending_logo_path)
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'removed_logo_path', v_shop.logo_path,
    'removed_pending_path', v_shop.pending_logo_path
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_remove_salon_logo(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_remove_salon_logo(UUID) TO authenticated;

-- 6. Admin RPC: Approve, Reject, or Remove Salon Logo
CREATE OR REPLACE FUNCTION public.admin_moderate_salon_logo(
  p_shop_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL,
  p_approved_public_or_signed_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_decision TEXT := lower(trim(COALESCE(p_decision, '')));
  v_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
  v_old_logo_path TEXT;
  v_old_pending_path TEXT;
  v_notify_title TEXT;
  v_notify_msg TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only authorized administrators can moderate salon logos.';
  END IF;

  IF v_decision NOT IN ('approve', 'reject', 'remove') THEN
    RAISE EXCEPTION 'Invalid moderation decision: %', p_decision;
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  v_old_logo_path := v_shop.logo_path;
  v_old_pending_path := v_shop.pending_logo_path;

  PERFORM set_config('trimly.logo_rpc_bypass', 'on', true);

  IF v_decision = 'approve' THEN
    IF v_shop.pending_logo_path IS NULL THEN
      RAISE EXCEPTION 'No pending logo found to approve.';
    END IF;

    UPDATE public.shops
    SET logo_path = v_shop.pending_logo_path,
        logo_url = COALESCE(NULLIF(trim(COALESCE(p_approved_public_or_signed_url, '')), ''), logo_url),
        logo_size_bytes = COALESCE(v_shop.pending_logo_size_bytes, logo_size_bytes),
        logo_width = COALESCE(v_shop.pending_logo_width, logo_width),
        logo_height = COALESCE(v_shop.pending_logo_height, logo_height),
        pending_logo_path = NULL,
        pending_logo_size_bytes = NULL,
        pending_logo_width = NULL,
        pending_logo_height = NULL,
        logo_status = 'approved',
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        logo_rejection_reason = NULL,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Salon Logo Approved';
    v_notify_msg := format('Your logo for %s has been approved and is now live on Trimly.', v_shop.name);
  ELSIF v_decision = 'reject' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'A rejection reason is required.';
    END IF;

    UPDATE public.shops
    SET pending_logo_path = NULL,
        pending_logo_size_bytes = NULL,
        pending_logo_width = NULL,
        pending_logo_height = NULL,
        logo_status = CASE WHEN v_shop.logo_path IS NOT NULL THEN 'approved' ELSE 'rejected' END,
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        logo_rejection_reason = v_reason,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Salon Logo Rejected';
    v_notify_msg := format('Your logo submission for %s was rejected: %s', v_shop.name, v_reason);
  ELSE
    -- remove inappropriate logo
    UPDATE public.shops
    SET logo_path = NULL,
        logo_url = NULL,
        pending_logo_path = NULL,
        logo_size_bytes = NULL,
        logo_width = NULL,
        logo_height = NULL,
        pending_logo_size_bytes = NULL,
        pending_logo_width = NULL,
        pending_logo_height = NULL,
        logo_status = 'rejected',
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        logo_rejection_reason = COALESCE(v_reason, 'Removed by administrator'),
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Salon Logo Removed';
    v_notify_msg := format('The logo for %s was removed by an administrator: %s', v_shop.name, COALESCE(v_reason, 'Policy violation'));
  END IF;

  PERFORM set_config('trimly.logo_rpc_bypass', 'off', true);

  INSERT INTO public.notifications (user_id, title, message, type, metadata)
  VALUES (
    v_shop.owner_id,
    v_notify_title,
    v_notify_msg,
    'salon_logo_moderation',
    jsonb_build_object('shop_id', p_shop_id, 'decision', v_decision, 'reason', v_reason)
  );

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    CASE
      WHEN v_decision = 'approve' THEN 'SALON_LOGO_APPROVED'
      WHEN v_decision = 'reject' THEN 'SALON_LOGO_REJECTED'
      ELSE 'SALON_LOGO_ADMIN_REMOVED'
    END,
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'decision', v_decision,
      'reason', v_reason,
      'old_logo_path', v_old_logo_path,
      'old_pending_path', v_old_pending_path
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'decision', v_decision,
    'delete_paths', CASE
      WHEN v_decision = 'approve' AND v_old_logo_path IS NOT NULL AND v_old_logo_path <> v_old_pending_path THEN jsonb_build_array(v_old_logo_path)
      WHEN v_decision = 'reject' AND v_old_pending_path IS NOT NULL THEN jsonb_build_array(v_old_pending_path)
      WHEN v_decision = 'remove' THEN (
        SELECT jsonb_agg(p) FROM (VALUES (v_old_logo_path), (v_old_pending_path)) AS t(p) WHERE p IS NOT NULL
      )
      ELSE '[]'::jsonb
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_salon_logo(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_salon_logo(UUID, TEXT, TEXT, TEXT) TO authenticated;

-- Notify PostgREST to reload the schema cache immediately
NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- Migration: 20261217000002_trimly_trust_rewards_and_performance.sql
-- ============================================================================

-- Trimly Trust, Analysis, Feedback Rewards & Professional Performance System
-- Migration: 20261217000002_trimly_trust_rewards_and_performance.sql
-- Additive, non-destructive migration preserving all existing data, wallets, reviews, and RBAC.

-- ============================================================================
-- 1. ADMIN RBAC EXTENSIONS (Review Admin, Read-Only Analyst & Trust Permissions)
-- ============================================================================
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
      'review_admin',
      'read_only_analyst',
      'verification_admin',
      'regional_manager'
    )
  );

INSERT INTO public.admin_role_permissions (admin_scope, permission)
VALUES
  ('super_admin', 'trust.view'),
  ('super_admin', 'reviews.moderate'),
  ('super_admin', 'rewards.configure'),
  ('super_admin', 'rewards.adjust'),
  ('super_admin', 'scoring.configure'),
  ('super_admin', 'fraud.manage'),
  ('finance_admin', 'trust.view'),
  ('finance_admin', 'rewards.configure'),
  ('finance_admin', 'rewards.adjust'),
  ('support_admin', 'trust.view'),
  ('analytics_admin', 'trust.view'),
  ('review_admin', 'trust.view'),
  ('review_admin', 'reviews.moderate'),
  ('review_admin', 'fraud.manage'),
  ('review_admin', 'audit.view'),
  ('read_only_analyst', 'trust.view'),
  ('read_only_analyst', 'analytics.view')
ON CONFLICT (admin_scope, permission) DO NOTHING;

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
    'analytics_admin',
    'review_admin',
    'read_only_analyst'
  ) THEN
    RAISE EXCEPTION 'Invalid admin role: %', p_scope;
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v_target.role <> 'admin' THEN
    RAISE EXCEPTION 'Target administrator not found';
  END IF;

  UPDATE public.profiles SET admin_scope = p_scope, updated_at = now() WHERE id = p_user_id;
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
  VALUES (auth.uid(), 'ADMIN_SCOPE_UPDATED', 'profiles', p_user_id::text, jsonb_build_object('new_scope', p_scope));

  RETURN jsonb_build_object('ok', true, 'user_id', p_user_id, 'admin_scope', p_scope);
END;
$$;

-- ============================================================================
-- 2. PERMANENT STAFF PROFESSIONAL PROFILES & EMPLOYMENT HISTORY
-- ============================================================================
CREATE SEQUENCE IF NOT EXISTS public.professional_code_seq START WITH 100250 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS public.professional_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  professional_code TEXT NOT NULL UNIQUE DEFAULT ('TR-ST-' || nextval('public.professional_code_seq')::text),
  headline TEXT,
  bio TEXT,
  skills TEXT[] NOT NULL DEFAULT '{}',
  verified_since TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  is_discoverable BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_professional_profiles_code ON public.professional_profiles(professional_code);

CREATE TABLE IF NOT EXISTS public.staff_employment_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id UUID NOT NULL REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  barber_id UUID REFERENCES public.barbers(id) ON DELETE SET NULL,
  role TEXT NOT NULL DEFAULT 'barber',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  left_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended', 'transferred')),
  verification_source TEXT NOT NULL DEFAULT 'shop_staff',
  verified_completed_services INTEGER NOT NULL DEFAULT 0,
  unique_customers_served INTEGER NOT NULL DEFAULT 0,
  repeat_customer_ratio NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  rating_during_employment NUMERIC(3,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_staff_emp_prof ON public.staff_employment_history(professional_id, joined_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_emp_shop ON public.staff_employment_history(shop_id, status);

CREATE TABLE IF NOT EXISTS public.professional_profile_access_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id UUID NOT NULL REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_id UUID REFERENCES public.shops(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'revoked', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (timezone('utc'::text, now()) + interval '14 days'),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  responded_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_prof_access_prof ON public.professional_profile_access_requests(professional_id, status);
CREATE INDEX IF NOT EXISTS idx_prof_access_owner ON public.professional_profile_access_requests(owner_id, status);

-- Backfill professional_profiles for existing staff & linked barbers
INSERT INTO public.professional_profiles (user_id, verified_since)
SELECT DISTINCT p.id, COALESCE(p.created_at, now())
FROM public.profiles p
WHERE p.role = 'staff'
   OR EXISTS (SELECT 1 FROM public.shop_staff ss WHERE ss.user_id = p.id)
   OR EXISTS (SELECT 1 FROM public.barbers b WHERE b.user_id = p.id)
ON CONFLICT (user_id) DO NOTHING;

-- Backfill active employment history from shop_staff
INSERT INTO public.staff_employment_history (
  professional_id, user_id, shop_id, barber_id, role, joined_at, status, verification_source
)
SELECT
  pp.id,
  ss.user_id,
  ss.shop_id,
  (SELECT b.id FROM public.barbers b WHERE b.shop_id = ss.shop_id AND b.user_id = ss.user_id LIMIT 1),
  COALESCE(ss.role, 'barber'),
  COALESCE(ss.created_at, now()),
  'active',
  'shop_staff_backfill'
FROM public.shop_staff ss
JOIN public.professional_profiles pp ON pp.user_id = ss.user_id
WHERE NOT EXISTS (
  SELECT 1 FROM public.staff_employment_history seh
  WHERE seh.professional_id = pp.id AND seh.shop_id = ss.shop_id AND seh.status = 'active'
);

-- ============================================================================
-- 3. ONE CUSTOMER, ONE SALON, ONE REVIEW & VERIFIED FEEDBACK TABLES
-- ============================================================================
ALTER TABLE public.shop_reviews
  ADD COLUMN IF NOT EXISTS id UUID NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS edit_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS owner_reply TEXT,
  ADD COLUMN IF NOT EXISTS owner_replied_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS owner_replied_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS service_audience TEXT NOT NULL DEFAULT 'common' CHECK (service_audience IN ('men', 'women', 'unisex', 'common')),
  ADD COLUMN IF NOT EXISTS fraud_risk TEXT NOT NULL DEFAULT 'low' CHECK (fraud_risk IN ('low', 'medium', 'high', 'critical')),
  ADD COLUMN IF NOT EXISTS fraud_reasons TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS is_verified_visit BOOLEAN NOT NULL DEFAULT true;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_shop_reviews_id') THEN
    ALTER TABLE public.shop_reviews ADD CONSTRAINT uq_shop_reviews_id UNIQUE (id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.review_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  queue_id UUID REFERENCES public.queue_entries(id) ON DELETE SET NULL,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  previous_rating INTEGER NOT NULL CHECK (previous_rating BETWEEN 1 AND 5),
  previous_comment TEXT,
  previous_categories JSONB DEFAULT '{}'::jsonb,
  previous_tags TEXT[] DEFAULT '{}',
  edit_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_review_revisions_review ON public.review_revisions(review_id, created_at DESC);

-- Non-destructively deduplicate any existing (customer_id, shop_id) reviews before adding UNIQUE constraint
DO $$
DECLARE
  v_dup RECORD;
  v_keep_id UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_shop_reviews_customer_shop') THEN
    FOR v_dup IN
      SELECT customer_id, shop_id
      FROM public.shop_reviews
      GROUP BY customer_id, shop_id
      HAVING COUNT(*) > 1
    LOOP
      SELECT id INTO v_keep_id
      FROM public.shop_reviews
      WHERE customer_id = v_dup.customer_id AND shop_id = v_dup.shop_id
      ORDER BY COALESCE(updated_at, created_at) DESC, created_at DESC
      LIMIT 1;

      INSERT INTO public.review_revisions (
        review_id, queue_id, appointment_id, shop_id, customer_id,
        previous_rating, previous_comment, edit_reason, created_at
      )
      SELECT
        v_keep_id, queue_id, appointment_id, shop_id, customer_id,
        rating, comment, 'Migrated duplicate historical review', created_at
      FROM public.shop_reviews
      WHERE customer_id = v_dup.customer_id
        AND shop_id = v_dup.shop_id
        AND id <> v_keep_id;

      DELETE FROM public.shop_reviews
      WHERE customer_id = v_dup.customer_id
        AND shop_id = v_dup.shop_id
        AND id <> v_keep_id;
    END LOOP;

    ALTER TABLE public.shop_reviews
      ADD CONSTRAINT uq_shop_reviews_customer_shop UNIQUE (customer_id, shop_id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.review_category_ratings (
  review_id UUID PRIMARY KEY REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  service_quality SMALLINT CHECK (service_quality BETWEEN 1 AND 5),
  hygiene SMALLINT CHECK (hygiene BETWEEN 1 AND 5),
  staff_behaviour SMALLINT CHECK (staff_behaviour BETWEEN 1 AND 5),
  value_for_money SMALLINT CHECK (value_for_money BETWEEN 1 AND 5),
  waiting_experience SMALLINT CHECK (waiting_experience BETWEEN 1 AND 5),
  price_correct TEXT CHECK (price_correct IN ('yes', 'no', 'na')),
  wait_reasonable TEXT CHECK (wait_reasonable IN ('yes', 'no', 'na')),
  visit_again TEXT CHECK (visit_again IN ('yes', 'no', 'na')),
  would_recommend TEXT CHECK (would_recommend IN ('yes', 'no', 'na')),
  info_accurate TEXT CHECK (info_accurate IN ('yes', 'no', 'na')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.review_feedback_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  polarity TEXT NOT NULL CHECK (polarity IN ('positive', 'negative')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_review_tag UNIQUE (review_id, tag)
);

CREATE TABLE IF NOT EXISTS public.review_verification_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  queue_id UUID REFERENCES public.queue_entries(id) ON DELETE SET NULL,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  barber_id UUID REFERENCES public.barbers(id) ON DELETE SET NULL,
  service_audience TEXT NOT NULL DEFAULT 'common',
  completed_at TIMESTAMPTZ NOT NULL,
  promised_wait_minutes INTEGER,
  actual_wait_minutes INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_review_evidence_review ON public.review_verification_evidence(review_id);

-- Stylist Reviews: One active review per (customer_id, professional_id)
ALTER TABLE public.stylist_reviews
  ADD COLUMN IF NOT EXISTS professional_id UUID REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS service_quality SMALLINT CHECK (service_quality BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS communication SMALLINT CHECK (communication BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS hygiene SMALLINT CHECK (hygiene BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS professional_behaviour SMALLINT CHECK (professional_behaviour BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS overall_satisfaction SMALLINT CHECK (overall_satisfaction BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS skill_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

-- Link existing stylist_reviews to professional_profiles where barber has user_id
UPDATE public.stylist_reviews sr
SET professional_id = pp.id
FROM public.barbers b
JOIN public.professional_profiles pp ON pp.user_id = b.user_id
WHERE sr.barber_id = b.id
  AND sr.professional_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_stylist_review_customer_professional
  ON public.stylist_reviews(customer_id, professional_id)
  WHERE professional_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.review_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reporter_role TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  resolution_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_review_report_once UNIQUE (review_id, reporter_id)
);

CREATE TABLE IF NOT EXISTS public.review_appeals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  appellant_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  decision_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.review_fraud_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  risk_level TEXT NOT NULL CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
  signals TEXT[] NOT NULL DEFAULT '{}',
  auto_held_reward BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'cleared', 'confirmed_fraud')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.review_moderation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  moderator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  reason TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ============================================================================
-- 4. TRIMLY REWARD CREDITS, EARNING RULES, CONVERSION & BUDGETS
-- ============================================================================
ALTER TABLE public.wallet_settings
  ADD COLUMN IF NOT EXISTS feedback_rewards_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS credits_redemption_enabled BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.reward_policy_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_number INTEGER NOT NULL UNIQUE,
  credits_per_inr INTEGER NOT NULL DEFAULT 10 CHECK (credits_per_inr >= 1),
  min_redemption_credits INTEGER NOT NULL DEFAULT 10 CHECK (min_redemption_credits >= 1),
  max_credits_per_booking INTEGER NOT NULL DEFAULT 50 CHECK (max_credits_per_booking >= 1),
  max_discount_pct INTEGER NOT NULL DEFAULT 25 CHECK (max_discount_pct BETWEEN 1 AND 100),
  max_daily_redemption_credits INTEGER NOT NULL DEFAULT 100 CHECK (max_daily_redemption_credits >= 1),
  max_monthly_redemption_credits INTEGER NOT NULL DEFAULT 500 CHECK (max_monthly_redemption_credits >= 1),
  min_booking_paise INTEGER NOT NULL DEFAULT 0 CHECK (min_booking_paise >= 0),
  credit_validity_days INTEGER NOT NULL DEFAULT 90 CHECK (credit_validity_days >= 1),
  expiry_reminder_days INTEGER NOT NULL DEFAULT 7 CHECK (expiry_reminder_days >= 1),
  funding_mode TEXT NOT NULL DEFAULT 'platform_funded' CHECK (funding_mode IN ('platform_funded', 'owner_funded', 'shared', 'convenience_fee_only')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.reward_policy_versions (version_number, credits_per_inr, min_redemption_credits, max_credits_per_booking, credit_validity_days, is_active)
VALUES (1, 10, 10, 50, 90, true)
ON CONFLICT (version_number) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.reward_earning_rules (
  rule_key TEXT PRIMARY KEY CHECK (rule_key IN (
    'first_verified_review',
    'first_completed_booking',
    'registration_bonus',
    'referral_reward',
    'birthday_reward',
    'repeat_loyalty',
    'promo_campaign',
    'special_event',
    'manual_goodwill'
  )),
  label TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT false,
  reward_credits INTEGER NOT NULL DEFAULT 0 CHECK (reward_credits >= 0),
  min_service_paise INTEGER NOT NULL DEFAULT 0 CHECK (min_service_paise >= 0),
  min_account_age_days INTEGER NOT NULL DEFAULT 0 CHECK (min_account_age_days >= 0),
  required_verified_visits INTEGER NOT NULL DEFAULT 1 CHECK (required_verified_visits >= 0),
  max_per_account_daily INTEGER NOT NULL DEFAULT 2 CHECK (max_per_account_daily >= 0),
  max_per_account_weekly INTEGER NOT NULL DEFAULT 5 CHECK (max_per_account_weekly >= 0),
  max_per_account_monthly INTEGER NOT NULL DEFAULT 10 CHECK (max_per_account_monthly >= 0),
  max_per_salon INTEGER NOT NULL DEFAULT 1 CHECK (max_per_salon >= 0),
  max_lifetime_per_account INTEGER,
  max_platform_daily INTEGER NOT NULL DEFAULT 5000 CHECK (max_platform_daily >= 0),
  max_platform_monthly INTEGER NOT NULL DEFAULT 100000 CHECK (max_platform_monthly >= 0),
  holding_hours INTEGER NOT NULL DEFAULT 24 CHECK (holding_hours >= 0),
  expiry_days INTEGER NOT NULL DEFAULT 90 CHECK (expiry_days >= 1),
  campaign_start TIMESTAMPTZ,
  campaign_end TIMESTAMPTZ,
  applicable_cities TEXT[] NOT NULL DEFAULT '{}',
  applicable_shop_ids UUID[] NOT NULL DEFAULT '{}',
  applicable_categories TEXT[] NOT NULL DEFAULT '{}',
  require_fraud_check BOOLEAN NOT NULL DEFAULT true,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.reward_earning_rules (
  rule_key, label, enabled, reward_credits, max_per_account_daily, max_per_account_monthly, max_per_salon, holding_hours, expiry_days
) VALUES
  ('first_verified_review', 'First Verified Salon Review', true, 10, 2, 10, 1, 24, 90),
  ('first_completed_booking', 'First Completed Booking', false, 15, 1, 1, 1, 0, 90),
  ('registration_bonus', 'Customer Registration Bonus', false, 10, 1, 1, 1, 0, 60),
  ('referral_reward', 'Referral Rewards', false, 20, 2, 10, 1, 24, 90),
  ('birthday_reward', 'Birthday Rewards', false, 25, 1, 1, 1, 0, 30),
  ('repeat_loyalty', 'Repeat Customer Loyalty', false, 10, 1, 4, 2, 0, 90),
  ('promo_campaign', 'Promotional Campaign Rewards', false, 10, 1, 5, 1, 0, 60),
  ('special_event', 'Special Event Rewards', false, 15, 1, 3, 1, 0, 45),
  ('manual_goodwill', 'Manual Goodwill Credits', false, 0, 5, 20, 5, 0, 90)
ON CONFLICT (rule_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.reward_budget_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  daily_budget_credits INTEGER NOT NULL DEFAULT 10000 CHECK (daily_budget_credits >= 0),
  weekly_budget_credits INTEGER NOT NULL DEFAULT 50000 CHECK (weekly_budget_credits >= 0),
  monthly_budget_credits INTEGER NOT NULL DEFAULT 200000 CHECK (monthly_budget_credits >= 0),
  max_outstanding_liability_paise INTEGER NOT NULL DEFAULT 5000000 CHECK (max_outstanding_liability_paise >= 0),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.reward_budget_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.reward_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  rule_key TEXT NOT NULL REFERENCES public.reward_earning_rules(rule_key),
  credits_amount INTEGER NOT NULL CHECK (credits_amount > 0),
  max_budget_credits INTEGER NOT NULL CHECK (max_budget_credits > 0),
  spent_credits INTEGER NOT NULL DEFAULT 0 CHECK (spent_credits >= 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'paused', 'completed')),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  target_cities TEXT[] NOT NULL DEFAULT '{}',
  target_shop_ids UUID[] NOT NULL DEFAULT '{}',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.review_reward_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id UUID NOT NULL REFERENCES public.shop_reviews(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE RESTRICT,
  reward_type TEXT NOT NULL DEFAULT 'first_verified_review',
  credits_awarded INTEGER NOT NULL DEFAULT 0 CHECK (credits_awarded >= 0),
  inr_value_paise INTEGER NOT NULL DEFAULT 0 CHECK (inr_value_paise >= 0),
  policy_version_id UUID REFERENCES public.reward_policy_versions(id),
  status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (status IN ('pending_verification', 'issued', 'held', 'rejected', 'reversed')),
  idempotency_key TEXT NOT NULL UNIQUE,
  hold_until TIMESTAMPTZ,
  issued_at TIMESTAMPTZ,
  reversed_at TIMESTAMPTZ,
  reversal_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_lifetime_first_review_reward UNIQUE (customer_id, shop_id, reward_type)
);

CREATE INDEX IF NOT EXISTS idx_review_reward_claims_status ON public.review_reward_claims(status, created_at DESC);

ALTER TABLE public.wallet_credit_grants
  DROP CONSTRAINT IF EXISTS wallet_credit_grants_source_type_check;

ALTER TABLE public.wallet_credit_grants
  ADD CONSTRAINT wallet_credit_grants_source_type_check
  CHECK (source_type IN ('referral_referrer', 'referral_referee', 'promo', 'goodwill', 'feedback_reward', 'loyalty', 'campaign', 'birthday', 'registration', 'special_event'));

ALTER TABLE public.wallet_credit_grants
  ADD COLUMN IF NOT EXISTS credits_initial INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS credits_remaining INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS policy_version_id UUID REFERENCES public.reward_policy_versions(id),
  ADD COLUMN IF NOT EXISTS credits_per_inr INTEGER NOT NULL DEFAULT 10;

ALTER TABLE public.wallet_reservations
  ADD COLUMN IF NOT EXISTS credits_used INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS funding_mode TEXT DEFAULT 'platform_funded',
  ADD COLUMN IF NOT EXISTS reimbursement_paise INTEGER NOT NULL DEFAULT 0;

-- ============================================================================
-- 5. SCORING CONFIGURATION, QUALITY SCORES & BADGES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.scoring_configuration_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_number INTEGER NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  salon_weights JSONB NOT NULL DEFAULT '{
    "service_quality": 25,
    "hygiene": 15,
    "staff_behaviour": 10,
    "value_for_money": 10,
    "price_transparency": 10,
    "waiting_accuracy": 10,
    "booking_reliability": 10,
    "repeat_customer_ratio": 5,
    "recommendation_rate": 5
  }'::jsonb,
  staff_weights JSONB NOT NULL DEFAULT '{
    "service_quality": 35,
    "overall_satisfaction": 20,
    "behaviour": 15,
    "hygiene": 10,
    "repeat_customer_ratio": 10,
    "punctuality": 5,
    "reliability": 5
  }'::jsonb,
  bayesian_confidence_m INTEGER NOT NULL DEFAULT 20 CHECK (bayesian_confidence_m >= 1),
  analysis_period_days INTEGER NOT NULL DEFAULT 90 CHECK (analysis_period_days BETWEEN 7 AND 365),
  min_reviews_preliminary INTEGER NOT NULL DEFAULT 10,
  min_reviews_published INTEGER NOT NULL DEFAULT 25,
  min_reviews_badges INTEGER NOT NULL DEFAULT 50,
  wait_tolerance_minutes INTEGER NOT NULL DEFAULT 10,
  comparison_radius_km INTEGER NOT NULL DEFAULT 5,
  loyalty_thresholds JSONB NOT NULL DEFAULT '{"returning": 2, "loyal": 5, "highly_loyal": 10}'::jsonb,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.scoring_configuration_versions (version_number, status, published_at)
VALUES (1, 'published', now())
ON CONFLICT (version_number) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.salon_quality_scores (
  shop_id UUID PRIMARY KEY REFERENCES public.shops(id) ON DELETE CASCADE,
  trimly_score NUMERIC(5,2),
  classification TEXT NOT NULL DEFAULT 'New Salon',
  star_average NUMERIC(3,2),
  bayesian_rating NUMERIC(3,2),
  verified_review_count INTEGER NOT NULL DEFAULT 0,
  unique_customers INTEGER NOT NULL DEFAULT 0,
  completed_visits INTEGER NOT NULL DEFAULT 0,
  repeat_customers INTEGER NOT NULL DEFAULT 0,
  repeat_customer_ratio NUMERIC(5,2),
  returning_customer_share NUMERIC(5,2),
  avg_wait_minutes NUMERIC(6,2),
  avg_service_minutes NUMERIC(6,2),
  booking_reliability_pct NUMERIC(5,2),
  price_transparency_pct NUMERIC(5,2),
  waiting_accuracy_pct NUMERIC(5,2),
  recommendation_pct NUMERIC(5,2),
  service_quality_pct NUMERIC(5,2),
  hygiene_pct NUMERIC(5,2),
  staff_behaviour_pct NUMERIC(5,2),
  value_for_money_pct NUMERIC(5,2),
  retention_30d_pct NUMERIC(5,2),
  retention_60d_pct NUMERIC(5,2),
  retention_90d_pct NUMERIC(5,2),
  config_version_id UUID REFERENCES public.scoring_configuration_versions(id),
  period_days INTEGER NOT NULL DEFAULT 90,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.salon_score_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  trimly_score NUMERIC(5,2),
  star_average NUMERIC(3,2),
  repeat_customer_ratio NUMERIC(5,2),
  verified_review_count INTEGER NOT NULL DEFAULT 0,
  config_version_id UUID REFERENCES public.scoring_configuration_versions(id),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_salon_score_history_shop ON public.salon_score_history(shop_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS public.professional_performance_scores (
  professional_id UUID PRIMARY KEY REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  professional_score NUMERIC(5,2),
  star_average NUMERIC(3,2),
  verified_review_count INTEGER NOT NULL DEFAULT 0,
  completed_visits INTEGER NOT NULL DEFAULT 0,
  completed_services INTEGER NOT NULL DEFAULT 0,
  unique_customers INTEGER NOT NULL DEFAULT 0,
  repeat_customers INTEGER NOT NULL DEFAULT 0,
  repeat_customer_ratio NUMERIC(5,2),
  service_quality_pct NUMERIC(5,2),
  overall_satisfaction_pct NUMERIC(5,2),
  behaviour_pct NUMERIC(5,2),
  hygiene_pct NUMERIC(5,2),
  punctuality_pct NUMERIC(5,2),
  reliability_pct NUMERIC(5,2),
  avg_service_minutes NUMERIC(6,2),
  recommendation_pct NUMERIC(5,2),
  skill_ratings JSONB NOT NULL DEFAULT '{}'::jsonb,
  config_version_id UUID REFERENCES public.scoring_configuration_versions(id),
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.badge_configuration (
  badge_key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  description TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  min_score NUMERIC(5,2),
  min_rating NUMERIC(3,2),
  min_reviews INTEGER NOT NULL DEFAULT 0,
  min_metric_pct NUMERIC(5,2),
  priority INTEGER NOT NULL DEFAULT 10,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.badge_configuration (badge_key, label, description, min_score, min_rating, min_reviews, min_metric_pct, priority) VALUES
  ('business_verified', 'Trimly Business Verified', 'Verified by Trimly administration', NULL, NULL, 0, NULL, 1),
  ('outstanding_salon', 'Outstanding Salon', 'Trimly Score 95% or above with 25+ reviews', 95, NULL, 25, NULL, 2),
  ('top_rated', 'Top Rated', '4.5+ star rating with 50+ verified reviews', NULL, 4.5, 50, NULL, 3),
  ('hygiene_champion', 'Hygiene Champion', '95%+ verified hygiene rating', NULL, NULL, 10, 95, 4),
  ('customer_favourite', 'Customer Favourite', 'High repeat customer ratio', NULL, NULL, 15, 50, 5),
  ('transparent_pricing', 'Transparent Pricing', '95%+ accurate price confirmations', NULL, NULL, 10, 95, 6),
  ('on_time_salon', 'On-Time Salon', '90%+ waiting-time accuracy', NULL, NULL, 10, 90, 7),
  ('highly_recommended', 'Highly Recommended', '90%+ customer recommendation rate', NULL, NULL, 10, 90, 8),
  ('new_salon', 'New Salon', 'Recently joined Trimly', NULL, NULL, 0, NULL, 9)
ON CONFLICT (badge_key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.salon_badges (
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  badge_key TEXT NOT NULL REFERENCES public.badge_configuration(badge_key) ON DELETE CASCADE,
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  PRIMARY KEY (shop_id, badge_key)
);

-- ============================================================================
-- 6. RLS POLICIES & GRANTS FOR NEW TABLES
-- ============================================================================
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'professional_profiles',
    'staff_employment_history',
    'professional_profile_access_requests',
    'review_revisions',
    'review_category_ratings',
    'review_feedback_tags',
    'review_verification_evidence',
    'review_reports',
    'review_appeals',
    'review_fraud_flags',
    'review_moderation_logs',
    'reward_policy_versions',
    'reward_earning_rules',
    'reward_budget_settings',
    'reward_campaigns',
    'review_reward_claims',
    'scoring_configuration_versions',
    'salon_quality_scores',
    'salon_score_history',
    'professional_performance_scores',
    'badge_configuration',
    'salon_badges'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS prof_profiles_read ON public.professional_profiles;
CREATE POLICY prof_profiles_read ON public.professional_profiles
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS staff_emp_read ON public.staff_employment_history;
CREATE POLICY staff_emp_read ON public.staff_employment_history
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('trust.view')
    OR EXISTS (
      SELECT 1 FROM public.professional_profile_access_requests r
      WHERE r.professional_id = staff_employment_history.professional_id
        AND r.owner_id = auth.uid()
        AND r.status = 'approved'
        AND r.expires_at > now()
    )
  );

DROP POLICY IF EXISTS prof_access_read ON public.professional_profile_access_requests;
CREATE POLICY prof_access_read ON public.professional_profile_access_requests
  FOR SELECT TO authenticated USING (
    owner_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.professional_profiles pp WHERE pp.id = professional_id AND pp.user_id = auth.uid())
    OR public.has_admin_permission('trust.view')
  );

DROP POLICY IF EXISTS review_cat_read ON public.review_category_ratings;
CREATE POLICY review_cat_read ON public.review_category_ratings
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS review_tags_read ON public.review_feedback_tags;
CREATE POLICY review_tags_read ON public.review_feedback_tags
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS review_rev_read ON public.review_revisions;
CREATE POLICY review_rev_read ON public.review_revisions
  FOR SELECT TO authenticated USING (
    customer_id = auth.uid() OR public.has_admin_permission('reviews.moderate') OR public.is_admin()
  );

DROP POLICY IF EXISTS review_evid_read ON public.review_verification_evidence;
CREATE POLICY review_evid_read ON public.review_verification_evidence
  FOR SELECT TO authenticated USING (
    customer_id = auth.uid() OR public.is_shop_owner(shop_id) OR public.is_admin()
  );

DROP POLICY IF EXISTS review_reports_read ON public.review_reports;
CREATE POLICY review_reports_read ON public.review_reports
  FOR SELECT TO authenticated USING (
    reporter_id = auth.uid() OR public.has_admin_permission('reviews.moderate') OR public.is_admin()
  );

DROP POLICY IF EXISTS review_appeals_read ON public.review_appeals;
CREATE POLICY review_appeals_read ON public.review_appeals
  FOR SELECT TO authenticated USING (
    appellant_id = auth.uid() OR public.has_admin_permission('reviews.moderate') OR public.is_admin()
  );

DROP POLICY IF EXISTS review_fraud_read ON public.review_fraud_flags;
CREATE POLICY review_fraud_read ON public.review_fraud_flags
  FOR SELECT TO authenticated USING (
    public.has_admin_permission('fraud.manage') OR public.is_admin()
  );

DROP POLICY IF EXISTS review_mod_logs_read ON public.review_moderation_logs;
CREATE POLICY review_mod_logs_read ON public.review_moderation_logs
  FOR SELECT TO authenticated USING (
    public.has_admin_permission('reviews.moderate') OR public.is_admin()
  );

DROP POLICY IF EXISTS reward_policy_read ON public.reward_policy_versions;
CREATE POLICY reward_policy_read ON public.reward_policy_versions
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS reward_rules_read ON public.reward_earning_rules;
CREATE POLICY reward_rules_read ON public.reward_earning_rules
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS reward_budget_read ON public.reward_budget_settings;
CREATE POLICY reward_budget_read ON public.reward_budget_settings
  FOR SELECT TO authenticated USING (public.has_admin_permission('rewards.configure') OR public.is_admin());

DROP POLICY IF EXISTS reward_campaigns_read ON public.reward_campaigns;
CREATE POLICY reward_campaigns_read ON public.reward_campaigns
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS review_claims_read ON public.review_reward_claims;
CREATE POLICY review_claims_read ON public.review_reward_claims
  FOR SELECT TO authenticated USING (
    customer_id = auth.uid() OR public.has_admin_permission('rewards.configure') OR public.is_admin()
  );

DROP POLICY IF EXISTS scoring_cfg_read ON public.scoring_configuration_versions;
CREATE POLICY scoring_cfg_read ON public.scoring_configuration_versions
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS salon_scores_read ON public.salon_quality_scores;
CREATE POLICY salon_scores_read ON public.salon_quality_scores
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS salon_score_hist_read ON public.salon_score_history;
CREATE POLICY salon_score_hist_read ON public.salon_score_history
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS prof_scores_read ON public.professional_performance_scores;
CREATE POLICY prof_scores_read ON public.professional_performance_scores
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS badge_cfg_read ON public.badge_configuration;
CREATE POLICY badge_cfg_read ON public.badge_configuration
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS salon_badges_read ON public.salon_badges;
CREATE POLICY salon_badges_read ON public.salon_badges
  FOR SELECT TO authenticated USING (true);

-- ============================================================================
-- 7. BACKEND RPCs: VERIFIED FEEDBACK, REWARD ISSUANCE, SCORING & MODERATION
-- ============================================================================
CREATE OR REPLACE FUNCTION public.recalculate_salon_quality_score(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cfg public.scoring_configuration_versions%ROWTYPE;
  v_cutoff TIMESTAMPTZ;
  v_review_count INTEGER := 0;
  v_star_avg NUMERIC(5,2);
  v_plat_avg NUMERIC(5,2) := 4.20;
  v_bayes NUMERIC(5,2);
  v_svc_q NUMERIC(5,2);
  v_hyg NUMERIC(5,2);
  v_beh NUMERIC(5,2);
  v_val NUMERIC(5,2);
  v_price_pct NUMERIC(5,2);
  v_wait_acc_pct NUMERIC(5,2);
  v_rec_pct NUMERIC(5,2);
  v_completed_visits INTEGER := 0;
  v_unique_customers INTEGER := 0;
  v_repeat_customers INTEGER := 0;
  v_repeat_ratio NUMERIC(5,2);
  v_returning_share NUMERIC(5,2);
  v_avg_wait NUMERIC(6,2);
  v_avg_svc NUMERIC(6,2);
  v_reliability_pct NUMERIC(5,2);
  v_score NUMERIC(6,2) := NULL;
  v_weight_sum NUMERIC := 0;
  v_weighted_sum NUMERIC := 0;
  v_w JSONB;
  v_class TEXT := 'New Salon';
BEGIN
  SELECT * INTO v_cfg
  FROM public.scoring_configuration_versions
  WHERE status = 'published'
  ORDER BY version_number DESC
  LIMIT 1;

  v_cutoff := now() - make_interval(days => COALESCE(v_cfg.analysis_period_days, 90));
  v_w := v_cfg.salon_weights;

  SELECT
    COUNT(*)::INTEGER,
    ROUND(AVG(r.rating)::numeric, 2),
    ROUND(AVG(c.service_quality) * 20, 2),
    ROUND(AVG(c.hygiene) * 20, 2),
    ROUND(AVG(c.staff_behaviour) * 20, 2),
    ROUND(AVG(c.value_for_money) * 20, 2),
    CASE WHEN COUNT(*) FILTER (WHERE c.price_correct IN ('yes','no')) > 0
      THEN ROUND((COUNT(*) FILTER (WHERE c.price_correct = 'yes')::numeric / COUNT(*) FILTER (WHERE c.price_correct IN ('yes','no'))) * 100, 2)
      ELSE NULL END,
    CASE WHEN COUNT(*) FILTER (WHERE c.would_recommend IN ('yes','no')) > 0
      THEN ROUND((COUNT(*) FILTER (WHERE c.would_recommend = 'yes')::numeric / COUNT(*) FILTER (WHERE c.would_recommend IN ('yes','no'))) * 100, 2)
      ELSE NULL END
  INTO
    v_review_count, v_star_avg, v_svc_q, v_hyg, v_beh, v_val, v_price_pct, v_rec_pct
  FROM public.shop_reviews r
  LEFT JOIN public.review_category_ratings c ON c.review_id = r.id
  WHERE r.shop_id = p_shop_id
    AND r.moderation_status = 'visible';

  SELECT COALESCE(AVG(rating), 4.20) INTO v_plat_avg
  FROM public.shop_reviews WHERE moderation_status = 'visible';

  IF v_review_count > 0 AND v_star_avg IS NOT NULL THEN
    v_bayes := ROUND(((v_review_count * v_star_avg) + (COALESCE(v_cfg.bayesian_confidence_m, 20) * v_plat_avg)) / (v_review_count + COALESCE(v_cfg.bayesian_confidence_m, 20)), 2);
  END IF;

  -- Visit & repeat customer metrics from completed queue_entries in period
  WITH visits AS (
    SELECT
      q.customer_id,
      q.created_at,
      q.service_started_at,
      q.completed_at,
      q.estimated_wait_minutes
    FROM public.queue_entries q
    WHERE q.shop_id = p_shop_id
      AND q.status = 'completed'
      AND q.created_at >= v_cutoff
      AND q.customer_id IS NOT NULL
  ),
  cust_counts AS (
    SELECT customer_id, COUNT(*) AS cnt
    FROM visits
    GROUP BY customer_id
  )
  SELECT
    (SELECT COUNT(*)::INTEGER FROM visits),
    (SELECT COUNT(*)::INTEGER FROM cust_counts),
    (SELECT COUNT(*)::INTEGER FROM cust_counts WHERE cnt >= 2),
    (SELECT ROUND(AVG(EXTRACT(EPOCH FROM (service_started_at - created_at)) / 60.0)::numeric, 2)
     FROM visits WHERE service_started_at IS NOT NULL AND service_started_at >= created_at),
    (SELECT ROUND(AVG(EXTRACT(EPOCH FROM (completed_at - service_started_at)) / 60.0)::numeric, 2)
     FROM visits WHERE completed_at IS NOT NULL AND service_started_at IS NOT NULL AND completed_at >= service_started_at),
    (SELECT CASE WHEN COUNT(*) FILTER (WHERE estimated_wait_minutes IS NOT NULL AND service_started_at IS NOT NULL) > 0
      THEN ROUND((COUNT(*) FILTER (WHERE estimated_wait_minutes IS NOT NULL AND service_started_at IS NOT NULL AND EXTRACT(EPOCH FROM (service_started_at - created_at))/60.0 <= estimated_wait_minutes + COALESCE(v_cfg.wait_tolerance_minutes, 10))::numeric
        / COUNT(*) FILTER (WHERE estimated_wait_minutes IS NOT NULL AND service_started_at IS NOT NULL)) * 100, 2)
      ELSE NULL END FROM visits)
  INTO v_completed_visits, v_unique_customers, v_repeat_customers, v_avg_wait, v_avg_svc, v_wait_acc_pct;

  IF v_unique_customers > 0 THEN
    v_repeat_ratio := ROUND((v_repeat_customers::numeric / v_unique_customers) * 100, 2);
    SELECT ROUND((COUNT(DISTINCT q.customer_id)::numeric / v_unique_customers) * 100, 2)
    INTO v_returning_share
    FROM public.queue_entries q
    WHERE q.shop_id = p_shop_id
      AND q.status = 'completed'
      AND q.created_at >= v_cutoff
      AND q.customer_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.queue_entries prev
        WHERE prev.shop_id = p_shop_id AND prev.customer_id = q.customer_id AND prev.status = 'completed' AND prev.created_at < v_cutoff
      );
  END IF;

  -- Booking reliability (non-customer-cancelled confirmed appointments honoured)
  SELECT CASE WHEN COUNT(*) > 0
    THEN ROUND((COUNT(*) FILTER (WHERE status IN ('completed', 'checked_in'))::numeric / COUNT(*)) * 100, 2)
    ELSE NULL END
  INTO v_reliability_pct
  FROM public.appointments
  WHERE shop_id = p_shop_id
    AND created_at >= v_cutoff
    AND status IN ('completed', 'checked_in', 'confirmed');

  -- Fallback service quality to star_avg * 20 if category ratings not yet submitted
  IF v_svc_q IS NULL AND v_star_avg IS NOT NULL THEN
    v_svc_q := ROUND(v_star_avg * 20, 2);
  END IF;

  -- Weighted sum over available metrics (never assign 0 or 100 to missing metrics)
  IF v_svc_q IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_svc_q * COALESCE((v_w->>'service_quality')::numeric, 25);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'service_quality')::numeric, 25);
  END IF;
  IF v_hyg IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_hyg * COALESCE((v_w->>'hygiene')::numeric, 15);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'hygiene')::numeric, 15);
  END IF;
  IF v_beh IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_beh * COALESCE((v_w->>'staff_behaviour')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'staff_behaviour')::numeric, 10);
  END IF;
  IF v_val IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_val * COALESCE((v_w->>'value_for_money')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'value_for_money')::numeric, 10);
  END IF;
  IF v_price_pct IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_price_pct * COALESCE((v_w->>'price_transparency')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'price_transparency')::numeric, 10);
  END IF;
  IF v_wait_acc_pct IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_wait_acc_pct * COALESCE((v_w->>'waiting_accuracy')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'waiting_accuracy')::numeric, 10);
  END IF;
  IF v_reliability_pct IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_reliability_pct * COALESCE((v_w->>'booking_reliability')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'booking_reliability')::numeric, 10);
  END IF;
  IF v_repeat_ratio IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_repeat_ratio * COALESCE((v_w->>'repeat_customer_ratio')::numeric, 5);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'repeat_customer_ratio')::numeric, 5);
  END IF;
  IF v_rec_pct IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_rec_pct * COALESCE((v_w->>'recommendation_rate')::numeric, 5);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'recommendation_rate')::numeric, 5);
  END IF;

  IF v_review_count >= COALESCE(v_cfg.min_reviews_preliminary, 10) AND v_weight_sum > 0 THEN
    v_score := ROUND(v_weighted_sum / v_weight_sum, 2);
    v_class := CASE
      WHEN v_score >= 95 THEN 'Outstanding'
      WHEN v_score >= 90 THEN 'Excellent'
      WHEN v_score >= 80 THEN 'Very Good'
      WHEN v_score >= 70 THEN 'Good'
      WHEN v_score >= 60 THEN 'Average'
      ELSE 'Needs Improvement'
    END;
  ELSIF v_review_count = 0 THEN
    v_class := 'New Salon';
  ELSE
    v_class := 'Insufficient Data';
  END IF;

  INSERT INTO public.salon_quality_scores (
    shop_id, trimly_score, classification, star_average, bayesian_rating,
    verified_review_count, unique_customers, completed_visits, repeat_customers,
    repeat_customer_ratio, returning_customer_share, avg_wait_minutes, avg_service_minutes,
    booking_reliability_pct, price_transparency_pct, waiting_accuracy_pct, recommendation_pct,
    service_quality_pct, hygiene_pct, staff_behaviour_pct, value_for_money_pct,
    config_version_id, period_days, calculated_at
  ) VALUES (
    p_shop_id, v_score, v_class, v_star_avg, v_bayes,
    v_review_count, v_unique_customers, v_completed_visits, v_repeat_customers,
    v_repeat_ratio, v_returning_share, v_avg_wait, v_avg_svc,
    v_reliability_pct, v_price_pct, v_wait_acc_pct, v_rec_pct,
    v_svc_q, v_hyg, v_beh, v_val,
    v_cfg.id, COALESCE(v_cfg.analysis_period_days, 90), now()
  )
  ON CONFLICT (shop_id) DO UPDATE SET
    trimly_score = EXCLUDED.trimly_score,
    classification = EXCLUDED.classification,
    star_average = EXCLUDED.star_average,
    bayesian_rating = EXCLUDED.bayesian_rating,
    verified_review_count = EXCLUDED.verified_review_count,
    unique_customers = EXCLUDED.unique_customers,
    completed_visits = EXCLUDED.completed_visits,
    repeat_customers = EXCLUDED.repeat_customers,
    repeat_customer_ratio = EXCLUDED.repeat_customer_ratio,
    returning_customer_share = EXCLUDED.returning_customer_share,
    avg_wait_minutes = EXCLUDED.avg_wait_minutes,
    avg_service_minutes = EXCLUDED.avg_service_minutes,
    booking_reliability_pct = EXCLUDED.booking_reliability_pct,
    price_transparency_pct = EXCLUDED.price_transparency_pct,
    waiting_accuracy_pct = EXCLUDED.waiting_accuracy_pct,
    recommendation_pct = EXCLUDED.recommendation_pct,
    service_quality_pct = EXCLUDED.service_quality_pct,
    hygiene_pct = EXCLUDED.hygiene_pct,
    staff_behaviour_pct = EXCLUDED.staff_behaviour_pct,
    value_for_money_pct = EXCLUDED.value_for_money_pct,
    config_version_id = EXCLUDED.config_version_id,
    period_days = EXCLUDED.period_days,
    calculated_at = EXCLUDED.calculated_at;

  RETURN jsonb_build_object(
    'shop_id', p_shop_id,
    'trimly_score', v_score,
    'classification', v_class,
    'verified_review_count', v_review_count
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_verified_feedback(
  p_shop_id UUID,
  p_queue_id UUID DEFAULT NULL,
  p_appointment_id UUID DEFAULT NULL,
  p_rating INTEGER DEFAULT 5,
  p_comment TEXT DEFAULT NULL,
  p_categories JSONB DEFAULT '{}'::jsonb,
  p_positive_tags TEXT[] DEFAULT '{}',
  p_negative_tags TEXT[] DEFAULT '{}',
  p_stylist_rating JSONB DEFAULT NULL,
  p_service_audience TEXT DEFAULT 'common',
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_customer_id UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_barber_id UUID;
  v_completed_at TIMESTAMPTZ;
  v_existing public.shop_reviews%ROWTYPE;
  v_review_id UUID;
  v_is_update BOOLEAN := false;
  v_settings public.wallet_settings%ROWTYPE;
  v_rule public.reward_earning_rules%ROWTYPE;
  v_policy public.reward_policy_versions%ROWTYPE;
  v_wallet_id UUID;
  v_credits INTEGER := 0;
  v_paise INTEGER := 0;
  v_reward_status TEXT := 'not_eligible';
  v_claim_id UUID;
  v_prof_id UUID;
  v_tag TEXT;
  v_fraud_risk TEXT := 'low';
  v_fraud_signals TEXT[] := '{}';
  v_daily_count INTEGER := 0;
  v_monthly_count INTEGER := 0;
BEGIN
  IF v_customer_id IS NULL OR NOT public.account_active() THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  IF p_rating < 1 OR p_rating > 5 THEN
    RAISE EXCEPTION 'Rating must be between 1 and 5';
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found';
  END IF;

  -- Prevent owner or staff self-reviews
  IF v_shop.owner_id = v_customer_id OR EXISTS (
    SELECT 1 FROM public.shop_staff ss WHERE ss.shop_id = p_shop_id AND ss.user_id = v_customer_id
  ) THEN
    RAISE EXCEPTION 'Salon owners and staff cannot review their own salon';
  END IF;

  -- Verify completed service
  IF p_queue_id IS NOT NULL THEN
    SELECT q.barber_id, COALESCE(q.completed_at, q.updated_at, q.created_at)
    INTO v_barber_id, v_completed_at
    FROM public.queue_entries q
    WHERE q.id = p_queue_id AND q.shop_id = p_shop_id AND q.customer_id = v_customer_id AND q.status = 'completed';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Only completed salon visits can be reviewed';
    END IF;
  ELSIF p_appointment_id IS NOT NULL THEN
    SELECT a.barber_id, COALESCE(a.updated_at, a.created_at)
    INTO v_barber_id, v_completed_at
    FROM public.appointments a
    WHERE a.id = p_appointment_id AND a.shop_id = p_shop_id AND a.customer_id = v_customer_id AND a.status = 'completed';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Only completed appointments can be reviewed';
    END IF;
  ELSE
    RAISE EXCEPTION 'Verified completed visit reference is required';
  END IF;

  -- Check existing review for (customer_id, shop_id) -> ONE CUSTOMER, ONE SALON, ONE REVIEW
  SELECT * INTO v_existing
  FROM public.shop_reviews
  WHERE customer_id = v_customer_id AND shop_id = p_shop_id
  FOR UPDATE;

  IF FOUND THEN
    v_is_update := true;
    v_review_id := v_existing.id;

    -- Save previous version in review_revisions
    INSERT INTO public.review_revisions (
      review_id, queue_id, appointment_id, shop_id, customer_id,
      previous_rating, previous_comment, edit_reason
    ) VALUES (
      v_existing.id, v_existing.queue_id, v_existing.appointment_id, p_shop_id, v_customer_id,
      v_existing.rating, v_existing.comment, 'Customer updated review after verified visit'
    );

    UPDATE public.shop_reviews
    SET rating = p_rating,
        comment = NULLIF(left(trim(COALESCE(p_comment, '')), 1000), ''),
        appointment_id = COALESCE(p_appointment_id, appointment_id),
        service_audience = COALESCE(NULLIF(p_service_audience, ''), service_audience),
        edit_count = edit_count + 1,
        updated_at = now()
    WHERE id = v_review_id;
  ELSE
    INSERT INTO public.shop_reviews (
      queue_id, appointment_id, shop_id, customer_id, rating, comment, service_audience, is_verified_visit
    ) VALUES (
      p_queue_id, p_appointment_id, p_shop_id, v_customer_id, p_rating,
      NULLIF(left(trim(COALESCE(p_comment, '')), 1000), ''),
      COALESCE(NULLIF(p_service_audience, ''), 'common'),
      true
    )
    RETURNING id INTO v_review_id;
  END IF;

  -- Save category ratings
  INSERT INTO public.review_category_ratings (
    review_id, service_quality, hygiene, staff_behaviour, value_for_money, waiting_experience,
    price_correct, wait_reasonable, visit_again, would_recommend, info_accurate, updated_at
  ) VALUES (
    v_review_id,
    NULLIF((p_categories->>'service_quality')::smallint, 0),
    NULLIF((p_categories->>'hygiene')::smallint, 0),
    NULLIF((p_categories->>'staff_behaviour')::smallint, 0),
    NULLIF((p_categories->>'value_for_money')::smallint, 0),
    NULLIF((p_categories->>'waiting_experience')::smallint, 0),
    NULLIF(p_categories->>'price_correct', ''),
    NULLIF(p_categories->>'wait_reasonable', ''),
    NULLIF(p_categories->>'visit_again', ''),
    NULLIF(p_categories->>'would_recommend', ''),
    NULLIF(p_categories->>'info_accurate', ''),
    now()
  )
  ON CONFLICT (review_id) DO UPDATE SET
    service_quality = COALESCE(EXCLUDED.service_quality, public.review_category_ratings.service_quality),
    hygiene = COALESCE(EXCLUDED.hygiene, public.review_category_ratings.hygiene),
    staff_behaviour = COALESCE(EXCLUDED.staff_behaviour, public.review_category_ratings.staff_behaviour),
    value_for_money = COALESCE(EXCLUDED.value_for_money, public.review_category_ratings.value_for_money),
    waiting_experience = COALESCE(EXCLUDED.waiting_experience, public.review_category_ratings.waiting_experience),
    price_correct = COALESCE(EXCLUDED.price_correct, public.review_category_ratings.price_correct),
    wait_reasonable = COALESCE(EXCLUDED.wait_reasonable, public.review_category_ratings.wait_reasonable),
    visit_again = COALESCE(EXCLUDED.visit_again, public.review_category_ratings.visit_again),
    would_recommend = COALESCE(EXCLUDED.would_recommend, public.review_category_ratings.would_recommend),
    info_accurate = COALESCE(EXCLUDED.info_accurate, public.review_category_ratings.info_accurate),
    updated_at = now();

  -- Replace tags for this review
  DELETE FROM public.review_feedback_tags WHERE review_id = v_review_id;
  IF p_positive_tags IS NOT NULL THEN
    FOREACH v_tag IN ARRAY p_positive_tags LOOP
      INSERT INTO public.review_feedback_tags (review_id, tag, polarity)
      VALUES (v_review_id, v_tag, 'positive') ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;
  IF p_negative_tags IS NOT NULL THEN
    FOREACH v_tag IN ARRAY p_negative_tags LOOP
      INSERT INTO public.review_feedback_tags (review_id, tag, polarity)
      VALUES (v_review_id, v_tag, 'negative') ON CONFLICT DO NOTHING;
    END LOOP;
  END IF;

  -- Record verification evidence
  INSERT INTO public.review_verification_evidence (
    review_id, queue_id, appointment_id, shop_id, customer_id, barber_id, service_audience, completed_at
  ) VALUES (
    v_review_id, p_queue_id, p_appointment_id, p_shop_id, v_customer_id, v_barber_id, COALESCE(p_service_audience, 'common'), v_completed_at
  );

  -- Optional individual stylist review (ONE CUSTOMER, ONE PROFESSIONAL)
  IF p_stylist_rating IS NOT NULL AND v_barber_id IS NOT NULL THEN
    SELECT pp.id INTO v_prof_id
    FROM public.barbers b
    JOIN public.professional_profiles pp ON pp.user_id = b.user_id
    WHERE b.id = v_barber_id;

    IF v_prof_id IS NOT NULL THEN
      INSERT INTO public.stylist_reviews (
        queue_id, appointment_id, shop_id, barber_id, professional_id, customer_id,
        rating, service_quality, communication, hygiene, professional_behaviour, overall_satisfaction
      ) VALUES (
        p_queue_id, p_appointment_id, p_shop_id, v_barber_id, v_prof_id, v_customer_id,
        COALESCE((p_stylist_rating->>'overall')::integer, p_rating),
        NULLIF((p_stylist_rating->>'service_quality')::smallint, 0),
        NULLIF((p_stylist_rating->>'communication')::smallint, 0),
        NULLIF((p_stylist_rating->>'hygiene')::smallint, 0),
        NULLIF((p_stylist_rating->>'behaviour')::smallint, 0),
        NULLIF((p_stylist_rating->>'overall')::smallint, 0)
      )
      ON CONFLICT (customer_id, professional_id) WHERE professional_id IS NOT NULL
      DO UPDATE SET
        rating = EXCLUDED.rating,
        service_quality = COALESCE(EXCLUDED.service_quality, public.stylist_reviews.service_quality),
        communication = COALESCE(EXCLUDED.communication, public.stylist_reviews.communication),
        hygiene = COALESCE(EXCLUDED.hygiene, public.stylist_reviews.hygiene),
        professional_behaviour = COALESCE(EXCLUDED.professional_behaviour, public.stylist_reviews.professional_behaviour),
        overall_satisfaction = COALESCE(EXCLUDED.overall_satisfaction, public.stylist_reviews.overall_satisfaction),
        updated_at = now();
    END IF;
  END IF;

  -- Reward issuance (ONLY for first-ever lifetime review for (customer_id, shop_id))
  SELECT * INTO v_settings FROM public.wallet_settings WHERE id = 1;
  SELECT * INTO v_rule FROM public.reward_earning_rules WHERE rule_key = 'first_verified_review';
  SELECT * INTO v_policy FROM public.reward_policy_versions WHERE is_active = true ORDER BY version_number DESC LIMIT 1;

  IF NOT v_is_update AND COALESCE(v_settings.feedback_rewards_enabled, false) AND COALESCE(v_rule.enabled, false) AND v_rule.reward_credits > 0 THEN
    -- Check daily & monthly caps
    SELECT COUNT(*)::integer INTO v_daily_count
    FROM public.review_reward_claims
    WHERE customer_id = v_customer_id AND created_at >= date_trunc('day', now()) AND status IN ('pending_verification', 'issued', 'held');

    SELECT COUNT(*)::integer INTO v_monthly_count
    FROM public.review_reward_claims
    WHERE customer_id = v_customer_id AND created_at >= date_trunc('month', now()) AND status IN ('pending_verification', 'issued', 'held');

    IF v_daily_count < v_rule.max_per_account_daily AND v_monthly_count < v_rule.max_per_account_monthly THEN
      v_credits := v_rule.reward_credits;
      v_paise := ROUND((v_credits::numeric / GREATEST(COALESCE(v_policy.credits_per_inr, 10), 1)) * 100)::integer;
      v_reward_status := CASE WHEN v_rule.holding_hours > 0 THEN 'pending_verification' ELSE 'issued' END;

      INSERT INTO public.review_reward_claims (
        review_id, customer_id, shop_id, reward_type, credits_awarded, inr_value_paise,
        policy_version_id, status, idempotency_key,
        hold_until, issued_at
      ) VALUES (
        v_review_id, v_customer_id, p_shop_id, 'first_verified_review', v_credits, v_paise,
        v_policy.id, v_reward_status,
        COALESCE(NULLIF(p_idempotency_key, ''), 'review_reward:' || v_customer_id::text || ':' || p_shop_id::text),
        CASE WHEN v_rule.holding_hours > 0 THEN now() + make_interval(hours => v_rule.holding_hours) ELSE NULL END,
        CASE WHEN v_rule.holding_hours = 0 THEN now() ELSE NULL END
      )
      ON CONFLICT (customer_id, shop_id, reward_type) DO NOTHING
      RETURNING id INTO v_claim_id;

      IF v_claim_id IS NOT NULL AND v_reward_status = 'issued' THEN
        INSERT INTO public.customer_wallets (customer_id, environment)
        VALUES (v_customer_id, 'live')
        ON CONFLICT (customer_id, environment) DO NOTHING;

        SELECT id INTO v_wallet_id FROM public.customer_wallets WHERE customer_id = v_customer_id AND environment = 'live' FOR UPDATE;

        INSERT INTO public.wallet_credit_grants (
          wallet_id, customer_id, source_type, source_ref_id,
          initial_paise, remaining_paise, credits_initial, credits_remaining,
          policy_version_id, credits_per_inr, expires_at
        ) VALUES (
          v_wallet_id, v_customer_id, 'feedback_reward', v_claim_id::text,
          v_paise, v_paise, v_credits, v_credits,
          v_policy.id, COALESCE(v_policy.credits_per_inr, 10),
          now() + make_interval(days => COALESCE(v_rule.expiry_days, 90))
        ) ON CONFLICT DO NOTHING;

        UPDATE public.customer_wallets
        SET credits_paise = credits_paise + v_paise, updated_at = now()
        WHERE id = v_wallet_id;

        INSERT INTO public.wallet_ledger_entries (
          wallet_id, customer_id, entry_type, direction, status,
          amount_paise, credits_component_paise, balance_before_paise, balance_after_paise,
          shop_id, idempotency_key, description, metadata
        )
        SELECT
          w.id, v_customer_id, 'promo_credit', 'credit', 'completed',
          v_paise, v_paise, (w.cash_paise + w.credits_paise - v_paise), (w.cash_paise + w.credits_paise),
          p_shop_id, 'ledger:feedback_reward:' || v_claim_id::text,
          'Verified feedback – ' || v_shop.name,
          jsonb_build_object('credits', v_credits, 'review_id', v_review_id, 'claim_id', v_claim_id)
        FROM public.customer_wallets w WHERE w.id = v_wallet_id
        ON CONFLICT (idempotency_key) DO NOTHING;
      END IF;
    END IF;
  ELSIF v_is_update THEN
    v_reward_status := 'already_earned_or_updated';
  END IF;

  -- Recalculate salon score asynchronously/incrementally
  PERFORM public.recalculate_salon_quality_score(p_shop_id);

  RETURN jsonb_build_object(
    'ok', true,
    'review_id', v_review_id,
    'is_update', v_is_update,
    'reward_status', v_reward_status,
    'credits_awarded', v_credits,
    'inr_value_paise', v_paise
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_reply_to_review(p_review_id UUID, p_reply TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rev public.shop_reviews%ROWTYPE;
BEGIN
  IF NOT public.account_active() THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO v_rev FROM public.shop_reviews WHERE id = p_review_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Review not found'; END IF;
  IF NOT public.is_shop_owner(v_rev.shop_id) THEN RAISE EXCEPTION 'Salon owner required'; END IF;
  IF length(trim(COALESCE(p_reply, ''))) < 2 THEN RAISE EXCEPTION 'Reply cannot be empty'; END IF;

  UPDATE public.shop_reviews
  SET owner_reply = left(trim(p_reply), 600),
      owner_replied_at = now(),
      owner_replied_by = auth.uid()
  WHERE id = p_review_id;

  RETURN jsonb_build_object('ok', true, 'review_id', p_review_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_moderate_review_v2(
  p_review_id UUID,
  p_status TEXT,
  p_reason TEXT,
  p_reverse_reward BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rev public.shop_reviews%ROWTYPE;
  v_prev TEXT;
BEGIN
  IF NOT (public.has_admin_permission('reviews.moderate') OR public.is_admin()) THEN
    RAISE EXCEPTION 'Review moderation permission required';
  END IF;
  IF p_status NOT IN ('visible', 'flagged', 'hidden') THEN
    RAISE EXCEPTION 'Invalid moderation status';
  END IF;
  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Moderation reason is required';
  END IF;

  SELECT * INTO v_rev FROM public.shop_reviews WHERE id = p_review_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Review not found'; END IF;
  v_prev := v_rev.moderation_status;

  UPDATE public.shop_reviews
  SET moderation_status = p_status,
      is_reported = (p_status = 'flagged')
  WHERE id = p_review_id;

  IF p_reverse_reward THEN
    UPDATE public.review_reward_claims
    SET status = 'reversed', reversed_at = now(), reversal_reason = left(trim(p_reason), 300)
    WHERE review_id = p_review_id AND status IN ('pending_verification', 'issued', 'held');
  END IF;

  INSERT INTO public.review_moderation_logs (review_id, moderator_id, action, previous_status, new_status, reason)
  VALUES (p_review_id, auth.uid(), 'MODERATED', v_prev, p_status, left(trim(p_reason), 500));

  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
  VALUES (auth.uid(), 'REVIEW_MODERATED_V2', 'shop_reviews', p_review_id::text, jsonb_build_object('status', p_status, 'reason', p_reason, 'reversed', p_reverse_reward));

  PERFORM public.recalculate_salon_quality_score(v_rev.shop_id);

  RETURN jsonb_build_object('ok', true, 'review_id', p_review_id, 'status', p_status);
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_salon_quality_score(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalculate_salon_quality_score(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.submit_verified_feedback(UUID, UUID, UUID, INTEGER, TEXT, JSONB, TEXT[], TEXT[], JSONB, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_verified_feedback(UUID, UUID, UUID, INTEGER, TEXT, JSONB, TEXT[], TEXT[], JSONB, TEXT, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.owner_reply_to_review(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_reply_to_review(UUID, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_moderate_review_v2(UUID, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_review_v2(UUID, TEXT, TEXT, BOOLEAN) TO authenticated;

-- ============================================================================
-- Migration: 20261217000003_trimly_scoring_and_staff_rpcs.sql
-- ============================================================================

-- Trimly Trust, Analysis & Professional Performance RPCs
-- Migration: 20261217000003_trimly_scoring_and_staff_rpcs.sql

CREATE OR REPLACE FUNCTION public.recalculate_professional_score(p_professional_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cfg public.scoring_configuration_versions%ROWTYPE;
  v_prof public.professional_profiles%ROWTYPE;
  v_review_count INTEGER := 0;
  v_star_avg NUMERIC(5,2);
  v_svc_q NUMERIC(5,2);
  v_sat NUMERIC(5,2);
  v_beh NUMERIC(5,2);
  v_hyg NUMERIC(5,2);
  v_completed_visits INTEGER := 0;
  v_unique_customers INTEGER := 0;
  v_repeat_customers INTEGER := 0;
  v_repeat_ratio NUMERIC(5,2);
  v_avg_svc NUMERIC(6,2);
  v_score NUMERIC(6,2);
  v_w JSONB;
  v_weight_sum NUMERIC := 0;
  v_weighted_sum NUMERIC := 0;
BEGIN
  SELECT * INTO v_prof FROM public.professional_profiles WHERE id = p_professional_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Professional profile not found'; END IF;

  SELECT * INTO v_cfg
  FROM public.scoring_configuration_versions
  WHERE status = 'published'
  ORDER BY version_number DESC
  LIMIT 1;
  v_w := v_cfg.staff_weights;

  SELECT
    COUNT(*)::integer,
    ROUND(AVG(rating)::numeric, 2),
    ROUND(AVG(service_quality) * 20, 2),
    ROUND(AVG(overall_satisfaction) * 20, 2),
    ROUND(AVG(professional_behaviour) * 20, 2),
    ROUND(AVG(hygiene) * 20, 2)
  INTO v_review_count, v_star_avg, v_svc_q, v_sat, v_beh, v_hyg
  FROM public.stylist_reviews
  WHERE professional_id = p_professional_id;

  WITH prof_visits AS (
    SELECT q.customer_id, q.service_started_at, q.completed_at
    FROM public.queue_entries q
    JOIN public.barbers b ON b.id = q.barber_id
    WHERE b.user_id = v_prof.user_id
      AND q.status = 'completed'
      AND q.customer_id IS NOT NULL
  ),
  cust_counts AS (
    SELECT customer_id, COUNT(*) AS cnt FROM prof_visits GROUP BY customer_id
  )
  SELECT
    (SELECT COUNT(*)::integer FROM prof_visits),
    (SELECT COUNT(*)::integer FROM cust_counts),
    (SELECT COUNT(*)::integer FROM cust_counts WHERE cnt >= 2),
    (SELECT ROUND(AVG(EXTRACT(EPOCH FROM (completed_at - service_started_at)) / 60.0)::numeric, 2)
     FROM prof_visits WHERE completed_at IS NOT NULL AND service_started_at IS NOT NULL AND completed_at >= service_started_at)
  INTO v_completed_visits, v_unique_customers, v_repeat_customers, v_avg_svc;

  IF v_unique_customers > 0 THEN
    v_repeat_ratio := ROUND((v_repeat_customers::numeric / v_unique_customers) * 100, 2);
  END IF;

  IF v_svc_q IS NULL AND v_star_avg IS NOT NULL THEN
    v_svc_q := ROUND(v_star_avg * 20, 2);
  END IF;

  IF v_svc_q IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_svc_q * COALESCE((v_w->>'service_quality')::numeric, 35);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'service_quality')::numeric, 35);
  END IF;
  IF v_sat IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_sat * COALESCE((v_w->>'overall_satisfaction')::numeric, 20);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'overall_satisfaction')::numeric, 20);
  END IF;
  IF v_beh IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_beh * COALESCE((v_w->>'behaviour')::numeric, 15);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'behaviour')::numeric, 15);
  END IF;
  IF v_hyg IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_hyg * COALESCE((v_w->>'hygiene')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'hygiene')::numeric, 10);
  END IF;
  IF v_repeat_ratio IS NOT NULL THEN
    v_weighted_sum := v_weighted_sum + v_repeat_ratio * COALESCE((v_w->>'repeat_customer_ratio')::numeric, 10);
    v_weight_sum := v_weight_sum + COALESCE((v_w->>'repeat_customer_ratio')::numeric, 10);
  END IF;

  IF v_review_count > 0 AND v_weight_sum > 0 THEN
    v_score := ROUND(v_weighted_sum / v_weight_sum, 2);
  END IF;

  INSERT INTO public.professional_performance_scores (
    professional_id, professional_score, star_average, verified_review_count,
    completed_visits, unique_customers, repeat_customers, repeat_customer_ratio,
    service_quality_pct, overall_satisfaction_pct, behaviour_pct, hygiene_pct,
    avg_service_minutes, config_version_id, calculated_at
  ) VALUES (
    p_professional_id, v_score, v_star_avg, v_review_count,
    v_completed_visits, v_unique_customers, v_repeat_customers, v_repeat_ratio,
    v_svc_q, v_sat, v_beh, v_hyg,
    v_avg_svc, v_cfg.id, now()
  )
  ON CONFLICT (professional_id) DO UPDATE SET
    professional_score = EXCLUDED.professional_score,
    star_average = EXCLUDED.star_average,
    verified_review_count = EXCLUDED.verified_review_count,
    completed_visits = EXCLUDED.completed_visits,
    unique_customers = EXCLUDED.unique_customers,
    repeat_customers = EXCLUDED.repeat_customers,
    repeat_customer_ratio = EXCLUDED.repeat_customer_ratio,
    service_quality_pct = EXCLUDED.service_quality_pct,
    overall_satisfaction_pct = EXCLUDED.overall_satisfaction_pct,
    behaviour_pct = EXCLUDED.behaviour_pct,
    hygiene_pct = EXCLUDED.hygiene_pct,
    avg_service_minutes = EXCLUDED.avg_service_minutes,
    config_version_id = EXCLUDED.config_version_id,
    calculated_at = EXCLUDED.calculated_at;

  RETURN jsonb_build_object(
    'professional_id', p_professional_id,
    'professional_score', v_score,
    'verified_review_count', v_review_count
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_request_professional_access(
  p_professional_code TEXT,
  p_shop_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_id UUID := auth.uid();
  v_prof public.professional_profiles%ROWTYPE;
  v_req_id UUID;
BEGIN
  IF v_owner_id IS NULL OR NOT public.account_active() THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  SELECT * INTO v_prof
  FROM public.professional_profiles
  WHERE upper(professional_code) = upper(trim(p_professional_code));

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No Trimly professional found with code %', p_professional_code;
  END IF;

  INSERT INTO public.professional_profile_access_requests (
    professional_id, owner_id, shop_id, status
  ) VALUES (
    v_prof.id, v_owner_id, p_shop_id, 'pending'
  )
  RETURNING id INTO v_req_id;

  RETURN jsonb_build_object(
    'ok', true,
    'request_id', v_req_id,
    'professional_id', v_prof.id,
    'professional_code', v_prof.professional_code
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_respond_profile_access(
  p_request_id UUID,
  p_decision TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_req public.professional_profile_access_requests%ROWTYPE;
  v_prof public.professional_profiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  IF p_decision NOT IN ('approved', 'rejected', 'revoked') THEN
    RAISE EXCEPTION 'Invalid decision';
  END IF;

  SELECT * INTO v_req FROM public.professional_profile_access_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found'; END IF;

  SELECT * INTO v_prof FROM public.professional_profiles WHERE id = v_req.professional_id;
  IF v_prof.user_id <> v_uid THEN
    RAISE EXCEPTION 'Only the professional can respond to this request';
  END IF;

  UPDATE public.professional_profile_access_requests
  SET status = p_decision,
      responded_at = CASE WHEN p_decision IN ('approved', 'rejected') THEN now() ELSE responded_at END,
      revoked_at = CASE WHEN p_decision = 'revoked' THEN now() ELSE revoked_at END
  WHERE id = p_request_id;

  RETURN jsonb_build_object('ok', true, 'request_id', p_request_id, 'status', p_decision);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_publish_scoring_config(
  p_salon_weights JSONB,
  p_staff_weights JSONB,
  p_bayesian_m INTEGER DEFAULT 20,
  p_period_days INTEGER DEFAULT 90
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_next_ver INTEGER;
  v_id UUID;
BEGIN
  IF NOT (public.has_admin_permission('scoring.configure') OR public.is_admin()) THEN
    RAISE EXCEPTION 'Scoring configuration permission required';
  END IF;

  SELECT COALESCE(MAX(version_number), 0) + 1 INTO v_next_ver FROM public.scoring_configuration_versions;

  UPDATE public.scoring_configuration_versions SET status = 'archived' WHERE status = 'published';

  INSERT INTO public.scoring_configuration_versions (
    version_number, status, salon_weights, staff_weights,
    bayesian_confidence_m, analysis_period_days, created_by, published_by, published_at
  ) VALUES (
    v_next_ver, 'published', p_salon_weights, p_staff_weights,
    GREATEST(1, COALESCE(p_bayesian_m, 20)),
    LEAST(365, GREATEST(7, COALESCE(p_period_days, 90))),
    auth.uid(), auth.uid(), now()
  )
  RETURNING id INTO v_id;

  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
  VALUES (auth.uid(), 'SCORING_CONFIG_PUBLISHED', 'scoring_configuration_versions', v_id::text, jsonb_build_object('version', v_next_ver));

  RETURN jsonb_build_object('ok', true, 'id', v_id, 'version_number', v_next_ver);
END;
$$;

REVOKE ALL ON FUNCTION public.recalculate_professional_score(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalculate_professional_score(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.owner_request_professional_access(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_request_professional_access(TEXT, UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.staff_respond_profile_access(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_respond_profile_access(UUID, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_publish_scoring_config(JSONB, JSONB, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_publish_scoring_config(JSONB, JSONB, INTEGER, INTEGER) TO authenticated;

-- ============================================================================
-- Migration: 20261219000001_fix_admin_role_assignment_and_rbac.sql
-- ============================================================================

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

-- ============================================================================
-- Migration: 20261219000002_rebrand_notification_titles_to_trimly.sql
-- ============================================================================

-- Rebrand active notification trigger titles from 'QuickCut' to 'Trimly'
-- Additive migration superseding public.notify_transaction() from 20261213000002_complete_platform_upgrade.sql.
-- Preserves all technical identifiers (event_key format, metadata schema, table/column names, and channel IDs).

CREATE OR REPLACE FUNCTION public.notify_transaction() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  msg TEXT;
  v_owner_id UUID;
BEGIN
  IF tg_op = 'UPDATE' AND old.status::text = new.status::text THEN RETURN new; END IF;

  IF new.customer_id IS NOT NULL THEN
    msg := CASE new.status::text
      WHEN 'waiting' THEN 'Queue ticket confirmed'
      WHEN 'called' THEN 'Your turn! Please proceed to the barber chair'
      WHEN 'in_service' THEN 'Service started'
      WHEN 'skipped' THEN 'Ticket skipped - please check with staff'
      WHEN 'cancelled' THEN 'Ticket cancelled'
      WHEN 'no_show' THEN 'Ticket closed'
      WHEN 'completed' THEN 'Service completed'
      WHEN 'paid' THEN 'Payment received'
      WHEN 'refund_pending' THEN 'Refund requested'
      WHEN 'refunded' THEN 'Refund processed'
    END;
    IF msg IS NOT NULL THEN
      INSERT INTO public.notifications(user_id, title, message, type, metadata)
        VALUES(new.customer_id, 'Trimly', msg, 'queue_update',
          jsonb_build_object('event_key', new.id::text || ':' || new.status::text,
            'screen', CASE WHEN tg_table_name = 'payment_orders' THEN 'history' ELSE 'queue' END))
        ON CONFLICT DO NOTHING;
    END IF;
  END IF;

  IF tg_table_name = 'queue_entries' THEN
    IF tg_op = 'INSERT' AND NOT new.is_walkin THEN
      SELECT owner_id INTO v_owner_id FROM public.shops WHERE id = new.shop_id;
      IF v_owner_id IS NOT NULL THEN
        INSERT INTO public.notifications(user_id, title, message, type, metadata)
          VALUES(v_owner_id, 'Trimly', 'New customer joined your queue', 'queue_update',
            jsonb_build_object('event_key', 'owner:' || new.id::text, 'screen', 'queue'))
          ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END IF;

  RETURN new;
END;
$$;

-- ============================================================================
-- Migration: 20261220000001_salon_cover_photos_and_image_settings.sql
-- ============================================================================

-- ============================================================================
-- Migration: 20261220000001_salon_cover_photos_and_image_settings.sql
-- Purpose: Dual Salon Image Management System (Salon Logo <= 10 KB + Shop Cover
--          Photo <= 50 KB; max 60 KB combined active storage per salon),
--          private 'salon-covers' bucket, independent admin moderation,
--          Super Admin image settings, storage analytics & cleanup audit log.
-- ============================================================================

-- 1. Additive columns on public.shops (preserving all existing salon logos & records)
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS logo_version INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cover_photo_url TEXT,
  ADD COLUMN IF NOT EXISTS cover_photo_path TEXT,
  ADD COLUMN IF NOT EXISTS pending_cover_photo_path TEXT,
  ADD COLUMN IF NOT EXISTS cover_photo_status TEXT NOT NULL DEFAULT 'none'
    CHECK (cover_photo_status IN ('none', 'pending', 'approved', 'rejected')),
  ADD COLUMN IF NOT EXISTS cover_photo_size_bytes INTEGER
    CHECK (cover_photo_size_bytes IS NULL OR (cover_photo_size_bytes > 0 AND cover_photo_size_bytes <= 50000)),
  ADD COLUMN IF NOT EXISTS cover_photo_width INTEGER
    CHECK (cover_photo_width IS NULL OR (cover_photo_width > 0 AND cover_photo_width <= 960)),
  ADD COLUMN IF NOT EXISTS cover_photo_height INTEGER
    CHECK (cover_photo_height IS NULL OR (cover_photo_height > 0 AND cover_photo_height <= 540)),
  ADD COLUMN IF NOT EXISTS pending_cover_photo_size_bytes INTEGER
    CHECK (pending_cover_photo_size_bytes IS NULL OR (pending_cover_photo_size_bytes > 0 AND pending_cover_photo_size_bytes <= 50000)),
  ADD COLUMN IF NOT EXISTS pending_cover_photo_width INTEGER
    CHECK (pending_cover_photo_width IS NULL OR (pending_cover_photo_width > 0 AND pending_cover_photo_width <= 960)),
  ADD COLUMN IF NOT EXISTS pending_cover_photo_height INTEGER
    CHECK (pending_cover_photo_height IS NULL OR (pending_cover_photo_height > 0 AND pending_cover_photo_height <= 540)),
  ADD COLUMN IF NOT EXISTS cover_photo_uploaded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cover_photo_uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cover_photo_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cover_photo_reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cover_photo_rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS cover_photo_version INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_shops_cover_photo_status
  ON public.shops (cover_photo_status)
  WHERE cover_photo_status IN ('pending', 'rejected');

-- 2. Private Storage Bucket: salon-covers (max 50,000 bytes, WebP/JPEG/PNG only)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'salon-covers',
      'salon-covers',
      false,
      50000,
      ARRAY['image/webp', 'image/jpeg', 'image/png']
    )
    ON CONFLICT (id) DO UPDATE SET
      public = false,
      file_size_limit = 50000,
      allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png'];

    DROP POLICY IF EXISTS "salon_covers_admin_select" ON storage.objects;
    CREATE POLICY "salon_covers_admin_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (bucket_id = 'salon-covers' AND public.is_admin());

    DROP POLICY IF EXISTS "salon_covers_owner_select" ON storage.objects;
    CREATE POLICY "salon_covers_owner_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'salon-covers'
        AND EXISTS (
          SELECT 1 FROM public.shops s
          WHERE s.id::text = (storage.foldername(name))[1]
            AND s.owner_id = auth.uid()
        )
      );

    DROP POLICY IF EXISTS "salon_covers_owner_insert" ON storage.objects;
    CREATE POLICY "salon_covers_owner_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'salon-covers'
        AND (
          public.is_admin()
          OR EXISTS (
            SELECT 1 FROM public.shops s
            WHERE s.id::text = (storage.foldername(name))[1]
              AND s.owner_id = auth.uid()
          )
        )
      );

    DROP POLICY IF EXISTS "salon_covers_admin_delete" ON storage.objects;
    CREATE POLICY "salon_covers_admin_delete" ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'salon-covers'
        AND (
          public.is_admin()
          OR (
            EXISTS (
              SELECT 1 FROM public.shops s
              WHERE s.id::text = (storage.foldername(name))[1]
                AND s.owner_id = auth.uid()
                AND COALESCE(s.cover_photo_path, '') <> name
            )
          )
        )
      );
  END IF;
END $$;

-- 3. Authorization Helper: Only Super Admin & Operations Admin can moderate salon images
CREATE OR REPLACE FUNCTION public.can_moderate_salon_images()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role = 'admin'
      AND COALESCE(p.admin_scope, '') IN ('super_admin', 'operations_admin')
  );
$$;

REVOKE ALL ON FUNCTION public.can_moderate_salon_images() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_moderate_salon_images() TO authenticated;

-- 4. Singleton Salon Image Settings Table (strict hard-limit enforcement)
CREATE TABLE IF NOT EXISTS public.salon_image_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  logo_upload_enabled BOOLEAN NOT NULL DEFAULT true,
  cover_photo_upload_enabled BOOLEAN NOT NULL DEFAULT true,
  require_logo_approval BOOLEAN NOT NULL DEFAULT true,
  require_cover_photo_approval BOOLEAN NOT NULL DEFAULT true,
  max_logo_size_bytes INTEGER NOT NULL DEFAULT 10000
    CHECK (max_logo_size_bytes > 0 AND max_logo_size_bytes <= 10000),
  max_cover_size_bytes INTEGER NOT NULL DEFAULT 50000
    CHECK (max_cover_size_bytes > 0 AND max_cover_size_bytes <= 50000),
  max_original_logo_bytes INTEGER NOT NULL DEFAULT 10485760
    CHECK (max_original_logo_bytes > 0 AND max_original_logo_bytes <= 10485760),
  max_original_cover_bytes INTEGER NOT NULL DEFAULT 15728640
    CHECK (max_original_cover_bytes > 0 AND max_original_cover_bytes <= 15728640),
  max_pending_per_type INTEGER NOT NULL DEFAULT 1
    CHECK (max_pending_per_type = 1),
  upload_cooldown_seconds INTEGER NOT NULL DEFAULT 30
    CHECK (upload_cooldown_seconds >= 0 AND upload_cooldown_seconds <= 86400),
  auto_cleanup_enabled BOOLEAN NOT NULL DEFAULT true,
  allow_replacement BOOLEAN NOT NULL DEFAULT true,
  storage_alert_thresholds JSONB NOT NULL DEFAULT '[50, 75, 90, 95]'::jsonb,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.salon_image_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.salon_image_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "salon_image_settings_select" ON public.salon_image_settings;
CREATE POLICY "salon_image_settings_select" ON public.salon_image_settings
  FOR SELECT TO authenticated
  USING (true);

-- 5. Storage Cleanup Audit History Table
CREATE TABLE IF NOT EXISTS public.salon_image_cleanup_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  triggered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  bucket_name TEXT NOT NULL CHECK (bucket_name IN ('salon-logos', 'salon-covers', 'both')),
  files_removed INTEGER NOT NULL DEFAULT 0 CHECK (files_removed >= 0),
  bytes_reclaimed INTEGER NOT NULL DEFAULT 0 CHECK (bytes_reclaimed >= 0),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'partial', 'failed')),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.salon_image_cleanup_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "salon_image_cleanup_logs_admin_select" ON public.salon_image_cleanup_logs;
CREATE POLICY "salon_image_cleanup_logs_admin_select" ON public.salon_image_cleanup_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- 6. Trigger to protect cover photo moderation fields from direct client edits
CREATE OR REPLACE FUNCTION public.fn_protect_shop_cover_photo_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (
    OLD.cover_photo_status IS DISTINCT FROM NEW.cover_photo_status
    OR OLD.cover_photo_path IS DISTINCT FROM NEW.cover_photo_path
    OR OLD.cover_photo_url IS DISTINCT FROM NEW.cover_photo_url
    OR OLD.cover_photo_reviewed_by IS DISTINCT FROM NEW.cover_photo_reviewed_by
    OR OLD.cover_photo_reviewed_at IS DISTINCT FROM NEW.cover_photo_reviewed_at
    OR OLD.cover_photo_rejection_reason IS DISTINCT FROM NEW.cover_photo_rejection_reason
    OR OLD.cover_photo_version IS DISTINCT FROM NEW.cover_photo_version
  ) THEN
    IF NOT (
      public.can_moderate_salon_images()
      OR COALESCE(current_setting('trimly.cover_rpc_bypass', true), '') = 'on'
    ) THEN
      RAISE EXCEPTION 'Unauthorized: Shop cover photo moderation fields can only be updated through verified server operations.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_shop_cover_photo_fields ON public.shops;
CREATE TRIGGER trg_protect_shop_cover_photo_fields
  BEFORE UPDATE ON public.shops
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_protect_shop_cover_photo_fields();

-- 7. Owner RPC: Submit or Replace Pending Shop Cover Photo
CREATE OR REPLACE FUNCTION public.owner_submit_salon_cover_photo(
  p_shop_id UUID,
  p_pending_path TEXT,
  p_size_bytes INTEGER,
  p_width INTEGER,
  p_height INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_settings public.salon_image_settings%ROWTYPE;
  v_old_pending TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_settings FROM public.salon_image_settings WHERE id = 1;
  IF FOUND AND NOT v_settings.cover_photo_upload_enabled AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Shop cover photo uploads are currently disabled by platform administrators.';
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only the salon owner can upload a shop cover photo.';
  END IF;

  IF v_shop.cover_photo_path IS NOT NULL AND FOUND AND NOT v_settings.allow_replacement AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Image replacement is currently restricted by platform administrators.';
  END IF;

  IF p_pending_path IS NULL OR length(trim(p_pending_path)) = 0 THEN
    RAISE EXCEPTION 'Cover photo storage path is required.';
  END IF;

  IF p_size_bytes IS NULL OR p_size_bytes <= 0 OR p_size_bytes > LEAST(COALESCE(v_settings.max_cover_size_bytes, 50000), 50000) THEN
    RAISE EXCEPTION 'Cover photo file size must be between 1 and % bytes.', LEAST(COALESCE(v_settings.max_cover_size_bytes, 50000), 50000);
  END IF;

  IF p_width IS NULL OR p_height IS NULL OR p_width <= 0 OR p_height <= 0 OR p_width > 960 OR p_height > 540 THEN
    RAISE EXCEPTION 'Cover photo dimensions must be at most 960x540 pixels.';
  END IF;

  v_old_pending := v_shop.pending_cover_photo_path;

  PERFORM set_config('trimly.cover_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET pending_cover_photo_path = trim(p_pending_path),
      pending_cover_photo_size_bytes = p_size_bytes,
      pending_cover_photo_width = p_width,
      pending_cover_photo_height = p_height,
      cover_photo_status = 'pending',
      cover_photo_uploaded_by = v_uid,
      cover_photo_uploaded_at = now(),
      cover_photo_rejection_reason = NULL,
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.cover_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_COVER_PHOTO_SUBMITTED',
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'pending_cover_photo_path', trim(p_pending_path),
      'size_bytes', p_size_bytes,
      'width', p_width,
      'height', p_height
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'cover_photo_status', 'pending',
    'old_pending_path', v_old_pending
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_submit_salon_cover_photo(UUID, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_submit_salon_cover_photo(UUID, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

-- 8. Owner RPC: Remove Shop Cover Photo (never affects salon logo)
CREATE OR REPLACE FUNCTION public.owner_remove_salon_cover_photo(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only the salon owner can remove this shop cover photo.';
  END IF;

  PERFORM set_config('trimly.cover_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET cover_photo_path = NULL,
      cover_photo_url = NULL,
      pending_cover_photo_path = NULL,
      cover_photo_status = 'none',
      cover_photo_size_bytes = NULL,
      cover_photo_width = NULL,
      cover_photo_height = NULL,
      pending_cover_photo_size_bytes = NULL,
      pending_cover_photo_width = NULL,
      pending_cover_photo_height = NULL,
      cover_photo_rejection_reason = NULL,
      cover_photo_uploaded_at = now(),
      cover_photo_version = COALESCE(cover_photo_version, 0) + 1,
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.cover_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_COVER_PHOTO_REMOVED',
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'removed_cover_photo_path', v_shop.cover_photo_path,
      'removed_pending_path', v_shop.pending_cover_photo_path
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'removed_cover_photo_path', v_shop.cover_photo_path,
    'removed_pending_path', v_shop.pending_cover_photo_path
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_remove_salon_cover_photo(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_remove_salon_cover_photo(UUID) TO authenticated;

-- 9. Admin RPC: Independently Approve, Reject, or Remove Shop Cover Photo
CREATE OR REPLACE FUNCTION public.admin_moderate_salon_cover_photo(
  p_shop_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL,
  p_approved_public_or_signed_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_decision TEXT := lower(trim(COALESCE(p_decision, '')));
  v_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
  v_old_cover_path TEXT;
  v_old_pending_path TEXT;
  v_notify_title TEXT;
  v_notify_msg TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only Super Admin or Operations Admin can moderate shop cover photos.';
  END IF;

  IF v_decision NOT IN ('approve', 'reject', 'remove', 'request_replacement') THEN
    RAISE EXCEPTION 'Invalid moderation decision: %', p_decision;
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  v_old_cover_path := v_shop.cover_photo_path;
  v_old_pending_path := v_shop.pending_cover_photo_path;

  PERFORM set_config('trimly.cover_rpc_bypass', 'on', true);

  IF v_decision = 'approve' THEN
    IF v_shop.pending_cover_photo_path IS NULL THEN
      RAISE EXCEPTION 'No pending shop cover photo found to approve.';
    END IF;

    UPDATE public.shops
    SET cover_photo_path = v_shop.pending_cover_photo_path,
        cover_photo_url = COALESCE(NULLIF(trim(COALESCE(p_approved_public_or_signed_url, '')), ''), cover_photo_url),
        cover_photo_size_bytes = COALESCE(v_shop.pending_cover_photo_size_bytes, cover_photo_size_bytes),
        cover_photo_width = COALESCE(v_shop.pending_cover_photo_width, cover_photo_width),
        cover_photo_height = COALESCE(v_shop.pending_cover_photo_height, cover_photo_height),
        pending_cover_photo_path = NULL,
        pending_cover_photo_size_bytes = NULL,
        pending_cover_photo_width = NULL,
        pending_cover_photo_height = NULL,
        cover_photo_status = 'approved',
        cover_photo_reviewed_by = v_uid,
        cover_photo_reviewed_at = now(),
        cover_photo_rejection_reason = NULL,
        cover_photo_version = COALESCE(cover_photo_version, 0) + 1,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Shop Cover Photo Approved';
    v_notify_msg := format('Your shop cover photo for %s has been approved and is now live on Trimly.', v_shop.name);
  ELSIF v_decision = 'reject' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'A rejection reason is required.';
    END IF;

    UPDATE public.shops
    SET pending_cover_photo_path = NULL,
        pending_cover_photo_size_bytes = NULL,
        pending_cover_photo_width = NULL,
        pending_cover_photo_height = NULL,
        cover_photo_status = CASE WHEN v_shop.cover_photo_path IS NOT NULL THEN 'approved' ELSE 'rejected' END,
        cover_photo_reviewed_by = v_uid,
        cover_photo_reviewed_at = now(),
        cover_photo_rejection_reason = v_reason,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Shop Cover Photo Rejected';
    v_notify_msg := format('Your shop cover photo for %s was rejected: %s', v_shop.name, v_reason);
  ELSIF v_decision = 'request_replacement' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'Please provide a reason for requesting a replacement.';
    END IF;

    UPDATE public.shops
    SET cover_photo_rejection_reason = v_reason,
        cover_photo_reviewed_by = v_uid,
        cover_photo_reviewed_at = now(),
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Replacement Shop Photo Requested';
    v_notify_msg := format('Trimly requested a replacement cover photo for %s: %s', v_shop.name, v_reason);
  ELSE
    UPDATE public.shops
    SET cover_photo_path = NULL,
        cover_photo_url = NULL,
        pending_cover_photo_path = NULL,
        cover_photo_size_bytes = NULL,
        cover_photo_width = NULL,
        cover_photo_height = NULL,
        pending_cover_photo_size_bytes = NULL,
        pending_cover_photo_width = NULL,
        pending_cover_photo_height = NULL,
        cover_photo_status = 'rejected',
        cover_photo_reviewed_by = v_uid,
        cover_photo_reviewed_at = now(),
        cover_photo_rejection_reason = COALESCE(v_reason, 'Removed by administrator'),
        cover_photo_version = COALESCE(cover_photo_version, 0) + 1,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Shop Cover Photo Removed';
    v_notify_msg := format('The shop cover photo for %s was removed by an administrator: %s', v_shop.name, COALESCE(v_reason, 'Policy violation'));
  END IF;

  PERFORM set_config('trimly.cover_rpc_bypass', 'off', true);

  INSERT INTO public.notifications (user_id, title, message, type, metadata)
  VALUES (
    v_shop.owner_id,
    v_notify_title,
    v_notify_msg,
    'salon_cover_moderation',
    jsonb_build_object('shop_id', p_shop_id, 'decision', v_decision, 'reason', v_reason)
  );

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    CASE
      WHEN v_decision = 'approve' THEN 'SALON_COVER_PHOTO_APPROVED'
      WHEN v_decision = 'reject' THEN 'SALON_COVER_PHOTO_REJECTED'
      WHEN v_decision = 'request_replacement' THEN 'SALON_COVER_PHOTO_REPLACEMENT_REQUESTED'
      ELSE 'SALON_COVER_PHOTO_ADMIN_REMOVED'
    END,
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'decision', v_decision,
      'reason', v_reason,
      'old_cover_photo_path', v_old_cover_path,
      'old_pending_path', v_old_pending_path
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'decision', v_decision,
    'delete_paths', CASE
      WHEN v_decision = 'approve' AND v_old_cover_path IS NOT NULL AND v_old_cover_path <> v_old_pending_path THEN jsonb_build_array(v_old_cover_path)
      WHEN v_decision = 'reject' AND v_old_pending_path IS NOT NULL THEN jsonb_build_array(v_old_pending_path)
      WHEN v_decision = 'remove' THEN COALESCE((
        SELECT jsonb_agg(p) FROM (VALUES (v_old_cover_path), (v_old_pending_path)) AS t(p) WHERE p IS NOT NULL
      ), '[]'::jsonb)
      ELSE '[]'::jsonb
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_salon_cover_photo(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_salon_cover_photo(UUID, TEXT, TEXT, TEXT) TO authenticated;

-- 10. Harden admin_moderate_salon_logo to enforce can_moderate_salon_images() and bump logo_version
CREATE OR REPLACE FUNCTION public.admin_moderate_salon_logo(
  p_shop_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL,
  p_approved_public_or_signed_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_decision TEXT := lower(trim(COALESCE(p_decision, '')));
  v_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
  v_old_logo_path TEXT;
  v_old_pending_path TEXT;
  v_notify_title TEXT;
  v_notify_msg TEXT;
BEGIN
  IF v_uid IS NULL OR NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only Super Admin or Operations Admin can moderate salon logos.';
  END IF;

  IF v_decision NOT IN ('approve', 'reject', 'remove', 'request_replacement') THEN
    RAISE EXCEPTION 'Invalid moderation decision: %', p_decision;
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  v_old_logo_path := v_shop.logo_path;
  v_old_pending_path := v_shop.pending_logo_path;

  PERFORM set_config('trimly.logo_rpc_bypass', 'on', true);

  IF v_decision = 'approve' THEN
    IF v_shop.pending_logo_path IS NULL THEN
      RAISE EXCEPTION 'No pending logo found to approve.';
    END IF;

    UPDATE public.shops
    SET logo_path = v_shop.pending_logo_path,
        logo_url = COALESCE(NULLIF(trim(COALESCE(p_approved_public_or_signed_url, '')), ''), logo_url),
        logo_size_bytes = COALESCE(v_shop.pending_logo_size_bytes, logo_size_bytes),
        logo_width = COALESCE(v_shop.pending_logo_width, logo_width),
        logo_height = COALESCE(v_shop.pending_logo_height, logo_height),
        pending_logo_path = NULL,
        pending_logo_size_bytes = NULL,
        pending_logo_width = NULL,
        pending_logo_height = NULL,
        logo_status = 'approved',
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        logo_rejection_reason = NULL,
        logo_version = COALESCE(logo_version, 0) + 1,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Salon Logo Approved';
    v_notify_msg := format('Your logo for %s has been approved and is now live on Trimly.', v_shop.name);
  ELSIF v_decision = 'reject' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'A rejection reason is required.';
    END IF;

    UPDATE public.shops
    SET pending_logo_path = NULL,
        pending_logo_size_bytes = NULL,
        pending_logo_width = NULL,
        pending_logo_height = NULL,
        logo_status = CASE WHEN v_shop.logo_path IS NOT NULL THEN 'approved' ELSE 'rejected' END,
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        logo_rejection_reason = v_reason,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Salon Logo Rejected';
    v_notify_msg := format('Your logo submission for %s was rejected: %s', v_shop.name, v_reason);
  ELSIF v_decision = 'request_replacement' THEN
    IF v_reason IS NULL THEN
      RAISE EXCEPTION 'Please provide a reason for requesting a replacement.';
    END IF;

    UPDATE public.shops
    SET logo_rejection_reason = v_reason,
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Replacement Salon Logo Requested';
    v_notify_msg := format('Trimly requested a replacement logo for %s: %s', v_shop.name, v_reason);
  ELSE
    UPDATE public.shops
    SET logo_path = NULL,
        logo_url = NULL,
        pending_logo_path = NULL,
        logo_size_bytes = NULL,
        logo_width = NULL,
        logo_height = NULL,
        pending_logo_size_bytes = NULL,
        pending_logo_width = NULL,
        pending_logo_height = NULL,
        logo_status = 'rejected',
        logo_reviewed_by = v_uid,
        logo_reviewed_at = now(),
        logo_rejection_reason = COALESCE(v_reason, 'Removed by administrator'),
        logo_version = COALESCE(logo_version, 0) + 1,
        updated_at = now()
    WHERE id = p_shop_id;

    v_notify_title := 'Salon Logo Removed';
    v_notify_msg := format('The logo for %s was removed by an administrator: %s', v_shop.name, COALESCE(v_reason, 'Policy violation'));
  END IF;

  PERFORM set_config('trimly.logo_rpc_bypass', 'off', true);

  INSERT INTO public.notifications (user_id, title, message, type, metadata)
  VALUES (
    v_shop.owner_id,
    v_notify_title,
    v_notify_msg,
    'salon_logo_moderation',
    jsonb_build_object('shop_id', p_shop_id, 'decision', v_decision, 'reason', v_reason)
  );

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    CASE
      WHEN v_decision = 'approve' THEN 'SALON_LOGO_APPROVED'
      WHEN v_decision = 'reject' THEN 'SALON_LOGO_REJECTED'
      WHEN v_decision = 'request_replacement' THEN 'SALON_LOGO_REPLACEMENT_REQUESTED'
      ELSE 'SALON_LOGO_ADMIN_REMOVED'
    END,
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'decision', v_decision,
      'reason', v_reason,
      'old_logo_path', v_old_logo_path,
      'old_pending_path', v_old_pending_path
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'decision', v_decision,
    'delete_paths', CASE
      WHEN v_decision = 'approve' AND v_old_logo_path IS NOT NULL AND v_old_logo_path <> v_old_pending_path THEN jsonb_build_array(v_old_logo_path)
      WHEN v_decision = 'reject' AND v_old_pending_path IS NOT NULL THEN jsonb_build_array(v_old_pending_path)
      WHEN v_decision = 'remove' THEN COALESCE((
        SELECT jsonb_agg(p) FROM (VALUES (v_old_logo_path), (v_old_pending_path)) AS t(p) WHERE p IS NOT NULL
      ), '[]'::jsonb)
      ELSE '[]'::jsonb
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_moderate_salon_logo(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_moderate_salon_logo(UUID, TEXT, TEXT, TEXT) TO authenticated;

-- 11. Admin RPC: Real Storage Analytics (from public.shops & cleanup logs)
CREATE OR REPLACE FUNCTION public.admin_get_salon_image_storage_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_stats JSONB;
  v_cleanup JSONB;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Administrator access required.';
  END IF;

  SELECT jsonb_build_object(
    'total_salons', COUNT(*),
    'salons_with_logo', COUNT(*) FILTER (WHERE logo_path IS NOT NULL),
    'salons_without_logo', COUNT(*) FILTER (WHERE logo_path IS NULL),
    'salons_with_cover', COUNT(*) FILTER (WHERE cover_photo_path IS NOT NULL),
    'salons_without_cover', COUNT(*) FILTER (WHERE cover_photo_path IS NULL),
    'pending_logos', COUNT(*) FILTER (WHERE logo_status = 'pending' OR pending_logo_path IS NOT NULL),
    'pending_covers', COUNT(*) FILTER (WHERE cover_photo_status = 'pending' OR pending_cover_photo_path IS NOT NULL),
    'total_logo_bytes', COALESCE(SUM(logo_size_bytes) FILTER (WHERE logo_path IS NOT NULL), 0),
    'total_cover_bytes', COALESCE(SUM(cover_photo_size_bytes) FILTER (WHERE cover_photo_path IS NOT NULL), 0),
    'pending_logo_bytes', COALESCE(SUM(pending_logo_size_bytes) FILTER (WHERE pending_logo_path IS NOT NULL), 0),
    'pending_cover_bytes', COALESCE(SUM(pending_cover_photo_size_bytes) FILTER (WHERE pending_cover_photo_path IS NOT NULL), 0),
    'avg_logo_bytes', COALESCE(ROUND(AVG(logo_size_bytes) FILTER (WHERE logo_path IS NOT NULL)), 0),
    'avg_cover_bytes', COALESCE(ROUND(AVG(cover_photo_size_bytes) FILTER (WHERE cover_photo_path IS NOT NULL)), 0)
  ) INTO v_stats
  FROM public.shops;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_cleanup
  FROM (
    SELECT id, bucket_name, files_removed, bytes_reclaimed, status, created_at
    FROM public.salon_image_cleanup_logs
    ORDER BY created_at DESC
    LIMIT 10
  ) t;

  RETURN v_stats || jsonb_build_object(
    'total_managed_bytes',
      COALESCE((v_stats->>'total_logo_bytes')::bigint, 0) +
      COALESCE((v_stats->>'total_cover_bytes')::bigint, 0) +
      COALESCE((v_stats->>'pending_logo_bytes')::bigint, 0) +
      COALESCE((v_stats->>'pending_cover_bytes')::bigint, 0),
    'cleanup_history', v_cleanup
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_salon_image_storage_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_salon_image_storage_stats() TO authenticated;

-- 12. Super Admin RPC: Update Salon Image Settings (never exceeding hard limits)
CREATE OR REPLACE FUNCTION public.admin_update_salon_image_settings(
  p_logo_upload_enabled BOOLEAN,
  p_cover_photo_upload_enabled BOOLEAN,
  p_require_logo_approval BOOLEAN,
  p_require_cover_photo_approval BOOLEAN,
  p_max_logo_size_bytes INTEGER,
  p_max_cover_size_bytes INTEGER,
  p_max_original_logo_bytes INTEGER,
  p_max_original_cover_bytes INTEGER,
  p_upload_cooldown_seconds INTEGER,
  p_auto_cleanup_enabled BOOLEAN,
  p_allow_replacement BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_super BOOLEAN;
  v_row public.salon_image_settings%ROWTYPE;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_uid AND role = 'admin' AND admin_scope = 'super_admin'
  ) INTO v_is_super;

  IF NOT v_is_super THEN
    RAISE EXCEPTION 'Only Super Admin can update salon image settings.';
  END IF;

  IF p_max_logo_size_bytes < 1024 OR p_max_logo_size_bytes > 10000 THEN
    RAISE EXCEPTION 'Maximum logo size must be between 1,024 and 10,000 bytes.';
  END IF;
  IF p_max_cover_size_bytes < 5120 OR p_max_cover_size_bytes > 50000 THEN
    RAISE EXCEPTION 'Maximum cover photo size must be between 5,120 and 50,000 bytes.';
  END IF;

  UPDATE public.salon_image_settings
  SET logo_upload_enabled = COALESCE(p_logo_upload_enabled, logo_upload_enabled),
      cover_photo_upload_enabled = COALESCE(p_cover_photo_upload_enabled, cover_photo_upload_enabled),
      require_logo_approval = COALESCE(p_require_logo_approval, require_logo_approval),
      require_cover_photo_approval = COALESCE(p_require_cover_photo_approval, require_cover_photo_approval),
      max_logo_size_bytes = p_max_logo_size_bytes,
      max_cover_size_bytes = p_max_cover_size_bytes,
      max_original_logo_bytes = LEAST(GREATEST(p_max_original_logo_bytes, 102400), 10485760),
      max_original_cover_bytes = LEAST(GREATEST(p_max_original_cover_bytes, 204800), 15728640),
      upload_cooldown_seconds = LEAST(GREATEST(p_upload_cooldown_seconds, 0), 86400),
      auto_cleanup_enabled = COALESCE(p_auto_cleanup_enabled, auto_cleanup_enabled),
      allow_replacement = COALESCE(p_allow_replacement, allow_replacement),
      updated_by = v_uid,
      updated_at = now()
  WHERE id = 1
  RETURNING * INTO v_row;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_IMAGE_SETTINGS_UPDATED',
    'salon_image_settings',
    '1',
    to_jsonb(v_row)
  );

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_salon_image_settings(BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_salon_image_settings(BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) TO authenticated;

-- ============================================================================
-- Migration: 20261220000002_fix_salon_image_submit_found_and_rpcs.sql
-- ============================================================================

-- ============================================================================
-- Migration: 20261220000002_fix_salon_image_submit_found_and_rpcs.sql
-- Purpose: Corrective additive migration fixing PL/pgSQL FOUND overwrite bug
--          in owner_submit_salon_cover_photo and aligning owner_submit_salon_logo
--          with salon_image_settings enforcement and can_moderate_salon_images().
-- ============================================================================

CREATE OR REPLACE FUNCTION public.owner_submit_salon_cover_photo(
  p_shop_id UUID,
  p_pending_path TEXT,
  p_size_bytes INTEGER,
  p_width INTEGER,
  p_height INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_settings public.salon_image_settings%ROWTYPE;
  v_has_settings BOOLEAN := false;
  v_max_bytes INTEGER := 50000;
  v_old_pending TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_settings FROM public.salon_image_settings WHERE id = 1;
  v_has_settings := FOUND;

  IF v_has_settings AND NOT v_settings.cover_photo_upload_enabled AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Shop cover photo uploads are currently disabled by platform administrators.';
  END IF;

  IF v_has_settings THEN
    v_max_bytes := LEAST(COALESCE(v_settings.max_cover_size_bytes, 50000), 50000);
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only the salon owner can upload a shop cover photo.';
  END IF;

  IF v_shop.cover_photo_path IS NOT NULL AND v_has_settings AND NOT v_settings.allow_replacement AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Image replacement is currently restricted by platform administrators.';
  END IF;

  IF p_pending_path IS NULL OR length(trim(p_pending_path)) = 0 THEN
    RAISE EXCEPTION 'Cover photo storage path is required.';
  END IF;

  IF p_size_bytes IS NULL OR p_size_bytes <= 0 OR p_size_bytes > v_max_bytes THEN
    RAISE EXCEPTION 'Cover photo file size must be between 1 and % bytes.', v_max_bytes;
  END IF;

  IF p_width IS NULL OR p_height IS NULL OR p_width <= 0 OR p_height <= 0 OR p_width > 960 OR p_height > 540 THEN
    RAISE EXCEPTION 'Cover photo dimensions must be at most 960x540 pixels.';
  END IF;

  v_old_pending := v_shop.pending_cover_photo_path;

  PERFORM set_config('trimly.cover_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET pending_cover_photo_path = trim(p_pending_path),
      pending_cover_photo_size_bytes = p_size_bytes,
      pending_cover_photo_width = p_width,
      pending_cover_photo_height = p_height,
      cover_photo_status = 'pending',
      cover_photo_uploaded_by = v_uid,
      cover_photo_uploaded_at = now(),
      cover_photo_rejection_reason = NULL,
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.cover_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_COVER_PHOTO_SUBMITTED',
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'pending_cover_photo_path', trim(p_pending_path),
      'size_bytes', p_size_bytes,
      'width', p_width,
      'height', p_height
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'cover_photo_status', 'pending',
    'old_pending_path', v_old_pending
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_submit_salon_cover_photo(UUID, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_submit_salon_cover_photo(UUID, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.owner_submit_salon_logo(
  p_shop_id UUID,
  p_pending_path TEXT,
  p_size_bytes INTEGER,
  p_width INTEGER,
  p_height INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop public.shops%ROWTYPE;
  v_settings public.salon_image_settings%ROWTYPE;
  v_has_settings BOOLEAN := false;
  v_max_bytes INTEGER := 10000;
  v_old_pending TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_settings FROM public.salon_image_settings WHERE id = 1;
  v_has_settings := FOUND;

  IF v_has_settings AND NOT v_settings.logo_upload_enabled AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Salon logo uploads are currently disabled by platform administrators.';
  END IF;

  IF v_has_settings THEN
    v_max_bytes := LEAST(COALESCE(v_settings.max_logo_size_bytes, 10000), 10000);
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Salon not found.';
  END IF;

  IF v_shop.owner_id <> v_uid AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Only the salon owner can upload a salon logo.';
  END IF;

  IF v_shop.logo_path IS NOT NULL AND v_has_settings AND NOT v_settings.allow_replacement AND NOT public.can_moderate_salon_images() THEN
    RAISE EXCEPTION 'Image replacement is currently restricted by platform administrators.';
  END IF;

  IF p_pending_path IS NULL OR length(trim(p_pending_path)) = 0 THEN
    RAISE EXCEPTION 'Logo storage path is required.';
  END IF;

  IF p_size_bytes IS NULL OR p_size_bytes <= 0 OR p_size_bytes > v_max_bytes THEN
    RAISE EXCEPTION 'Logo file size must be between 1 and % bytes.', v_max_bytes;
  END IF;

  IF p_width IS NULL OR p_height IS NULL OR p_width <= 0 OR p_height <= 0 OR p_width > 256 OR p_height > 256 THEN
    RAISE EXCEPTION 'Logo dimensions must be at most 256x256 pixels.';
  END IF;

  v_old_pending := v_shop.pending_logo_path;

  PERFORM set_config('trimly.logo_rpc_bypass', 'on', true);
  UPDATE public.shops
  SET pending_logo_path = trim(p_pending_path),
      pending_logo_size_bytes = p_size_bytes,
      pending_logo_width = p_width,
      pending_logo_height = p_height,
      logo_status = 'pending',
      logo_uploaded_by = v_uid,
      logo_updated_at = now(),
      logo_rejection_reason = NULL,
      updated_at = now()
  WHERE id = p_shop_id;
  PERFORM set_config('trimly.logo_rpc_bypass', 'off', true);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_uid,
    'SALON_LOGO_SUBMITTED',
    'shops',
    p_shop_id::text,
    jsonb_build_object(
      'pending_logo_path', trim(p_pending_path),
      'size_bytes', p_size_bytes,
      'width', p_width,
      'height', p_height
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'logo_status', 'pending',
    'old_pending_path', v_old_pending
  );
END;
$$;

REVOKE ALL ON FUNCTION public.owner_submit_salon_logo(UUID, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_submit_salon_logo(UUID, TEXT, INTEGER, INTEGER, INTEGER) TO authenticated;

-- ============================================================================
-- Migration: 20261220000003_fix_wallet_admin_authorization.sql
-- ============================================================================

-- ============================================================================
-- Migration: 20261220000003_fix_wallet_admin_authorization.sql
-- Purpose: Permanently fix `relation "public.admin_users" does not exist` across
--          all 8 wallet management RPCs by switching to Trimly's real
--          administrator authorization architecture (`public.profiles` with
--          role='admin', account_state='active', admin_scope, plus centralized
--          `public.admin_role_permissions` & `public.has_admin_permission()`).
-- Safety:  Additive & non-destructive. Does NOT create a duplicate admin_users
--          table, does NOT alter balances/ledger/grants, does NOT disable RLS,
--          and preserves exact RPC signatures and dual-control invariants.
-- ============================================================================

-- 1. Helper: returns normalized admin_scope ONLY for active admins (NULL otherwise)
CREATE OR REPLACE FUNCTION public.get_active_admin_scope()
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role TEXT;
  v_scope TEXT;
  v_state TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT role::text, admin_scope, account_state
  INTO v_role, v_scope, v_state
  FROM public.profiles
  WHERE id = auth.uid();

  IF v_role IS DISTINCT FROM 'admin' OR v_state IS DISTINCT FROM 'active' THEN
    RETURN NULL;
  END IF;

  IF v_scope IN ('verification_admin', 'regional_manager') THEN
    RETURN 'operations_admin';
  END IF;

  RETURN v_scope;
END;
$$;

REVOKE ALL ON FUNCTION public.get_active_admin_scope() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_active_admin_scope() TO authenticated;

-- 2. Seed granular wallet permissions (strict least-privilege across 6 admin roles)
--    operations_admin & account_admin receive ZERO wallet financial permissions.
INSERT INTO public.admin_role_permissions (admin_scope, permission)
VALUES
  -- Super Admin: full authorized wallet management
  ('super_admin', 'wallet.overview'),
  ('super_admin', 'wallet.directory'),
  ('super_admin', 'wallet.transactions'),
  ('super_admin', 'wallet.restrict'),
  ('super_admin', 'wallet.promo_issue'),
  ('super_admin', 'wallet.adjust_request'),
  ('super_admin', 'wallet.adjust_approve'),
  ('super_admin', 'wallet.settings'),
  ('super_admin', 'wallet.reconcile'),
  -- Finance Admin: authorized financial ops, restrictions & dual-control adjustment requests
  ('finance_admin', 'wallet.overview'),
  ('finance_admin', 'wallet.directory'),
  ('finance_admin', 'wallet.transactions'),
  ('finance_admin', 'wallet.restrict'),
  ('finance_admin', 'wallet.adjust_request'),
  ('finance_admin', 'wallet.reconcile'),
  -- Support Admin: limited transaction lookup for customer support
  ('support_admin', 'wallet.transactions'),
  -- Analytics Admin: read-only aggregated financial overview
  ('analytics_admin', 'wallet.overview')
ON CONFLICT (admin_scope, permission) DO NOTHING;

-- 3. Fix all 8 wallet RPC functions (exact signatures preserved)

-- 3.1 refund_wallet_booking_fee
CREATE OR REPLACE FUNCTION public.refund_wallet_booking_fee(
  p_booking_type TEXT,
  p_booking_id UUID,
  p_reason TEXT DEFAULT 'Booking cancelled',
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_orig public.wallet_ledger_entries%ROWTYPE;
  v_wallet public.customer_wallets%ROWTYPE;
  v_idem TEXT;
  v_before INTEGER;
  v_after INTEGER;
  v_refund_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_orig
  FROM public.wallet_ledger_entries
  WHERE related_booking_type = p_booking_type
    AND related_booking_id = p_booking_id
    AND entry_type = 'booking_fee_debit'
    AND status = 'completed'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'reason', 'No wallet fee debit found for booking');
  END IF;

  IF v_orig.customer_id <> v_uid AND NOT public.has_admin_permission('refunds.process') THEN
    RAISE EXCEPTION 'Unauthorized refund request';
  END IF;

  IF EXISTS (SELECT 1 FROM public.wallet_refunds WHERE original_ledger_id = v_orig.id) THEN
    RETURN jsonb_build_object('success', true, 'idempotent', true, 'message', 'Already refunded');
  END IF;

  v_idem := COALESCE(NULLIF(trim(p_idempotency_key), ''), 'refund:' || v_orig.id::TEXT);

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE id = v_orig.wallet_id FOR UPDATE;
  v_before := v_wallet.cash_paise + v_wallet.credits_paise;
  v_after := v_before + v_orig.amount_paise;

  UPDATE public.customer_wallets
  SET cash_paise = cash_paise + v_orig.cash_component_paise,
      credits_paise = credits_paise + v_orig.credits_component_paise,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_refunds (
    wallet_id, customer_id, original_ledger_id, booking_type, booking_id,
    amount_paise, cash_restored_paise, credits_restored_paise, reason, idempotency_key
  ) VALUES (
    v_wallet.id, v_orig.customer_id, v_orig.id, p_booking_type, p_booking_id,
    v_orig.amount_paise, v_orig.cash_component_paise, v_orig.credits_component_paise,
    COALESCE(NULLIF(trim(p_reason), ''), 'Booking cancelled'), v_idem
  ) RETURNING id INTO v_refund_id;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, credits_component_paise,
    balance_before_paise, balance_after_paise, payment_method,
    related_booking_type, related_booking_id, shop_id,
    idempotency_key, description
  ) VALUES (
    v_wallet.id, v_orig.customer_id, 'booking_refund_credit', 'credit', 'completed',
    v_orig.amount_paise, v_orig.cash_component_paise, v_orig.credits_component_paise,
    v_before, v_after, 'trimly_wallet',
    p_booking_type, p_booking_id, v_orig.shop_id,
    v_idem, 'Booking Refund'
  );

  RETURN jsonb_build_object(
    'success', true,
    'refund_id', v_refund_id,
    'amount_paise', v_orig.amount_paise,
    'cash_restored_paise', v_orig.cash_component_paise,
    'credits_restored_paise', v_orig.credits_component_paise,
    'balance_after_paise', v_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refund_wallet_booking_fee(TEXT, UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refund_wallet_booking_fee(TEXT, UUID, TEXT, TEXT) TO authenticated;

-- 3.2 get_admin_wallet_summary
CREATE OR REPLACE FUNCTION public.get_admin_wallet_summary()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT (
    public.has_admin_permission('wallet.overview')
    OR public.has_admin_permission('wallet.transactions')
  ) THEN
    RAISE EXCEPTION 'Unauthorized admin wallet access';
  END IF;

  RETURN jsonb_build_object(
    'total_wallets', (SELECT COUNT(*) FROM public.customer_wallets),
    'total_cash_outstanding_paise', (SELECT COALESCE(SUM(cash_paise), 0) FROM public.customer_wallets),
    'total_credits_outstanding_paise', (SELECT COALESCE(SUM(credits_paise), 0) FROM public.customer_wallets),
    'total_gift_card_liability_paise', (SELECT COALESCE(SUM(gift_card_paise), 0) FROM public.customer_wallets),
    'verified_recharges_paise', (SELECT COALESCE(SUM(amount_paise), 0) FROM public.wallet_ledger_entries WHERE entry_type = 'topup_credit' AND status = 'completed'),
    'wallet_fee_deductions_paise', (SELECT COALESCE(SUM(amount_paise), 0) FROM public.wallet_ledger_entries WHERE entry_type = 'booking_fee_debit' AND status = 'completed'),
    'wallet_refunds_paise', (SELECT COALESCE(SUM(amount_paise), 0) FROM public.wallet_refunds WHERE status = 'completed'),
    'pending_topups_count', (SELECT COUNT(*) FROM public.wallet_topups WHERE status IN ('created', 'pending')),
    'failed_topups_count', (SELECT COUNT(*) FROM public.wallet_topups WHERE status = 'failed'),
    'settings', (SELECT to_jsonb(ws) FROM public.wallet_settings ws WHERE ws.id = 1)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_wallet_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_wallet_summary() TO authenticated;

-- 3.3 search_admin_wallet_transactions
CREATE OR REPLACE FUNCTION public.search_admin_wallet_transactions(
  p_query TEXT DEFAULT '',
  p_limit INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_q TEXT := '%' || lower(trim(COALESCE(p_query, ''))) || '%';
  v_rows JSONB;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.has_admin_permission('wallet.transactions') THEN
    RAISE EXCEPTION 'Unauthorized admin transaction search';
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT
      e.id,
      e.customer_id,
      p.customer_code,
      p.full_name,
      e.entry_type,
      e.direction,
      e.status,
      e.amount_paise,
      e.cash_component_paise,
      e.credits_component_paise,
      e.payment_method,
      e.related_booking_id,
      e.payment_reference,
      e.description,
      e.created_at
    FROM public.wallet_ledger_entries e
    LEFT JOIN public.profiles p ON p.id = e.customer_id
    WHERE v_q = '%%'
       OR lower(e.id::TEXT) LIKE v_q
       OR lower(COALESCE(p.customer_code, '')) LIKE v_q
       OR lower(COALESCE(e.related_booking_id::TEXT, '')) LIKE v_q
       OR lower(COALESCE(e.payment_reference, '')) LIKE v_q
       OR lower(COALESCE(p.full_name, '')) LIKE v_q
    ORDER BY e.created_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100)
  ) t;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.search_admin_wallet_transactions(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_admin_wallet_transactions(TEXT, INTEGER) TO authenticated;

-- 3.4 admin_freeze_unfreeze_wallet
CREATE OR REPLACE FUNCTION public.admin_freeze_unfreeze_wallet(
  p_customer_id UUID,
  p_action TEXT,
  p_restriction_type TEXT,
  p_reason TEXT,
  p_notes TEXT DEFAULT NULL,
  p_review_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.get_active_admin_scope();
  v_wallet public.customer_wallets%ROWTYPE;
  v_next_status TEXT;
  v_next_rest TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT public.has_admin_permission('wallet.restrict') OR v_role IS NULL THEN
    RAISE EXCEPTION 'Insufficient permissions to modify wallet restrictions';
  END IF;
  IF p_action NOT IN ('freeze', 'unfreeze') THEN
    RAISE EXCEPTION 'Invalid restriction action';
  END IF;
  IF trim(COALESCE(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'Restriction reason is required';
  END IF;

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE customer_id = p_customer_id LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer wallet not found'; END IF;

  v_next_status := CASE WHEN p_action = 'freeze' THEN 'frozen' ELSE 'active' END;
  v_next_rest := CASE WHEN p_action = 'freeze' THEN COALESCE(NULLIF(p_restriction_type, 'none'), 'block_both') ELSE 'none' END;

  UPDATE public.customer_wallets
  SET status = v_next_status,
      restriction_type = v_next_rest,
      restricted_reason = CASE WHEN p_action = 'freeze' THEN p_reason ELSE NULL END,
      restricted_notes = p_notes,
      restricted_review_at = CASE WHEN p_action = 'freeze' THEN p_review_at ELSE NULL END,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_restrictions (
    wallet_id, customer_id, action, restriction_type, reason, admin_notes, review_at, actor_id, actor_role
  ) VALUES (
    v_wallet.id, p_customer_id, p_action, v_next_rest, p_reason, p_notes, p_review_at, v_uid, v_role
  );

  INSERT INTO public.wallet_audit_logs (actor_id, action, target_customer_id, details)
  VALUES (
    v_uid,
    CASE WHEN p_action = 'freeze' THEN 'wallet_frozen' ELSE 'wallet_unfrozen' END,
    p_customer_id,
    jsonb_build_object('role', v_role, 'restriction_type', v_next_rest, 'reason', p_reason, 'notes', p_notes)
  );

  RETURN jsonb_build_object('success', true, 'status', v_next_status, 'restriction_type', v_next_rest);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_freeze_unfreeze_wallet(UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_freeze_unfreeze_wallet(UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) TO authenticated;

-- 3.5 admin_issue_promo_credits (Super Admin only)
CREATE OR REPLACE FUNCTION public.admin_issue_promo_credits(
  p_customer_id UUID,
  p_amount_paise INTEGER,
  p_campaign_name TEXT,
  p_reason TEXT,
  p_expiry_days INTEGER DEFAULT 30,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.get_active_admin_scope();
  v_settings public.wallet_settings%ROWTYPE;
  v_env TEXT;
  v_wallet public.customer_wallets%ROWTYPE;
  v_before INTEGER;
  v_after INTEGER;
  v_expires TIMESTAMPTZ;
  v_idem TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT public.has_admin_permission('wallet.promo_issue') OR v_role IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Only Super Admin can directly issue promotional credits';
  END IF;
  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Credit amount must be positive';
  END IF;

  SELECT * INTO v_settings FROM public.wallet_settings WHERE id = 1;
  v_env := CASE WHEN v_settings.operating_mode = 'live' THEN 'live' ELSE 'sandbox' END;

  INSERT INTO public.customer_wallets (customer_id, environment)
  VALUES (p_customer_id, v_env)
  ON CONFLICT (customer_id, environment) DO NOTHING;

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE customer_id = p_customer_id AND environment = v_env FOR UPDATE;
  v_before := v_wallet.cash_paise + v_wallet.credits_paise;
  v_after := v_before + p_amount_paise;
  v_expires := timezone('utc'::text, now()) + make_interval(days => GREATEST(COALESCE(p_expiry_days, 30), 1));
  v_idem := 'promo:' || p_customer_id::TEXT || ':' || gen_random_uuid()::TEXT;

  INSERT INTO public.wallet_credit_grants (
    wallet_id, customer_id, source_type, source_ref_id, initial_paise, remaining_paise, expires_at
  ) VALUES (
    v_wallet.id, p_customer_id, 'promo', p_campaign_name, p_amount_paise, p_amount_paise, v_expires
  );

  UPDATE public.customer_wallets
  SET credits_paise = credits_paise + p_amount_paise,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, credits_component_paise,
    balance_before_paise, balance_after_paise, payment_method,
    idempotency_key, description, metadata
  ) VALUES (
    v_wallet.id, p_customer_id, 'promo_credit', 'credit', 'completed',
    p_amount_paise, 0, p_amount_paise,
    v_before, v_after, 'promo_campaign',
    v_idem, COALESCE(NULLIF(trim(p_campaign_name), ''), 'Promotional Credit'),
    jsonb_build_object('reason', p_reason, 'notes', p_notes, 'issued_by', v_uid)
  );

  INSERT INTO public.wallet_audit_logs (actor_id, action, target_customer_id, details)
  VALUES (
    v_uid, 'promo_credits_issued', p_customer_id,
    jsonb_build_object('role', v_role, 'amount_paise', p_amount_paise, 'campaign', p_campaign_name, 'reason', p_reason)
  );

  RETURN jsonb_build_object('success', true, 'balance_after_paise', v_after);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_issue_promo_credits(UUID, INTEGER, TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_issue_promo_credits(UUID, INTEGER, TEXT, TEXT, INTEGER, TEXT) TO authenticated;

-- 3.6 admin_request_wallet_adjustment
CREATE OR REPLACE FUNCTION public.admin_request_wallet_adjustment(
  p_customer_id UUID,
  p_direction TEXT,
  p_amount_paise INTEGER,
  p_reason TEXT,
  p_reference TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.get_active_admin_scope();
  v_wallet public.customer_wallets%ROWTYPE;
  v_adj_id UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT public.has_admin_permission('wallet.adjust_request') OR v_role IS NULL THEN
    RAISE EXCEPTION 'Insufficient permissions to request financial adjustment';
  END IF;
  IF p_direction NOT IN ('credit', 'debit') OR p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Invalid adjustment amount or direction';
  END IF;

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE customer_id = p_customer_id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer wallet not found'; END IF;

  INSERT INTO public.wallet_adjustments (
    wallet_id, customer_id, direction, amount_paise, reason, supporting_reference, requested_by, requested_role
  ) VALUES (
    v_wallet.id, p_customer_id, p_direction, p_amount_paise, p_reason, p_reference, v_uid, v_role
  ) RETURNING id INTO v_adj_id;

  INSERT INTO public.wallet_audit_logs (actor_id, action, target_customer_id, details)
  VALUES (
    v_uid, 'adjustment_requested', p_customer_id,
    jsonb_build_object('adjustment_id', v_adj_id, 'direction', p_direction, 'amount_paise', p_amount_paise, 'reason', p_reason)
  );

  RETURN jsonb_build_object('success', true, 'adjustment_id', v_adj_id, 'status', 'pending');
END;
$$;

REVOKE ALL ON FUNCTION public.admin_request_wallet_adjustment(UUID, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_request_wallet_adjustment(UUID, TEXT, INTEGER, TEXT, TEXT) TO authenticated;

-- 3.7 admin_decide_wallet_adjustment (Super Admin only; dual-control no self-approval!)
CREATE OR REPLACE FUNCTION public.admin_decide_wallet_adjustment(
  p_adjustment_id UUID,
  p_decision TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.get_active_admin_scope();
  v_adj public.wallet_adjustments%ROWTYPE;
  v_wallet public.customer_wallets%ROWTYPE;
  v_before INTEGER;
  v_after INTEGER;
  v_ledger_id UUID;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT public.has_admin_permission('wallet.adjust_approve') OR v_role IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Only Super Admin can approve or reject financial adjustments';
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Invalid decision';
  END IF;

  SELECT * INTO v_adj FROM public.wallet_adjustments WHERE id = p_adjustment_id FOR UPDATE;
  IF NOT FOUND OR v_adj.status <> 'pending' THEN
    RAISE EXCEPTION 'Adjustment not found or already decided';
  END IF;
  IF v_adj.requested_by = v_uid THEN
    RAISE EXCEPTION 'Self-approval is prohibited for financial adjustments';
  END IF;

  IF p_decision = 'rejected' THEN
    UPDATE public.wallet_adjustments
    SET status = 'rejected', approved_by = v_uid, approved_role = v_role,
        decision_notes = p_notes, decided_at = timezone('utc'::text, now())
    WHERE id = v_adj.id;
    RETURN jsonb_build_object('success', true, 'status', 'rejected');
  END IF;

  SELECT * INTO v_wallet FROM public.customer_wallets WHERE id = v_adj.wallet_id FOR UPDATE;
  v_before := v_wallet.cash_paise + v_wallet.credits_paise;
  IF v_adj.direction = 'debit' AND v_wallet.cash_paise < v_adj.amount_paise THEN
    RAISE EXCEPTION 'Insufficient cash balance for debit adjustment';
  END IF;
  v_after := CASE WHEN v_adj.direction = 'credit' THEN v_before + v_adj.amount_paise ELSE v_before - v_adj.amount_paise END;

  UPDATE public.customer_wallets
  SET cash_paise = CASE WHEN v_adj.direction = 'credit' THEN cash_paise + v_adj.amount_paise ELSE cash_paise - v_adj.amount_paise END,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_wallet.id;

  INSERT INTO public.wallet_ledger_entries (
    wallet_id, customer_id, entry_type, direction, status,
    amount_paise, cash_component_paise, credits_component_paise,
    balance_before_paise, balance_after_paise, payment_method,
    payment_reference, idempotency_key, description
  ) VALUES (
    v_wallet.id, v_adj.customer_id, 'admin_adjustment', v_adj.direction, 'completed',
    v_adj.amount_paise, v_adj.amount_paise, 0,
    v_before, v_after, 'admin_adjustment',
    v_adj.supporting_reference, 'adj:' || v_adj.id::TEXT, 'Authorised Adjustment: ' || v_adj.reason
  ) RETURNING id INTO v_ledger_id;

  UPDATE public.wallet_adjustments
  SET status = 'approved', approved_by = v_uid, approved_role = v_role,
      decision_notes = p_notes, decided_at = timezone('utc'::text, now()),
      ledger_entry_id = v_ledger_id
  WHERE id = v_adj.id;

  INSERT INTO public.wallet_audit_logs (actor_id, action, target_customer_id, details)
  VALUES (
    v_uid, 'adjustment_approved', v_adj.customer_id,
    jsonb_build_object('adjustment_id', v_adj.id, 'ledger_id', v_ledger_id, 'amount_paise', v_adj.amount_paise)
  );

  RETURN jsonb_build_object('success', true, 'status', 'approved', 'ledger_id', v_ledger_id);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_decide_wallet_adjustment(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_decide_wallet_adjustment(UUID, TEXT, TEXT) TO authenticated;

-- 3.8 admin_update_wallet_settings (Super Admin only)
CREATE OR REPLACE FUNCTION public.admin_update_wallet_settings(p_patch JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_role TEXT := public.get_active_admin_scope();
  v_updated public.wallet_settings%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT public.has_admin_permission('wallet.settings') OR v_role IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Only Super Admin can update wallet settings';
  END IF;

  UPDATE public.wallet_settings
  SET operating_mode = COALESCE(NULLIF(p_patch->>'operating_mode', ''), operating_mode),
      wallet_enabled = COALESCE((p_patch->>'wallet_enabled')::BOOLEAN, wallet_enabled),
      wallet_payments_enabled = COALESCE((p_patch->>'wallet_payments_enabled')::BOOLEAN, wallet_payments_enabled),
      recharge_enabled = COALESCE((p_patch->>'recharge_enabled')::BOOLEAN, recharge_enabled),
      promo_credits_enabled = COALESCE((p_patch->>'promo_credits_enabled')::BOOLEAN, promo_credits_enabled),
      gift_cards_enabled = COALESCE((p_patch->>'gift_cards_enabled')::BOOLEAN, gift_cards_enabled),
      referral_rewards_enabled = COALESCE((p_patch->>'referral_rewards_enabled')::BOOLEAN, referral_rewards_enabled),
      auto_refunds_enabled = COALESCE((p_patch->>'auto_refunds_enabled')::BOOLEAN, auto_refunds_enabled),
      maintenance_mode = COALESCE((p_patch->>'maintenance_mode')::BOOLEAN, maintenance_mode),
      min_topup_paise = COALESCE((p_patch->>'min_topup_paise')::INTEGER, min_topup_paise),
      max_topup_paise = COALESCE((p_patch->>'max_topup_paise')::INTEGER, max_topup_paise),
      max_wallet_balance_paise = COALESCE((p_patch->>'max_wallet_balance_paise')::INTEGER, max_wallet_balance_paise),
      daily_recharge_limit_paise = COALESCE((p_patch->>'daily_recharge_limit_paise')::INTEGER, daily_recharge_limit_paise),
      referrer_reward_paise = COALESCE((p_patch->>'referrer_reward_paise')::INTEGER, referrer_reward_paise),
      referee_reward_paise = COALESCE((p_patch->>'referee_reward_paise')::INTEGER, referee_reward_paise),
      reward_expiry_days = COALESCE((p_patch->>'reward_expiry_days')::INTEGER, reward_expiry_days),
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE id = 1
  RETURNING * INTO v_updated;

  INSERT INTO public.wallet_audit_logs (actor_id, action, details)
  VALUES (v_uid, 'wallet_settings_updated', p_patch);

  RETURN to_jsonb(v_updated);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_wallet_settings(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_wallet_settings(JSONB) TO authenticated;

-- 4. Least-privilege read-only RLS policies for authorized wallet admin roles
--    (Preserves customer own-row SELECT policies; zero direct client mutations.)
DROP POLICY IF EXISTS customer_wallets_admin_select ON public.customer_wallets;
CREATE POLICY customer_wallets_admin_select ON public.customer_wallets
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('wallet.directory')
    OR public.has_admin_permission('wallet.transactions')
  );

DROP POLICY IF EXISTS wallet_ledger_admin_select ON public.wallet_ledger_entries;
CREATE POLICY wallet_ledger_admin_select ON public.wallet_ledger_entries
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('wallet.transactions')
    OR public.has_admin_permission('wallet.overview')
  );

DROP POLICY IF EXISTS wallet_refunds_admin_select ON public.wallet_refunds;
CREATE POLICY wallet_refunds_admin_select ON public.wallet_refunds
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('refunds.process')
    OR public.has_admin_permission('wallet.transactions')
  );

DROP POLICY IF EXISTS wallet_adjustments_admin_select ON public.wallet_adjustments;
CREATE POLICY wallet_adjustments_admin_select ON public.wallet_adjustments
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('wallet.adjust_request')
    OR public.has_admin_permission('wallet.adjust_approve')
  );

DROP POLICY IF EXISTS wallet_disputes_admin_select ON public.wallet_disputes;
CREATE POLICY wallet_disputes_admin_select ON public.wallet_disputes
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('wallet.transactions')
    OR public.has_admin_permission('support.manage')
  );

DROP POLICY IF EXISTS wallet_audit_logs_admin_select ON public.wallet_audit_logs;
CREATE POLICY wallet_audit_logs_admin_select ON public.wallet_audit_logs
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('wallet.directory')
    OR public.has_admin_permission('audit.view')
  );

DROP POLICY IF EXISTS wallet_reconciliation_admin_select ON public.wallet_reconciliation_records;
CREATE POLICY wallet_reconciliation_admin_select ON public.wallet_reconciliation_records
  FOR SELECT TO authenticated
  USING (public.has_admin_permission('wallet.reconcile'));

DROP POLICY IF EXISTS wallet_restrictions_admin_select ON public.wallet_restrictions;
CREATE POLICY wallet_restrictions_admin_select ON public.wallet_restrictions
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('wallet.restrict')
    OR public.has_admin_permission('wallet.directory')
  );

DROP POLICY IF EXISTS wallet_campaigns_admin_select ON public.wallet_campaigns;
CREATE POLICY wallet_campaigns_admin_select ON public.wallet_campaigns
  FOR SELECT TO authenticated
  USING (
    public.has_admin_permission('wallet.promo_issue')
    OR public.has_admin_permission('wallet.overview')
  );

NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';

SELECT 'SUCCESS: Trimly consolidated database setup completed successfully! PostgREST schema cache reloaded.' AS result;


-- ============================================================================
-- 20261220000004_worker_id_search_joining_requests.sql
-- ============================================================================
-- Trimly Worker ID Search, Privacy, Professional Profile & Direct Joining Requests
-- Migration: 20261220000004_worker_id_search_joining_requests.sql
-- Additive, non-destructive migration reusing professional_profiles, staff_employment_history,
-- professional_profile_access_requests, professional_performance_scores, stylist_reviews,
-- shop_staff, barbers, shops, profiles, queue_entries, and appointments.

-- ============================================================================
-- 1. EXTEND EXISTING professional_profiles WITH PRIVACY & VERIFICATION FIELDS
-- ============================================================================
ALTER TABLE public.professional_profiles
  ADD COLUMN IF NOT EXISTS designation TEXT,
  ADD COLUMN IF NOT EXISTS show_photo BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_skills BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_performance_summary BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_employment_history BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS availability_status TEXT NOT NULL DEFAULT 'not_looking',
  ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'unverified',
  ADD COLUMN IF NOT EXISTS verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS self_declared_experience_months INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'professional_profiles_availability_check'
  ) THEN
    ALTER TABLE public.professional_profiles
      ADD CONSTRAINT professional_profiles_availability_check
      CHECK (availability_status IN ('open_to_work', 'open_to_offers', 'not_looking'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'professional_profiles_verification_status_check'
  ) THEN
    ALTER TABLE public.professional_profiles
      ADD CONSTRAINT professional_profiles_verification_status_check
      CHECK (verification_status IN ('unverified', 'pending', 'verified', 'flagged', 'suspended'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'professional_profiles_self_exp_check'
  ) THEN
    ALTER TABLE public.professional_profiles
      ADD CONSTRAINT professional_profiles_self_exp_check
      CHECK (self_declared_experience_months >= 0);
  END IF;
END $$;

-- Auto-provision permanent unique TR-ST-XXXXXX Worker ID for every staff account
CREATE OR REPLACE FUNCTION public.ensure_professional_profile_for_user(p_user_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prof_id UUID;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT id INTO v_prof_id FROM public.professional_profiles WHERE user_id = p_user_id;
  IF FOUND THEN
    RETURN v_prof_id;
  END IF;

  INSERT INTO public.professional_profiles (user_id, verified_since)
  VALUES (p_user_id, timezone('utc'::text, now()))
  ON CONFLICT (user_id) DO NOTHING
  RETURNING id INTO v_prof_id;

  IF v_prof_id IS NULL THEN
    SELECT id INTO v_prof_id FROM public.professional_profiles WHERE user_id = p_user_id;
  END IF;

  RETURN v_prof_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_auto_provision_staff_professional_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_TABLE_NAME = 'profiles' THEN
    IF NEW.role = 'staff' THEN
      PERFORM public.ensure_professional_profile_for_user(NEW.id);
    END IF;
  ELSIF TG_TABLE_NAME = 'shop_staff' THEN
    PERFORM public.ensure_professional_profile_for_user(NEW.user_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_ensure_prof_profile ON public.profiles;
CREATE TRIGGER trg_profiles_ensure_prof_profile
  AFTER INSERT OR UPDATE OF role ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_auto_provision_staff_professional_profile();

DROP TRIGGER IF EXISTS trg_shop_staff_ensure_prof_profile ON public.shop_staff;
CREATE TRIGGER trg_shop_staff_ensure_prof_profile
  AFTER INSERT ON public.shop_staff
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_auto_provision_staff_professional_profile();

-- Backfill any existing staff accounts missing a permanent professional_profiles record
INSERT INTO public.professional_profiles (user_id, verified_since)
SELECT DISTINCT p.id, COALESCE(p.created_at, now())
FROM public.profiles p
WHERE p.role = 'staff'
   OR EXISTS (SELECT 1 FROM public.shop_staff ss WHERE ss.user_id = p.id)
   OR EXISTS (SELECT 1 FROM public.barbers b WHERE b.user_id = p.id)
ON CONFLICT (user_id) DO NOTHING;

-- ============================================================================
-- 2. DIRECT JOINING REQUESTS, RATE LIMITING & VERIFICATION AUDIT TABLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.staff_joining_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id UUID NOT NULL REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  worker_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  proposed_role TEXT NOT NULL DEFAULT 'barber'
    CHECK (proposed_role IN ('barber', 'senior_barber', 'manager', 'receptionist')),
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (timezone('utc'::text, now()) + interval '24 hours'),
  responded_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_joining_requests_pending
  ON public.staff_joining_requests(professional_id, shop_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_staff_joining_requests_worker
  ON public.staff_joining_requests(worker_user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_staff_joining_requests_shop
  ON public.staff_joining_requests(shop_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.worker_search_rate_limits (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  search_count INTEGER NOT NULL DEFAULT 0,
  blocked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.professional_verification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id UUID NOT NULL REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  admin_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_prof_verif_logs_prof
  ON public.professional_verification_logs(professional_id, created_at DESC);

-- ============================================================================
-- 3. RLS HARDENING (FAIL-CLOSED PRIVACY; NO OPEN DIRECTORY EXPOSURE)
-- ============================================================================
ALTER TABLE public.staff_joining_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staff_joining_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.staff_joining_requests TO authenticated;

DROP POLICY IF EXISTS staff_joining_requests_read ON public.staff_joining_requests;
CREATE POLICY staff_joining_requests_read ON public.staff_joining_requests
  FOR SELECT TO authenticated USING (
    worker_user_id = auth.uid()
    OR owner_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('accounts.view')
    OR public.has_admin_permission('trust.view')
    OR public.is_admin()
  );

ALTER TABLE public.worker_search_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.worker_search_rate_limits FROM PUBLIC, anon, authenticated;

ALTER TABLE public.professional_verification_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.professional_verification_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.professional_verification_logs TO authenticated;

DROP POLICY IF EXISTS prof_verif_logs_read ON public.professional_verification_logs;
CREATE POLICY prof_verif_logs_read ON public.professional_verification_logs
  FOR SELECT TO authenticated USING (
    public.has_admin_permission('trust.view')
    OR public.has_admin_permission('accounts.view')
    OR public.is_admin()
  );

-- Restrict direct SELECT on professional_profiles so private profiles cannot be enumerated
DROP POLICY IF EXISTS prof_profiles_read ON public.professional_profiles;
CREATE POLICY prof_profiles_read ON public.professional_profiles
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.has_admin_permission('trust.view')
    OR public.has_admin_permission('accounts.view')
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.shop_staff ss
      WHERE ss.user_id = professional_profiles.user_id
        AND public.is_shop_owner(ss.shop_id)
    )
    OR EXISTS (
      SELECT 1 FROM public.professional_profile_access_requests r
      WHERE r.professional_id = professional_profiles.id
        AND r.owner_id = auth.uid()
        AND r.status = 'approved'
        AND r.expires_at > now()
    )
  );

-- Ensure employment history respects approved access OR worker's explicit sharing toggle
DROP POLICY IF EXISTS staff_emp_read ON public.staff_employment_history;
CREATE POLICY staff_emp_read ON public.staff_employment_history
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('trust.view')
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.professional_profile_access_requests r
      WHERE r.professional_id = staff_employment_history.professional_id
        AND r.owner_id = auth.uid()
        AND r.status = 'approved'
        AND r.expires_at > now()
    )
  );

-- ============================================================================
-- 4. INTERNAL HELPER: NON-OVERLAPPING VERIFIED EXPERIENCE (MONTHS)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.compute_verified_experience_months(p_professional_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH intervals AS (
    SELECT
      joined_at AS s,
      COALESCE(left_at, timezone('utc'::text, now())) AS e
    FROM public.staff_employment_history
    WHERE professional_id = p_professional_id
      AND COALESCE(left_at, timezone('utc'::text, now())) >= joined_at
  ),
  ordered AS (
    SELECT
      s, e,
      MAX(e) OVER (ORDER BY s, e ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS prev_max_e
    FROM intervals
  ),
  islands AS (
    SELECT
      s, e,
      SUM(CASE WHEN prev_max_e IS NULL OR s > prev_max_e THEN 1 ELSE 0 END)
        OVER (ORDER BY s, e) AS grp
    FROM ordered
  ),
  merged AS (
    SELECT grp, MIN(s) AS ms, MAX(e) AS me
    FROM islands
    GROUP BY grp
  )
  SELECT COALESCE(
    FLOOR(SUM(EXTRACT(EPOCH FROM (me - ms)) / (86400.0 * 30.4375)))::integer,
    0
  )
  FROM merged;
$$;

-- ============================================================================
-- 5. INTERNAL HELPER: RATE LIMIT CHECK FOR WORKER ID SEARCHES
-- ============================================================================
CREATE OR REPLACE FUNCTION public.check_worker_search_rate_limit(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_row public.worker_search_rate_limits%ROWTYPE;
BEGIN
  INSERT INTO public.worker_search_rate_limits (user_id, window_started_at, search_count, updated_at)
  VALUES (p_user_id, v_now, 0, v_now)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_row
  FROM public.worker_search_rate_limits
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_row.blocked_until IS NOT NULL AND v_row.blocked_until > v_now THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'message', 'Too many searches. Please wait a few minutes before trying again.',
      'blocked_until', v_row.blocked_until
    );
  END IF;

  IF v_row.window_started_at < v_now - interval '10 minutes' THEN
    UPDATE public.worker_search_rate_limits
    SET window_started_at = v_now,
        search_count = 1,
        blocked_until = NULL,
        updated_at = v_now
    WHERE user_id = p_user_id;
    RETURN jsonb_build_object('allowed', true);
  END IF;

  IF v_row.search_count >= 25 THEN
    UPDATE public.worker_search_rate_limits
    SET blocked_until = v_now + interval '15 minutes',
        updated_at = v_now
    WHERE user_id = p_user_id;
    RETURN jsonb_build_object(
      'allowed', false,
      'message', 'Too many searches. Please wait 15 minutes before trying again.',
      'blocked_until', v_now + interval '15 minutes'
    );
  END IF;

  UPDATE public.worker_search_rate_limits
  SET search_count = search_count + 1,
      updated_at = v_now
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object('allowed', true);
END;
$$;

-- ============================================================================
-- 6. STAFF SELF-SERVICE: GET OWN PROFESSIONAL PROFILE & UPDATE PRIVACY
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_my_professional_profile()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof_id UUID;
  v_prof public.professional_profiles%ROWTYPE;
  v_pending_joining INTEGER := 0;
  v_pending_access INTEGER := 0;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);
  SELECT * INTO v_prof FROM public.professional_profiles WHERE id = v_prof_id;

  -- Expire overdue joining requests before counting
  UPDATE public.staff_joining_requests
  SET status = 'expired', updated_at = timezone('utc'::text, now())
  WHERE worker_user_id = v_uid
    AND status = 'pending'
    AND expires_at <= timezone('utc'::text, now());

  SELECT COUNT(*)::integer INTO v_pending_joining
  FROM public.staff_joining_requests
  WHERE worker_user_id = v_uid AND status = 'pending';

  SELECT COUNT(*)::integer INTO v_pending_access
  FROM public.professional_profile_access_requests
  WHERE professional_id = v_prof_id AND status = 'pending' AND expires_at > timezone('utc'::text, now());

  RETURN jsonb_build_object(
    'success', true,
    'professional_id', v_prof.id,
    'professional_code', v_prof.professional_code,
    'designation', v_prof.designation,
    'is_discoverable', v_prof.is_discoverable,
    'show_photo', v_prof.show_photo,
    'show_skills', v_prof.show_skills,
    'show_performance_summary', v_prof.show_performance_summary,
    'show_employment_history', v_prof.show_employment_history,
    'availability_status', v_prof.availability_status,
    'is_verified', v_prof.is_verified,
    'verification_status', v_prof.verification_status,
    'self_declared_experience_months', v_prof.self_declared_experience_months,
    'verified_experience_months', public.compute_verified_experience_months(v_prof.id),
    'pending_joining_requests', v_pending_joining,
    'pending_access_requests', v_pending_access
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.update_my_professional_privacy(
  p_is_discoverable BOOLEAN DEFAULT NULL,
  p_show_photo BOOLEAN DEFAULT NULL,
  p_show_skills BOOLEAN DEFAULT NULL,
  p_show_performance_summary BOOLEAN DEFAULT NULL,
  p_show_employment_history BOOLEAN DEFAULT NULL,
  p_availability_status TEXT DEFAULT NULL,
  p_designation TEXT DEFAULT NULL,
  p_self_declared_experience_months INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  IF p_availability_status IS NOT NULL
     AND p_availability_status NOT IN ('open_to_work', 'open_to_offers', 'not_looking') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_AVAILABILITY', 'message', 'Invalid availability status.');
  END IF;

  IF p_self_declared_experience_months IS NOT NULL AND p_self_declared_experience_months < 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_EXPERIENCE', 'message', 'Experience cannot be negative.');
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);

  UPDATE public.professional_profiles
  SET is_discoverable = COALESCE(p_is_discoverable, is_discoverable),
      show_photo = COALESCE(p_show_photo, show_photo),
      show_skills = COALESCE(p_show_skills, show_skills),
      show_performance_summary = COALESCE(p_show_performance_summary, show_performance_summary),
      show_employment_history = COALESCE(p_show_employment_history, show_employment_history),
      availability_status = COALESCE(p_availability_status, availability_status),
      designation = CASE WHEN p_designation IS NOT NULL THEN NULLIF(trim(p_designation), '') ELSE designation END,
      self_declared_experience_months = COALESCE(p_self_declared_experience_months, self_declared_experience_months),
      updated_at = timezone('utc'::text, now())
  WHERE id = v_prof_id;

  RETURN public.get_my_professional_profile();
END;
$$;

-- ============================================================================
-- 7. OWNER: SEARCH WORKER BY EXACT PERMANENT ID & GET 4-TAB PROFILE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_professional_profile(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_is_admin BOOLEAN := false;
  v_clean TEXT;
  v_prof public.professional_profiles%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_score public.professional_performance_scores%ROWTYPE;
  v_already_member BOOLEAN := false;
  v_has_approved_access BOOLEAN := false;
  v_access_status TEXT := 'none';
  v_pending_invite_id UUID;
  v_exp_months INTEGER := 0;
  v_shops_worked INTEGER := 0;
  v_total_completed_services INTEGER := 0;
  v_lifetime_unique INTEGER := 0;
  v_lifetime_repeat INTEGER := 0;
  v_lifetime_repeat_ratio NUMERIC(5,2);
  v_90d_unique INTEGER := 0;
  v_90d_repeat INTEGER := 0;
  v_90d_repeat_ratio NUMERIC(5,2);
  v_shop_unique INTEGER := 0;
  v_shop_repeat INTEGER := 0;
  v_shop_repeat_ratio NUMERIC(5,2);
  v_completed_visits INTEGER := 0;
  v_recommend_pct NUMERIC(5,2);
  v_skills JSONB := '[]'::jsonb;
  v_history JSONB := '[]'::jsonb;
  v_reviews JSONB := '[]'::jsonb;
  v_rating_dist JSONB := '{}'::jsonb;
  v_can_view_perf BOOLEAN := false;
  v_can_view_skills BOOLEAN := false;
  v_can_view_history BOOLEAN := false;
  v_can_view_photo BOOLEAN := false;
  v_current_designation TEXT;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  v_is_admin := public.has_admin_permission('trust.view') OR public.has_admin_permission('accounts.view') OR public.is_admin();

  IF NOT v_is_admin AND (p_shop_id IS NULL OR NOT public.is_shop_owner(p_shop_id)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You must select a salon you own.');
  END IF;

  v_clean := UPPER(REGEXP_REPLACE(COALESCE(p_worker_id, ''), '\s+', '', 'g'));
  IF v_clean !~ '^TR-ST-[0-9]{4,10}$' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_FORMAT', 'message', 'Invalid Worker ID format. Use e.g. TR-ST-100250.');
  END IF;

  SELECT * INTO v_prof
  FROM public.professional_profiles
  WHERE UPPER(professional_code) = v_clean;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_prof.user_id;
  IF NOT FOUND OR COALESCE(v_profile.account_state, 'active') <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  IF v_prof.verification_status = 'suspended' AND NOT v_is_admin THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  IF p_shop_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.shop_staff ss
      WHERE ss.shop_id = p_shop_id AND ss.user_id = v_prof.user_id
    ) INTO v_already_member;

    SELECT id INTO v_pending_invite_id
    FROM public.staff_joining_requests
    WHERE professional_id = v_prof.id
      AND shop_id = p_shop_id
      AND status = 'pending'
      AND expires_at > timezone('utc'::text, now())
    LIMIT 1;
  END IF;

  -- Check approved full-profile access request
  SELECT status INTO v_access_status
  FROM public.professional_profile_access_requests
  WHERE professional_id = v_prof.id
    AND owner_id = v_caller
    AND (status <> 'approved' OR expires_at > timezone('utc'::text, now()))
  ORDER BY requested_at DESC
  LIMIT 1;

  v_access_status := COALESCE(v_access_status, 'none');
  v_has_approved_access := (v_access_status = 'approved');

  -- If not discoverable and caller isn't current owner, admin, or approved requester, fail uniformly
  IF NOT v_prof.is_discoverable AND NOT v_already_member AND NOT v_is_admin AND NOT v_has_approved_access THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  v_can_view_photo := v_prof.show_photo OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_skills := v_prof.show_skills OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_perf := v_prof.show_performance_summary OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_history := v_prof.show_employment_history OR v_already_member OR v_is_admin OR v_has_approved_access;

  -- Refresh cached score gently if missing
  SELECT * INTO v_score FROM public.professional_performance_scores WHERE professional_id = v_prof.id;
  IF NOT FOUND THEN
    BEGIN
      PERFORM public.recalculate_professional_score(v_prof.id);
      SELECT * INTO v_score FROM public.professional_performance_scores WHERE professional_id = v_prof.id;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  v_exp_months := public.compute_verified_experience_months(v_prof.id);

  SELECT COUNT(DISTINCT shop_id)::integer INTO v_shops_worked
  FROM public.staff_employment_history
  WHERE professional_id = v_prof.id;

  SELECT COALESCE(
    v_prof.designation,
    (SELECT ss.role FROM public.shop_staff ss WHERE ss.user_id = v_prof.user_id ORDER BY ss.created_at DESC LIMIT 1),
    'barber'
  ) INTO v_current_designation;

  -- Lifetime, 90-day, and current-salon repeat ratios (deduplicating multi-service visits via queue_entries.id)
  WITH all_visits AS (
    SELECT q.id AS visit_id, q.shop_id, q.customer_id, q.completed_at
    FROM public.queue_entries q
    JOIN public.barbers b ON b.id = q.barber_id
    WHERE b.user_id = v_prof.user_id
      AND q.status = 'completed'
      AND q.customer_id IS NOT NULL
  ),
  life_c AS (
    SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt FROM all_visits GROUP BY customer_id
  ),
  d90_c AS (
    SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
    FROM all_visits WHERE completed_at >= now() - interval '90 days'
    GROUP BY customer_id
  ),
  shop_c AS (
    SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
    FROM all_visits WHERE p_shop_id IS NOT NULL AND shop_id = p_shop_id
    GROUP BY customer_id
  )
  SELECT
    (SELECT COUNT(DISTINCT visit_id)::integer FROM all_visits),
    (SELECT COUNT(*)::integer FROM life_c),
    (SELECT COUNT(*)::integer FROM life_c WHERE cnt >= 2),
    (SELECT COUNT(*)::integer FROM d90_c),
    (SELECT COUNT(*)::integer FROM d90_c WHERE cnt >= 2),
    (SELECT COUNT(*)::integer FROM shop_c),
    (SELECT COUNT(*)::integer FROM shop_c WHERE cnt >= 2)
  INTO v_completed_visits, v_lifetime_unique, v_lifetime_repeat,
       v_90d_unique, v_90d_repeat, v_shop_unique, v_shop_repeat;

  IF v_lifetime_unique > 0 THEN
    v_lifetime_repeat_ratio := ROUND((v_lifetime_repeat::numeric / v_lifetime_unique) * 100, 1);
  END IF;
  IF v_90d_unique > 0 THEN
    v_90d_repeat_ratio := ROUND((v_90d_repeat::numeric / v_90d_unique) * 100, 1);
  END IF;
  IF v_shop_unique > 0 THEN
    v_shop_repeat_ratio := ROUND((v_shop_repeat::numeric / v_shop_unique) * 100, 1);
  END IF;

  -- Completed services count (fall back to visits if queue_entry_services unavailable)
  BEGIN
    SELECT COUNT(*)::integer INTO v_total_completed_services
    FROM public.queue_entry_services qes
    JOIN public.queue_entries q ON q.id = qes.queue_entry_id
    LEFT JOIN public.barbers b ON b.id = COALESCE(qes.barber_id, q.barber_id)
    WHERE b.user_id = v_prof.user_id
      AND q.status = 'completed';
  EXCEPTION WHEN undefined_table THEN
    v_total_completed_services := v_completed_visits;
  END;
  IF v_total_completed_services < v_completed_visits THEN
    v_total_completed_services := v_completed_visits;
  END IF;

  -- Skills breakdown (actual verified services performed only)
  IF v_can_view_skills THEN
    BEGIN
      WITH svc_stats AS (
        SELECT
          s.name AS service_name,
          COUNT(*)::integer AS completed_count
        FROM public.queue_entry_services qes
        JOIN public.queue_entries q ON q.id = qes.queue_entry_id
        JOIN public.services s ON s.id = qes.service_id
        LEFT JOIN public.barbers b ON b.id = COALESCE(qes.barber_id, q.barber_id)
        WHERE b.user_id = v_prof.user_id
          AND q.status = 'completed'
        GROUP BY s.name
        ORDER BY completed_count DESC
        LIMIT 20
      )
      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'service_name', service_name,
          'completed_count', completed_count,
          'avg_rating', NULL,
          'performance_pct', NULL
        )
      ), '[]'::jsonb) INTO v_skills
      FROM svc_stats;
    EXCEPTION WHEN undefined_table THEN
      v_skills := '[]'::jsonb;
    END;
  END IF;

  -- Employment history (only when permitted)
  IF v_can_view_history THEN
    SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
    FROM (
      SELECT
        seh.id,
        sh.name AS shop_name,
        sh.logo_url AS shop_logo_url,
        seh.role,
        seh.joined_at,
        seh.left_at,
        seh.status,
        seh.verified_completed_services,
        seh.unique_customers_served,
        seh.repeat_customer_ratio,
        seh.rating_during_employment
      FROM public.staff_employment_history seh
      JOIN public.shops sh ON sh.id = seh.shop_id
      WHERE seh.professional_id = v_prof.id
      ORDER BY seh.joined_at DESC
    ) h;
  END IF;

  -- Anonymized stylist reviews & recommendation pct (NEVER expose customer identities/phone/email)
  IF v_can_view_perf THEN
    SELECT
      ROUND(AVG(CASE WHEN overall_satisfaction >= 4 THEN 100.0 ELSE 0.0 END)::numeric, 1)
    INTO v_recommend_pct
    FROM public.stylist_reviews
    WHERE professional_id = v_prof.id
      AND overall_satisfaction IS NOT NULL;

    SELECT jsonb_build_object(
      '5', COUNT(*) FILTER (WHERE rating = 5),
      '4', COUNT(*) FILTER (WHERE rating = 4),
      '3', COUNT(*) FILTER (WHERE rating = 3),
      '2', COUNT(*) FILTER (WHERE rating = 2),
      '1', COUNT(*) FILTER (WHERE rating = 1)
    ) INTO v_rating_dist
    FROM public.stylist_reviews
    WHERE professional_id = v_prof.id;

    SELECT COALESCE(jsonb_agg(row_to_json(rv)::jsonb), '[]'::jsonb) INTO v_reviews
    FROM (
      SELECT
        sr.id,
        sr.rating,
        sr.service_quality,
        sr.professional_behaviour,
        sr.hygiene,
        sr.communication,
        sr.overall_satisfaction,
        sr.comment,
        sr.created_at
      FROM public.stylist_reviews sr
      WHERE sr.professional_id = v_prof.id
      ORDER BY sr.created_at DESC
      LIMIT 25
    ) rv;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'already_member', v_already_member,
    'already_member_message', CASE WHEN v_already_member THEN 'This worker is already a member of your salon.' ELSE NULL END,
    'pending_joining_request_id', v_pending_invite_id,
    'access_status', v_access_status,
    'worker', jsonb_build_object(
      'worker_id', v_prof.professional_code,
      'full_name', COALESCE(v_profile.full_name, 'Trimly Professional'),
      'avatar_url', CASE WHEN v_can_view_photo THEN v_profile.avatar_url ELSE NULL END,
      'designation', v_current_designation,
      'headline', v_prof.headline,
      'is_verified', v_prof.is_verified,
      'verification_status', v_prof.verification_status,
      'availability_status', v_prof.availability_status,
      'verified_experience_months', v_exp_months,
      'self_declared_experience_months', v_prof.self_declared_experience_months,
      'shops_worked', v_shops_worked,
      'customers_served', v_lifetime_unique,
      'skills_tags', CASE WHEN v_can_view_skills THEN to_jsonb(COALESCE(v_prof.skills, '{}'::text[])) ELSE '[]'::jsonb END
    ),
    'visibility', jsonb_build_object(
      'photo', v_can_view_photo,
      'skills', v_can_view_skills,
      'performance', v_can_view_perf,
      'history', v_can_view_history
    ),
    'overview', CASE WHEN v_can_view_perf THEN jsonb_build_object(
      'professional_score', v_score.professional_score,
      'star_average', v_score.star_average,
      'verified_review_count', COALESCE(v_score.verified_review_count, 0),
      'completed_visits', v_completed_visits,
      'completed_services', v_total_completed_services,
      'unique_customers', v_lifetime_unique,
      'repeat_customers', v_lifetime_repeat,
      'repeat_customer_ratio', v_lifetime_repeat_ratio,
      'repeat_90d_ratio', v_90d_repeat_ratio,
      'repeat_current_salon_ratio', v_shop_repeat_ratio,
      'avg_visits_per_customer', CASE WHEN v_lifetime_unique > 0 THEN ROUND(v_completed_visits::numeric / v_lifetime_unique, 2) ELSE NULL END,
      'service_quality_pct', v_score.service_quality_pct,
      'overall_satisfaction_pct', v_score.overall_satisfaction_pct,
      'behaviour_pct', v_score.behaviour_pct,
      'hygiene_pct', v_score.hygiene_pct,
      'recommendation_pct', v_recommend_pct,
      'avg_service_minutes', v_score.avg_service_minutes
    ) ELSE NULL END,
    'skills', v_skills,
    'history', v_history,
    'reviews', v_reviews,
    'rating_distribution', v_rating_dist
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.search_staff_by_worker_id(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_limit JSONB;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  IF p_shop_id IS NULL OR (NOT public.is_shop_owner(p_shop_id) AND NOT public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You must select a salon you own.');
  END IF;

  v_limit := public.check_worker_search_rate_limit(v_caller);
  IF COALESCE((v_limit->>'allowed')::boolean, false) IS NOT TRUE THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'RATE_LIMITED',
      'message', COALESCE(v_limit->>'message', 'Too many searches. Please wait.')
    );
  END IF;

  RETURN public.get_professional_profile(p_worker_id, p_shop_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_staff_employment_history(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile JSONB;
BEGIN
  v_profile := public.get_professional_profile(p_worker_id, p_shop_id);
  IF COALESCE((v_profile->>'success')::boolean, false) IS NOT TRUE THEN
    RETURN v_profile;
  END IF;
  RETURN jsonb_build_object(
    'success', true,
    'visible', COALESCE((v_profile->'visibility'->>'history')::boolean, false),
    'access_status', v_profile->>'access_status',
    'verified_experience_months', v_profile->'worker'->'verified_experience_months',
    'shops_worked', v_profile->'worker'->'shops_worked',
    'history', COALESCE(v_profile->'history', '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_staff_performance_summary(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile JSONB;
BEGIN
  v_profile := public.get_professional_profile(p_worker_id, p_shop_id);
  IF COALESCE((v_profile->>'success')::boolean, false) IS NOT TRUE THEN
    RETURN v_profile;
  END IF;
  RETURN jsonb_build_object(
    'success', true,
    'visible', COALESCE((v_profile->'visibility'->>'performance')::boolean, false),
    'overview', v_profile->'overview',
    'rating_distribution', COALESCE(v_profile->'rating_distribution', '{}'::jsonb)
  );
END;
$$;

-- ============================================================================
-- 8. PROFILE ACCESS REQUESTS (OWNER REQUEST / STAFF RESPOND + AUDIT)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.request_professional_profile_access(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_id UUID := auth.uid();
  v_clean TEXT;
  v_prof public.professional_profiles%ROWTYPE;
  v_existing UUID;
  v_req_id UUID;
BEGIN
  IF v_owner_id IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  IF p_shop_id IS NULL OR NOT public.is_shop_owner(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You must select a salon you own.');
  END IF;

  v_clean := UPPER(REGEXP_REPLACE(COALESCE(p_worker_id, ''), '\s+', '', 'g'));
  SELECT * INTO v_prof FROM public.professional_profiles WHERE UPPER(professional_code) = v_clean;
  IF NOT FOUND OR NOT v_prof.is_discoverable THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  SELECT id INTO v_existing
  FROM public.professional_profile_access_requests
  WHERE professional_id = v_prof.id
    AND owner_id = v_owner_id
    AND status IN ('pending', 'approved')
    AND expires_at > timezone('utc'::text, now())
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RETURN jsonb_build_object('success', true, 'request_id', v_existing, 'already_exists', true, 'message', 'An active access request already exists.');
  END IF;

  INSERT INTO public.professional_profile_access_requests (professional_id, owner_id, shop_id, status)
  VALUES (v_prof.id, v_owner_id, p_shop_id, 'pending')
  RETURNING id INTO v_req_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_owner_id, 'PROF_ACCESS_REQUESTED', 'professional_profile_access_requests', v_req_id::text, jsonb_build_object('professional_code', v_prof.professional_code, 'shop_id', p_shop_id));

  RETURN jsonb_build_object('success', true, 'request_id', v_req_id, 'worker_id', v_prof.professional_code, 'message', 'Full profile access request sent.');
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_professional_profile_access(
  p_request_id UUID,
  p_decision TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_res JSONB;
BEGIN
  v_res := public.staff_respond_profile_access(p_request_id, p_decision);
  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (auth.uid(), 'PROF_ACCESS_DECISION', 'professional_profile_access_requests', p_request_id::text, jsonb_build_object('decision', p_decision));
  RETURN v_res;
END;
$$;

-- ============================================================================
-- 9. DIRECT STAFF JOINING REQUESTS (SEND / LIST / ACCEPT / DECLINE / REVOKE)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.send_staff_joining_request(
  p_worker_id TEXT,
  p_shop_id UUID,
  p_proposed_role TEXT DEFAULT 'barber',
  p_message TEXT DEFAULT NULL,
  p_valid_hours INTEGER DEFAULT 24
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_id UUID := auth.uid();
  v_clean TEXT;
  v_prof public.professional_profiles%ROWTYPE;
  v_shop public.shops%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_hours INTEGER;
  v_req_id UUID;
BEGIN
  IF v_owner_id IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  IF p_shop_id IS NULL OR NOT public.is_shop_owner(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You must select a salon you own.');
  END IF;

  IF p_proposed_role NOT IN ('barber', 'senior_barber', 'manager', 'receptionist') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_ROLE', 'message', 'Invalid proposed staff role.');
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND OR v_shop.status <> 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_APPROVED', 'message', 'Only approved salons can send joining requests.');
  END IF;

  v_clean := UPPER(REGEXP_REPLACE(COALESCE(p_worker_id, ''), '\s+', '', 'g'));
  SELECT * INTO v_prof FROM public.professional_profiles WHERE UPPER(professional_code) = v_clean;
  IF NOT FOUND OR NOT v_prof.is_discoverable OR v_prof.verification_status = 'suspended' THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_prof.user_id;
  IF NOT FOUND OR COALESCE(v_profile.account_state, 'active') <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAVAILABLE', 'message', 'Worker profile unavailable. Please check the Worker ID.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.shop_staff WHERE shop_id = p_shop_id AND user_id = v_prof.user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'ALREADY_MEMBER', 'message', 'This worker is already a member of your salon.');
  END IF;

  -- Expire stale pending request first so owner can resend after expiry
  UPDATE public.staff_joining_requests
  SET status = 'expired', updated_at = timezone('utc'::text, now())
  WHERE professional_id = v_prof.id
    AND shop_id = p_shop_id
    AND status = 'pending'
    AND expires_at <= timezone('utc'::text, now());

  IF EXISTS (
    SELECT 1 FROM public.staff_joining_requests
    WHERE professional_id = v_prof.id AND shop_id = p_shop_id AND status = 'pending'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'DUPLICATE_REQUEST', 'message', 'A pending joining request already exists for this worker.');
  END IF;

  v_hours := LEAST(168, GREATEST(1, COALESCE(p_valid_hours, 24)));

  INSERT INTO public.staff_joining_requests (
    professional_id, worker_user_id, shop_id, owner_id, proposed_role, message, status, expires_at
  ) VALUES (
    v_prof.id,
    v_prof.user_id,
    p_shop_id,
    v_owner_id,
    p_proposed_role,
    NULLIF(left(trim(COALESCE(p_message, '')), 500), ''),
    'pending',
    timezone('utc'::text, now()) + make_interval(hours => v_hours)
  )
  RETURNING id INTO v_req_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_owner_id, 'STAFF_JOINING_REQUEST_SENT', 'staff_joining_requests', v_req_id::text, jsonb_build_object(
    'worker_id', v_prof.professional_code,
    'shop_id', p_shop_id,
    'proposed_role', p_proposed_role,
    'valid_hours', v_hours
  ));

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_req_id,
    'worker_id', v_prof.professional_code,
    'message', 'Joining request sent successfully.'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_owner_joining_requests(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_rows JSONB;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'requests', '[]'::jsonb);
  END IF;

  IF p_shop_id IS NULL OR (NOT public.is_shop_owner(p_shop_id) AND NOT public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'requests', '[]'::jsonb);
  END IF;

  UPDATE public.staff_joining_requests
  SET status = 'expired', updated_at = timezone('utc'::text, now())
  WHERE shop_id = p_shop_id
    AND status = 'pending'
    AND expires_at <= timezone('utc'::text, now());

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT
      sjr.id,
      pp.professional_code AS worker_id,
      p.full_name AS worker_name,
      sh.name AS shop_name,
      sjr.proposed_role,
      sjr.message,
      sjr.status,
      sjr.created_at,
      sjr.expires_at,
      sjr.responded_at,
      sjr.revoked_at
    FROM public.staff_joining_requests sjr
    JOIN public.professional_profiles pp ON pp.id = sjr.professional_id
    JOIN public.profiles p ON p.id = sjr.worker_user_id
    JOIN public.shops sh ON sh.id = sjr.shop_id
    WHERE sjr.shop_id = p_shop_id
    ORDER BY sjr.created_at DESC
    LIMIT 100
  ) r;

  RETURN jsonb_build_object('success', true, 'requests', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_staff_joining_request(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_req public.staff_joining_requests%ROWTYPE;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  SELECT * INTO v_req FROM public.staff_joining_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Invitation not found.');
  END IF;

  IF NOT public.is_shop_owner(v_req.shop_id) AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Not authorized to revoke this invitation.');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATE', 'message', 'Only pending invitations can be revoked.');
  END IF;

  UPDATE public.staff_joining_requests
  SET status = 'revoked', revoked_at = timezone('utc'::text, now()), updated_at = timezone('utc'::text, now())
  WHERE id = p_request_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_caller, 'STAFF_JOINING_REQUEST_REVOKED', 'staff_joining_requests', p_request_id::text, jsonb_build_object('shop_id', v_req.shop_id));

  RETURN jsonb_build_object('success', true, 'id', p_request_id, 'message', 'Invitation revoked.');
END;
$$;

CREATE OR REPLACE FUNCTION public.get_staff_joining_requests()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof_id UUID;
  v_joining JSONB;
  v_access JSONB;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'joining_requests', '[]'::jsonb, 'access_requests', '[]'::jsonb);
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);

  UPDATE public.staff_joining_requests
  SET status = 'expired', updated_at = timezone('utc'::text, now())
  WHERE worker_user_id = v_uid
    AND status = 'pending'
    AND expires_at <= timezone('utc'::text, now());

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_joining
  FROM (
    SELECT
      sjr.id,
      sjr.shop_id,
      sh.name AS shop_name,
      sh.logo_url AS shop_logo_url,
      sh.address AS shop_address,
      op.full_name AS owner_name,
      sjr.proposed_role,
      sjr.message,
      sjr.status,
      sjr.created_at,
      sjr.expires_at
    FROM public.staff_joining_requests sjr
    JOIN public.shops sh ON sh.id = sjr.shop_id
    LEFT JOIN public.profiles op ON op.id = sjr.owner_id
    WHERE sjr.worker_user_id = v_uid
    ORDER BY
      CASE WHEN sjr.status = 'pending' THEN 0 ELSE 1 END,
      sjr.created_at DESC
    LIMIT 50
  ) r;

  SELECT COALESCE(jsonb_agg(row_to_json(a)::jsonb), '[]'::jsonb) INTO v_access
  FROM (
    SELECT
      ar.id,
      ar.shop_id,
      COALESCE(sh.name, 'Salon Owner') AS shop_name,
      op.full_name AS owner_name,
      ar.status,
      ar.requested_at,
      ar.expires_at,
      ar.responded_at
    FROM public.professional_profile_access_requests ar
    LEFT JOIN public.shops sh ON sh.id = ar.shop_id
    LEFT JOIN public.profiles op ON op.id = ar.owner_id
    WHERE ar.professional_id = v_prof_id
    ORDER BY
      CASE WHEN ar.status = 'pending' THEN 0 ELSE 1 END,
      ar.requested_at DESC
    LIMIT 50
  ) a;

  RETURN jsonb_build_object(
    'success', true,
    'joining_requests', v_joining,
    'access_requests', v_access
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_staff_joining_request(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_req public.staff_joining_requests%ROWTYPE;
  v_shop public.shops%ROWTYPE;
  v_old_shop_id UUID;
  v_has_in_service BOOLEAN := false;
  v_staff_name TEXT;
  v_barber_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  SELECT * INTO v_req FROM public.staff_joining_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.worker_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Joining request not found.');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATE', 'message', 'This joining request is no longer active.');
  END IF;

  IF v_req.expires_at <= v_now THEN
    UPDATE public.staff_joining_requests SET status = 'expired', updated_at = v_now WHERE id = p_request_id;
    RETURN jsonb_build_object('success', false, 'error', 'EXPIRED', 'message', 'This joining request has expired.');
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = v_req.shop_id;
  IF NOT FOUND OR v_shop.status <> 'approved' THEN
    RETURN jsonb_build_object('success', false, 'error', 'SHOP_UNAVAILABLE', 'message', 'This salon is not currently available.');
  END IF;

  -- Safety check: block transfer if worker has an active customer in their chair
  SELECT EXISTS (
    SELECT 1
    FROM public.queue_entries q
    JOIN public.barbers b ON b.id = q.barber_id
    WHERE b.user_id = v_uid
      AND q.status = 'in_service'
  ) INTO v_has_in_service;

  IF v_has_in_service THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'ACTIVE_SERVICE',
      'message', 'Please complete your active customer service before switching salons.'
    );
  END IF;

  SELECT shop_id INTO v_old_shop_id
  FROM public.shop_staff
  WHERE user_id = v_uid
  LIMIT 1;

  -- Preserve previous employment record cleanly (never delete!)
  UPDATE public.staff_employment_history
  SET status = 'transferred',
      left_at = v_now,
      updated_at = v_now
  WHERE professional_id = v_req.professional_id
    AND status = 'active'
    AND shop_id <> v_req.shop_id;

  -- Move active shop assignment atomically while preserving permanent Worker ID, ratings & history
  DELETE FROM public.shop_staff WHERE user_id = v_uid AND shop_id <> v_req.shop_id;

  INSERT INTO public.shop_staff (shop_id, user_id, role)
  VALUES (v_req.shop_id, v_uid, v_req.proposed_role)
  ON CONFLICT (shop_id, user_id) DO UPDATE SET role = EXCLUDED.role;

  SELECT full_name INTO v_staff_name FROM public.profiles WHERE id = v_uid;

  SELECT id INTO v_barber_id
  FROM public.barbers
  WHERE shop_id = v_req.shop_id AND user_id = v_uid
  LIMIT 1;

  IF v_barber_id IS NULL THEN
    INSERT INTO public.barbers (shop_id, user_id, name, is_active)
    VALUES (v_req.shop_id, v_uid, COALESCE(NULLIF(trim(v_staff_name), ''), 'Stylist'), true)
    RETURNING id INTO v_barber_id;
  ELSE
    UPDATE public.barbers SET is_active = true WHERE id = v_barber_id;
  END IF;

  -- Record new active employment period (preserves old periods if worker rejoined same salon)
  IF NOT EXISTS (
    SELECT 1 FROM public.staff_employment_history
    WHERE professional_id = v_req.professional_id
      AND shop_id = v_req.shop_id
      AND status = 'active'
  ) THEN
    INSERT INTO public.staff_employment_history (
      professional_id, user_id, shop_id, barber_id, role, joined_at, status, verification_source
    ) VALUES (
      v_req.professional_id, v_uid, v_req.shop_id, v_barber_id, v_req.proposed_role, v_now, 'active', 'joining_request'
    );
  END IF;

  UPDATE public.staff_joining_requests
  SET status = 'accepted', responded_at = v_now, updated_at = v_now
  WHERE id = p_request_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'STAFF_JOINING_REQUEST_ACCEPTED', 'staff_joining_requests', p_request_id::text, jsonb_build_object(
    'new_shop_id', v_req.shop_id,
    'old_shop_id', v_old_shop_id,
    'proposed_role', v_req.proposed_role
  ));

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', v_req.shop_id,
    'shop_name', v_shop.name,
    'staff_role', v_req.proposed_role,
    'message', 'You have joined ' || v_shop.name || '. Your Worker ID, ratings and history have been preserved.'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.decline_staff_joining_request(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_req public.staff_joining_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Sign in required.');
  END IF;

  SELECT * INTO v_req FROM public.staff_joining_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.worker_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Joining request not found.');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATE', 'message', 'This request is no longer pending.');
  END IF;

  UPDATE public.staff_joining_requests
  SET status = 'declined', responded_at = v_now, updated_at = v_now
  WHERE id = p_request_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'STAFF_JOINING_REQUEST_DECLINED', 'staff_joining_requests', p_request_id::text, jsonb_build_object('shop_id', v_req.shop_id));

  RETURN jsonb_build_object('success', true, 'message', 'Joining request declined.');
END;
$$;

-- ============================================================================
-- 10. ADMIN CONTROLS: SEARCH PROFESSIONALS & VERIFY WITH DOCUMENTED REASON
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_search_professionals(
  p_query TEXT DEFAULT '',
  p_status TEXT DEFAULT 'all'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
  v_q TEXT := UPPER(trim(COALESCE(p_query, '')));
  v_rows JSONB;
BEGIN
  IF v_scope IS NULL OR NOT (
    public.has_admin_permission('accounts.view')
    OR public.has_admin_permission('trust.view')
    OR v_scope = 'super_admin'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'professionals', '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT
      pp.id,
      pp.professional_code AS worker_id,
      p.full_name,
      pp.designation,
      pp.is_verified,
      pp.verification_status,
      pp.is_discoverable,
      pp.availability_status,
      pps.professional_score,
      pps.star_average,
      COALESCE(pps.verified_review_count, 0) AS verified_review_count,
      (SELECT COUNT(DISTINCT seh.shop_id)::integer FROM public.staff_employment_history seh WHERE seh.professional_id = pp.id) AS shops_worked,
      (SELECT COUNT(*)::integer FROM public.staff_joining_requests sjr WHERE sjr.professional_id = pp.id AND sjr.status = 'pending') AS pending_requests,
      public.compute_verified_experience_months(pp.id) AS verified_experience_months
    FROM public.professional_profiles pp
    JOIN public.profiles p ON p.id = pp.user_id
    LEFT JOIN public.professional_performance_scores pps ON pps.professional_id = pp.id
    WHERE (
      v_q = ''
      OR UPPER(pp.professional_code) LIKE '%' || v_q || '%'
      OR UPPER(COALESCE(p.full_name, '')) LIKE '%' || v_q || '%'
    )
    AND (
      p_status = 'all'
      OR pp.verification_status = p_status
    )
    ORDER BY pp.updated_at DESC
    LIMIT 100
  ) r;

  RETURN jsonb_build_object('success', true, 'professionals', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_professional_verification(
  p_professional_id UUID,
  p_status TEXT,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_prof public.professional_profiles%ROWTYPE;
  v_clean_reason TEXT := trim(COALESCE(p_reason, ''));
BEGIN
  IF v_scope IS NULL OR NOT (
    v_scope = 'super_admin'
    OR public.has_admin_permission('fraud.manage')
    OR public.has_admin_permission('accounts.suspend')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Verification permission required.');
  END IF;

  IF p_status NOT IN ('unverified', 'pending', 'verified', 'flagged', 'suspended') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_STATUS', 'message', 'Invalid verification status.');
  END IF;

  IF length(v_clean_reason) < 5 THEN
    RETURN jsonb_build_object('success', false, 'error', 'REASON_REQUIRED', 'message', 'Please enter a documented reason (minimum 5 characters).');
  END IF;

  SELECT * INTO v_prof FROM public.professional_profiles WHERE id = p_professional_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Professional record not found.');
  END IF;

  UPDATE public.professional_profiles
  SET verification_status = p_status,
      is_verified = (p_status = 'verified'),
      verified_by = CASE WHEN p_status = 'verified' THEN v_admin_id ELSE verified_by END,
      verified_at = CASE WHEN p_status = 'verified' THEN timezone('utc'::text, now()) ELSE verified_at END,
      updated_at = timezone('utc'::text, now())
  WHERE id = p_professional_id;

  INSERT INTO public.professional_verification_logs (professional_id, admin_id, previous_status, new_status, reason)
  VALUES (p_professional_id, v_admin_id, v_prof.verification_status, p_status, v_clean_reason);

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_admin_id, 'PROF_VERIFICATION_UPDATED', 'professional_profiles', p_professional_id::text, jsonb_build_object(
    'worker_id', v_prof.professional_code,
    'previous_status', v_prof.verification_status,
    'new_status', p_status,
    'reason', v_clean_reason
  ));

  RETURN jsonb_build_object('success', true, 'professional_id', p_professional_id, 'verification_status', p_status);
END;
$$;

-- ============================================================================
-- 11. FUNCTION GRANTS (AUTHENTICATED ONLY; REVOKE FROM PUBLIC & ANON)
-- ============================================================================
REVOKE ALL ON FUNCTION public.ensure_professional_profile_for_user(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.compute_verified_experience_months(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_worker_search_rate_limit(UUID) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_my_professional_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_professional_profile() TO authenticated;

REVOKE ALL ON FUNCTION public.update_my_professional_privacy(BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_professional_privacy(BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, TEXT, TEXT, INTEGER) TO authenticated;

REVOKE ALL ON FUNCTION public.search_staff_by_worker_id(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_staff_by_worker_id(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_professional_profile(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_professional_profile(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_staff_employment_history(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staff_employment_history(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_staff_performance_summary(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staff_performance_summary(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.request_professional_profile_access(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_professional_profile_access(TEXT, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.respond_professional_profile_access(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_professional_profile_access(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.send_staff_joining_request(TEXT, UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_staff_joining_request(TEXT, UUID, TEXT, TEXT, INTEGER) TO authenticated;

REVOKE ALL ON FUNCTION public.get_owner_joining_requests(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_owner_joining_requests(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.revoke_staff_joining_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_staff_joining_request(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_staff_joining_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staff_joining_requests() TO authenticated;

REVOKE ALL ON FUNCTION public.accept_staff_joining_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_staff_joining_request(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.decline_staff_joining_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decline_staff_joining_request(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_search_professionals(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_search_professionals(TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_professional_verification(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_professional_verification(UUID, TEXT, TEXT) TO authenticated;



-- ============================================================================
-- 20261221000001_soft_staff_removal_and_fk_safety.sql
-- ============================================================================
-- Trimly Safe Soft Staff Removal & Foreign Key Integrity Fix
-- Migration: 20261221000001_soft_staff_removal_and_fk_safety.sql
--
-- Root cause fixed:
--   owner_release_staff_from_shop() and staff_leave_shop() previously executed
--   `DELETE FROM public.barbers`, which violated foreign key constraints
--   (staff_breaks_barber_id_fkey, payment_orders_barber_id_fkey) whenever the
--   worker had any historical break or payment record.
--
-- Solution:
--   Non-destructive soft removal. Marks public.barbers row as membership_status='former'
--   and is_active=false, records removed_at / removed_by / removal_reason, auto-closes
--   any open staff_breaks row while preserving all break history, checks active queue
--   and upcoming appointments, removes only the selected salon's shop_staff membership,
--   updates staff_employment_history, notifies the worker, and logs an audit entry.
--   NEVER deletes barbers, profiles, professional_profiles, reviews, breaks, or payments.

-- ============================================================================
-- 1. ADDITIVE MEMBERSHIP LIFECYCLE COLUMNS
-- ============================================================================
ALTER TABLE public.barbers
  ADD COLUMN IF NOT EXISTS membership_status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS removed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS removal_reason TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'barbers_membership_status_check'
  ) THEN
    ALTER TABLE public.barbers
      ADD CONSTRAINT barbers_membership_status_check
      CHECK (membership_status IN ('active', 'inactive', 'former'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_barbers_shop_membership
  ON public.barbers(shop_id, membership_status);

ALTER TABLE public.staff_employment_history
  ADD COLUMN IF NOT EXISTS removed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS removal_reason TEXT;

-- ============================================================================
-- 2. PREVENT FORMER STAFF FROM REACTIVATING THEIR OLD SALON CHAIR
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_chair_state(chair uuid, action text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  b public.barbers;
BEGIN
  SELECT * INTO STRICT b FROM public.barbers WHERE id = chair AND user_id = auth.uid() FOR UPDATE;
  IF NOT public.account_active() OR NOT public.is_shop_staff(b.shop_id) THEN
    RAISE EXCEPTION 'You do not have permission to perform this action.';
  END IF;
  IF COALESCE(b.membership_status, 'active') = 'former' THEN
    RAISE EXCEPTION 'This worker is already inactive.';
  END IF;

  IF action = 'resume' THEN
    UPDATE public.staff_breaks
      SET ended_at = now()
      WHERE barber_id = chair AND user_id = auth.uid() AND ended_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Contact your owner to activate this chair.';
    END IF;
  ELSE
    IF NOT b.is_active OR EXISTS (
      SELECT 1 FROM public.queue_entries WHERE barber_id = chair AND status = 'in_service'
    ) THEN
      RAISE EXCEPTION 'Finish active service first.';
    END IF;
    INSERT INTO public.staff_breaks (shop_id, user_id, barber_id, kind)
    VALUES (b.shop_id, auth.uid(), chair, action);
  END IF;

  UPDATE public.barbers
    SET is_active = (action = 'resume'),
        membership_status = CASE WHEN action = 'resume' THEN 'active' ELSE 'inactive' END
    WHERE id = chair;
END;
$$;

REVOKE ALL ON FUNCTION public.set_chair_state(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_chair_state(uuid, text) TO authenticated;

-- ============================================================================
-- 3. PRE-REMOVAL PREVIEW RPC (PHOTO, WORKER ID, JOIN DATE, ACTIVE BOOKINGS)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_staff_removal_preview(
  p_shop_id UUID,
  p_barber_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_barber public.barbers%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_worker_id TEXT;
  v_joined_at TIMESTAMPTZ;
  v_completed_services INTEGER := 0;
  v_active_queue INTEGER := 0;
  v_active_appointments INTEGER := 0;
  v_on_break BOOLEAN := false;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  IF p_shop_id IS NULL OR NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You do not have permission to perform this action.');
  END IF;

  SELECT * INTO v_barber FROM public.barbers WHERE id = p_barber_id AND shop_id = p_shop_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Staff member not found in this salon.');
  END IF;

  IF v_barber.user_id IS NOT NULL THEN
    SELECT * INTO v_profile FROM public.profiles WHERE id = v_barber.user_id;
    SELECT professional_code INTO v_worker_id
    FROM public.professional_profiles
    WHERE user_id = v_barber.user_id;

    SELECT created_at INTO v_joined_at
    FROM public.shop_staff
    WHERE shop_id = p_shop_id AND user_id = v_barber.user_id
    LIMIT 1;
  END IF;

  SELECT COUNT(*)::integer INTO v_completed_services
  FROM public.queue_entries
  WHERE shop_id = p_shop_id
    AND barber_id = p_barber_id
    AND status = 'completed';

  SELECT COUNT(*)::integer INTO v_active_queue
  FROM public.queue_entries
  WHERE shop_id = p_shop_id
    AND barber_id = p_barber_id
    AND status IN ('waiting', 'called', 'skipped', 'in_service');

  SELECT COUNT(*)::integer INTO v_active_appointments
  FROM public.appointments
  WHERE shop_id = p_shop_id
    AND assigned_stylist_id = p_barber_id
    AND appointment_status IN ('pending_payment', 'confirmed', 'checked_in', 'in_service')
    AND appointment_end > timezone('utc'::text, now());

  SELECT EXISTS (
    SELECT 1 FROM public.staff_breaks
    WHERE barber_id = p_barber_id AND ended_at IS NULL
  ) INTO v_on_break;

  RETURN jsonb_build_object(
    'success', true,
    'barber_id', v_barber.id,
    'staff_user_id', v_barber.user_id,
    'worker_name', COALESCE(NULLIF(trim(v_profile.full_name), ''), v_barber.name),
    'avatar_url', v_profile.avatar_url,
    'worker_id', v_worker_id,
    'joined_at', COALESCE(v_joined_at, v_barber.created_at),
    'completed_services', v_completed_services,
    'active_queue_count', v_active_queue,
    'active_appointment_count', v_active_appointments,
    'has_active_bookings', (v_active_queue + v_active_appointments) > 0,
    'on_active_break', v_on_break,
    'membership_status', COALESCE(v_barber.membership_status, 'active')
  );
END;
$$;

-- ============================================================================
-- 4. SAFE TRANSACTIONAL OWNER SOFT-REMOVAL RPC (NO DELETE FROM barbers!)
-- ============================================================================
DROP FUNCTION IF EXISTS public.owner_release_staff_from_shop(UUID, UUID, UUID);

CREATE OR REPLACE FUNCTION public.owner_release_staff_from_shop(
  p_shop_id UUID,
  p_barber_id UUID DEFAULT NULL,
  p_staff_id UUID DEFAULT NULL,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_barber public.barbers%ROWTYPE;
  v_barber_id UUID := p_barber_id;
  v_staff_user_id UUID := NULL;
  v_shop_name TEXT;
  v_worker_id TEXT;
  v_clean_reason TEXT := NULLIF(left(trim(COALESCE(p_reason, '')), 400), '');
  v_active_queue INTEGER := 0;
  v_active_appointments INTEGER := 0;
  v_closed_breaks INTEGER := 0;
  v_had_active_row BOOLEAN := false;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHENTICATED',
      'message', 'Please sign in again.'
    );
  END IF;

  IF p_shop_id IS NULL OR NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'FORBIDDEN',
      'message', 'You do not have permission to perform this action.'
    );
  END IF;

  SELECT name INTO v_shop_name FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'SHOP_NOT_FOUND',
      'message', 'Selected salon not found.'
    );
  END IF;

  IF p_barber_id IS NOT NULL THEN
    SELECT * INTO v_barber
    FROM public.barbers
    WHERE id = p_barber_id AND shop_id = p_shop_id
    FOR UPDATE;
    IF FOUND THEN
      v_barber_id := v_barber.id;
      v_staff_user_id := v_barber.user_id;
    END IF;
  END IF;

  IF p_staff_id IS NOT NULL AND v_staff_user_id IS NULL THEN
    SELECT user_id INTO v_staff_user_id
    FROM public.shop_staff
    WHERE id = p_staff_id AND shop_id = p_shop_id;
  END IF;

  IF v_barber_id IS NULL AND v_staff_user_id IS NOT NULL THEN
    SELECT * INTO v_barber
    FROM public.barbers
    WHERE shop_id = p_shop_id AND user_id = v_staff_user_id
    ORDER BY created_at DESC
    LIMIT 1
    FOR UPDATE;
    IF FOUND THEN
      v_barber_id := v_barber.id;
    END IF;
  END IF;

  IF v_barber_id IS NULL AND v_staff_user_id IS NULL AND p_staff_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'NOT_FOUND',
      'message', 'Staff member not found in this salon.'
    );
  END IF;

  -- Duplicate removal protection
  IF v_barber_id IS NOT NULL AND COALESCE(v_barber.membership_status, 'active') = 'former' THEN
    IF v_staff_user_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.shop_staff WHERE shop_id = p_shop_id AND user_id = v_staff_user_id
    ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'ALREADY_INACTIVE',
        'message', 'This worker is already inactive.'
      );
    END IF;
  END IF;

  -- Check ALL active queue assignments (in_service, waiting, called, skipped)
  SELECT COUNT(*)::integer INTO v_active_queue
  FROM public.queue_entries qe
  WHERE qe.shop_id = p_shop_id
    AND qe.status IN ('waiting', 'called', 'skipped', 'in_service')
    AND (
      (v_barber_id IS NOT NULL AND qe.barber_id = v_barber_id)
      OR (
        v_staff_user_id IS NOT NULL
        AND qe.barber_id IN (
          SELECT b.id FROM public.barbers b
          WHERE b.shop_id = p_shop_id AND b.user_id = v_staff_user_id
        )
      )
    );

  -- Check ALL upcoming/active appointments assigned to this worker
  SELECT COUNT(*)::integer INTO v_active_appointments
  FROM public.appointments a
  WHERE a.shop_id = p_shop_id
    AND a.appointment_status IN ('pending_payment', 'confirmed', 'checked_in', 'in_service')
    AND a.appointment_end > v_now
    AND (
      (v_barber_id IS NOT NULL AND a.assigned_stylist_id = v_barber_id)
      OR (
        v_staff_user_id IS NOT NULL
        AND a.assigned_stylist_id IN (
          SELECT b.id FROM public.barbers b
          WHERE b.shop_id = p_shop_id AND b.user_id = v_staff_user_id
        )
      )
    );

  IF (v_active_queue + v_active_appointments) > 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'ACTIVE_BOOKINGS',
      'message', 'This staff member has active bookings. Please reassign or complete them before removing the staff member.',
      'active_queue_count', v_active_queue,
      'active_appointment_count', v_active_appointments
    );
  END IF;

  -- Auto-close any open breaks WITHOUT deleting historical break records
  UPDATE public.staff_breaks
  SET ended_at = v_now
  WHERE shop_id = p_shop_id
    AND ended_at IS NULL
    AND (
      (v_barber_id IS NOT NULL AND barber_id = v_barber_id)
      OR (v_staff_user_id IS NOT NULL AND user_id = v_staff_user_id)
    );
  GET DIAGNOSTICS v_closed_breaks = ROW_COUNT;

  -- Soft-remove barber chair(s) for THIS salon only (preserves ALL foreign keys & history!)
  IF v_barber_id IS NOT NULL THEN
    UPDATE public.barbers
    SET is_active = false,
        membership_status = 'former',
        removed_at = v_now,
        removed_by = v_caller,
        removal_reason = v_clean_reason
    WHERE id = v_barber_id AND shop_id = p_shop_id;
    v_had_active_row := true;
  END IF;

  IF v_staff_user_id IS NOT NULL THEN
    UPDATE public.barbers
    SET is_active = false,
        membership_status = 'former',
        removed_at = COALESCE(removed_at, v_now),
        removed_by = COALESCE(removed_by, v_caller),
        removal_reason = COALESCE(removal_reason, v_clean_reason)
    WHERE shop_id = p_shop_id AND user_id = v_staff_user_id AND membership_status <> 'former';

    -- Remove salon operational access ONLY for this selected salon
    DELETE FROM public.shop_staff
    WHERE shop_id = p_shop_id AND user_id = v_staff_user_id;

    -- Preserve & close employment history record
    UPDATE public.staff_employment_history
    SET status = 'ended',
        left_at = v_now,
        removed_by = v_caller,
        removal_reason = v_clean_reason,
        updated_at = v_now
    WHERE user_id = v_staff_user_id
      AND shop_id = p_shop_id
      AND status = 'active';

    SELECT professional_code INTO v_worker_id
    FROM public.professional_profiles
    WHERE user_id = v_staff_user_id;

    -- Notify the removed worker (keeps personal account & permanent TR-ST ID!)
    INSERT INTO public.notifications (user_id, title, message, type, metadata)
    VALUES (
      v_staff_user_id,
      'Trimly',
      'You have been removed from ' || COALESCE(v_shop_name, 'a salon') || '. Your Trimly account, Worker ID, ratings and history remain preserved.',
      'staff_removed',
      jsonb_build_object(
        'event_key', 'staff_removed:' || p_shop_id::text || ':' || extract(epoch from v_now)::bigint::text,
        'shop_id', p_shop_id,
        'shop_name', v_shop_name,
        'worker_id', v_worker_id
      )
    )
    ON CONFLICT DO NOTHING;
  END IF;

  IF p_staff_id IS NOT NULL THEN
    DELETE FROM public.shop_staff
    WHERE id = p_staff_id AND shop_id = p_shop_id;
  END IF;

  -- Write immutable audit log
  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_caller,
    'STAFF_REMOVED_FROM_SALON',
    'shop_staff',
    COALESCE(v_staff_user_id, v_barber_id, p_staff_id)::text,
    jsonb_build_object(
      'shop_id', p_shop_id,
      'barber_id', v_barber_id,
      'staff_user_id', v_staff_user_id,
      'worker_id', v_worker_id,
      'removed_by', v_caller,
      'reason', v_clean_reason,
      'closed_breaks_count', v_closed_breaks,
      'initiated_by', 'owner',
      'soft_removed', true,
      'account_preserved', true
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'shop_id', p_shop_id,
    'barber_id', v_barber_id,
    'staff_user_id', v_staff_user_id,
    'worker_id', v_worker_id,
    'closed_breaks_count', v_closed_breaks,
    'had_active_row', v_had_active_row,
    'message', 'Staff member removed from your salon successfully.'
  );
END;
$$;

-- ============================================================================
-- 5. SAFE SOFT STAFF SELF-LEAVE RPC (NO DELETE FROM barbers!)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.staff_leave_shop(
  p_shop_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_shop_id UUID := p_shop_id;
  v_active_queue INTEGER := 0;
  v_active_appointments INTEGER := 0;
BEGIN
  IF v_user_id IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  IF v_shop_id IS NULL THEN
    SELECT shop_id INTO v_shop_id
    FROM public.shop_staff
    WHERE user_id = v_user_id
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  IF v_shop_id IS NULL THEN
    SELECT shop_id INTO v_shop_id
    FROM public.barbers
    WHERE user_id = v_user_id AND membership_status <> 'former'
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  IF v_shop_id IS NULL THEN
    RETURN jsonb_build_object('success', true, 'shop_id', NULL, 'message', 'You are not currently assigned to any shop.');
  END IF;

  SELECT COUNT(*)::integer INTO v_active_queue
  FROM public.queue_entries qe
  JOIN public.barbers b ON b.id = qe.barber_id
  WHERE qe.shop_id = v_shop_id
    AND b.shop_id = v_shop_id
    AND b.user_id = v_user_id
    AND qe.status IN ('waiting', 'called', 'skipped', 'in_service');

  SELECT COUNT(*)::integer INTO v_active_appointments
  FROM public.appointments a
  JOIN public.barbers b ON b.id = a.assigned_stylist_id
  WHERE a.shop_id = v_shop_id
    AND b.shop_id = v_shop_id
    AND b.user_id = v_user_id
    AND a.appointment_status IN ('pending_payment', 'confirmed', 'checked_in', 'in_service')
    AND a.appointment_end > v_now;

  IF (v_active_queue + v_active_appointments) > 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'ACTIVE_BOOKINGS',
      'message', 'This staff member has active bookings. Please reassign or complete them before leaving the salon.'
    );
  END IF;

  -- Auto-close open breaks without deleting historical break rows
  UPDATE public.staff_breaks
  SET ended_at = v_now
  WHERE shop_id = v_shop_id
    AND user_id = v_user_id
    AND ended_at IS NULL;

  -- Soft-remove barber chair so all historical FKs remain intact
  UPDATE public.barbers
  SET is_active = false,
      membership_status = 'former',
      removed_at = v_now,
      removed_by = v_user_id,
      removal_reason = 'Left salon voluntarily'
  WHERE shop_id = v_shop_id AND user_id = v_user_id;

  DELETE FROM public.shop_staff
  WHERE shop_id = v_shop_id AND user_id = v_user_id;

  UPDATE public.staff_employment_history
  SET status = 'ended',
      left_at = v_now,
      removed_by = v_user_id,
      removal_reason = 'Left salon voluntarily',
      updated_at = v_now
  WHERE user_id = v_user_id
    AND shop_id = v_shop_id
    AND status = 'active';

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_user_id,
    'STAFF_LEFT_OWNER_SHOP',
    'shop_staff',
    v_shop_id::text,
    jsonb_build_object(
      'shop_id', v_shop_id,
      'staff_user_id', v_user_id,
      'initiated_by', 'staff',
      'soft_removed', true,
      'account_preserved', true
    )
  );

  RETURN jsonb_build_object('success', true, 'shop_id', v_shop_id);
END;
$$;

-- ============================================================================
-- 6. REACTIVATING FORMER BARBER ROW CLEANLY WHEN ACCEPTING A NEW JOIN REQUEST
-- ============================================================================
CREATE OR REPLACE FUNCTION public.trg_barber_reactivate_reset_removal()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Whenever a former worker rejoins via accepted invitation or join code and
  -- is set back to is_active=true by an authoritative server path, clear removal fields
  -- only if membership_status is explicitly restored to 'active'.
  IF NEW.membership_status = 'active' AND OLD.membership_status = 'former' THEN
    NEW.removed_at := NULL;
    NEW.removed_by := NULL;
    NEW.removal_reason := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_barbers_reactivate_cleanup ON public.barbers;
CREATE TRIGGER trg_barbers_reactivate_cleanup
  BEFORE UPDATE OF membership_status ON public.barbers
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_barber_reactivate_reset_removal();

-- Update accept_staff_joining_request to restore membership_status='active' on rejoin
DO $$
DECLARE
  v_src TEXT;
BEGIN
  SELECT pg_get_functiondef('public.accept_staff_joining_request(uuid)'::regprocedure) INTO v_src;
  IF v_src IS NOT NULL AND v_src LIKE '%UPDATE public.barbers SET is_active = true WHERE id = v_barber_id;%' THEN
    v_src := replace(
      v_src,
      'UPDATE public.barbers SET is_active = true WHERE id = v_barber_id;',
      'UPDATE public.barbers SET is_active = true, membership_status = ''active'', removed_at = NULL, removed_by = NULL, removal_reason = NULL WHERE id = v_barber_id;'
    );
    EXECUTE v_src;
  END IF;
EXCEPTION WHEN undefined_function THEN
  NULL;
END $$;

-- Update staff_redeem_shop_join_code to also reset membership_status='active' on rejoin
DO $$
DECLARE
  v_src TEXT;
BEGIN
  SELECT pg_get_functiondef('public.staff_redeem_shop_join_code(text)'::regprocedure) INTO v_src;
  IF v_src IS NOT NULL AND v_src LIKE '%SET is_active = true,%' THEN
    v_src := replace(
      v_src,
      'SET is_active = true,',
      'SET is_active = true, membership_status = ''active'', removed_at = NULL, removed_by = NULL, removal_reason = NULL,'
    );
    EXECUTE v_src;
  END IF;
EXCEPTION WHEN undefined_function THEN
  NULL;
END $$;

REVOKE ALL ON FUNCTION public.get_staff_removal_preview(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staff_removal_preview(UUID, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_release_staff_from_shop(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_release_staff_from_shop(UUID, UUID, UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.staff_leave_shop(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_leave_shop(UUID) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';



-- ============================================================================
-- 20261221000002_fix_worker_profile_qes_column.sql
-- ============================================================================
-- Trimly Fix: Worker ID Search `column qes.barber_id does not exist`
-- Forward Migration: 20261221000002_fix_worker_profile_qes_column.sql
--
-- Root cause:
--   In public.get_professional_profile(), two queries on public.queue_entry_services (alias qes)
--   referenced qes.barber_id, which does not exist. The actual FK column referencing
--   public.barbers(id) is qes.assigned_stylist_id (20261214000001_salon_upgrade.sql:484).
--
-- Additional improvements:
--   - Uses COALESCE(NULLIF(trim(qes.service_name_snapshot), ''), s.name, 'Service') with LEFT JOIN
--     so historical completed services remain intact even if a salon later deletes/renames a service.
--   - Excludes cancelled queue_entry_services rows from counts and skill breakdowns.
--   - Wraps statistics calculation in a resilient block so basic permitted worker profile still
--     returns cleanly with stats_unavailable=true if statistics ever fail.
--   - Preserves all existing data, RLS policies, privacy controls, and permanent TR-ST Worker IDs.

CREATE OR REPLACE FUNCTION public.get_professional_profile(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_is_admin BOOLEAN := false;
  v_clean TEXT;
  v_prof public.professional_profiles%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_score public.professional_performance_scores%ROWTYPE;
  v_already_member BOOLEAN := false;
  v_has_approved_access BOOLEAN := false;
  v_access_status TEXT := 'none';
  v_pending_invite_id UUID;
  v_exp_months INTEGER := 0;
  v_shops_worked INTEGER := 0;
  v_total_completed_services INTEGER := 0;
  v_lifetime_unique INTEGER := 0;
  v_lifetime_repeat INTEGER := 0;
  v_lifetime_repeat_ratio NUMERIC(5,2);
  v_90d_unique INTEGER := 0;
  v_90d_repeat INTEGER := 0;
  v_90d_repeat_ratio NUMERIC(5,2);
  v_shop_unique INTEGER := 0;
  v_shop_repeat INTEGER := 0;
  v_shop_repeat_ratio NUMERIC(5,2);
  v_completed_visits INTEGER := 0;
  v_recommend_pct NUMERIC(5,2);
  v_skills JSONB := '[]'::jsonb;
  v_history JSONB := '[]'::jsonb;
  v_reviews JSONB := '[]'::jsonb;
  v_rating_dist JSONB := '{}'::jsonb;
  v_can_view_perf BOOLEAN := false;
  v_can_view_skills BOOLEAN := false;
  v_can_view_history BOOLEAN := false;
  v_can_view_photo BOOLEAN := false;
  v_current_designation TEXT;
  v_stats_unavailable BOOLEAN := false;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHENTICATED',
      'message', 'Please sign in again.'
    );
  END IF;

  v_is_admin := public.has_admin_permission('trust.view')
    OR public.has_admin_permission('accounts.view')
    OR public.is_admin();

  IF NOT v_is_admin AND (p_shop_id IS NULL OR NOT public.is_shop_owner(p_shop_id)) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'FORBIDDEN',
      'message', 'You must select a salon you own.'
    );
  END IF;

  v_clean := UPPER(REGEXP_REPLACE(COALESCE(p_worker_id, ''), '\s+', '', 'g'));
  IF v_clean !~ '^TR-ST-[0-9]{4,10}$' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_FORMAT',
      'message', 'Invalid Worker ID.'
    );
  END IF;

  SELECT * INTO v_prof
  FROM public.professional_profiles
  WHERE UPPER(professional_code) = v_clean;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_prof.user_id;
  IF NOT FOUND OR COALESCE(v_profile.account_state, 'active') <> 'active' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  IF v_prof.verification_status = 'suspended' AND NOT v_is_admin THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  IF p_shop_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.shop_staff ss
      WHERE ss.shop_id = p_shop_id AND ss.user_id = v_prof.user_id
    ) INTO v_already_member;

    SELECT id INTO v_pending_invite_id
    FROM public.staff_joining_requests
    WHERE professional_id = v_prof.id
      AND shop_id = p_shop_id
      AND status = 'pending'
      AND expires_at > timezone('utc'::text, now())
    LIMIT 1;
  END IF;

  SELECT status INTO v_access_status
  FROM public.professional_profile_access_requests
  WHERE professional_id = v_prof.id
    AND owner_id = v_caller
    AND (status <> 'approved' OR expires_at > timezone('utc'::text, now()))
  ORDER BY requested_at DESC
  LIMIT 1;

  v_access_status := COALESCE(v_access_status, 'none');
  v_has_approved_access := (v_access_status = 'approved');

  IF NOT v_prof.is_discoverable
     AND NOT v_already_member
     AND NOT v_is_admin
     AND NOT v_has_approved_access THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  v_can_view_photo := v_prof.show_photo OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_skills := v_prof.show_skills OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_perf := v_prof.show_performance_summary OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_history := v_prof.show_employment_history OR v_already_member OR v_is_admin OR v_has_approved_access;

  SELECT COALESCE(
    v_prof.designation,
    (SELECT ss.role FROM public.shop_staff ss WHERE ss.user_id = v_prof.user_id ORDER BY ss.created_at DESC LIMIT 1),
    'barber'
  ) INTO v_current_designation;

  BEGIN
    v_exp_months := public.compute_verified_experience_months(v_prof.id);
    SELECT COUNT(DISTINCT shop_id)::integer INTO v_shops_worked
    FROM public.staff_employment_history
    WHERE professional_id = v_prof.id;
  EXCEPTION WHEN OTHERS THEN
    v_exp_months := 0;
    v_shops_worked := 0;
  END;

  -- Resilient performance & visit statistics block (never blocks basic permitted profile)
  BEGIN
    SELECT * INTO v_score
    FROM public.professional_performance_scores
    WHERE professional_id = v_prof.id;

    IF NOT FOUND THEN
      BEGIN
        PERFORM public.recalculate_professional_score(v_prof.id);
        SELECT * INTO v_score
        FROM public.professional_performance_scores
        WHERE professional_id = v_prof.id;
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END IF;

    -- Lifetime, 90-day, and current-salon repeat ratios (deduplicated by queue_entries.id)
    WITH all_visits AS (
      SELECT DISTINCT q.id AS visit_id, q.shop_id, q.customer_id, q.completed_at
      FROM public.queue_entries q
      JOIN public.barbers b ON b.id = q.barber_id
      WHERE b.user_id = v_prof.user_id
        AND q.status = 'completed'
        AND q.customer_id IS NOT NULL
    ),
    life_c AS (
      SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt FROM all_visits GROUP BY customer_id
    ),
    d90_c AS (
      SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
      FROM all_visits
      WHERE completed_at >= now() - interval '90 days'
      GROUP BY customer_id
    ),
    shop_c AS (
      SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
      FROM all_visits
      WHERE p_shop_id IS NOT NULL AND shop_id = p_shop_id
      GROUP BY customer_id
    )
    SELECT
      (SELECT COUNT(DISTINCT visit_id)::integer FROM all_visits),
      (SELECT COUNT(*)::integer FROM life_c),
      (SELECT COUNT(*)::integer FROM life_c WHERE cnt >= 2),
      (SELECT COUNT(*)::integer FROM d90_c),
      (SELECT COUNT(*)::integer FROM d90_c WHERE cnt >= 2),
      (SELECT COUNT(*)::integer FROM shop_c),
      (SELECT COUNT(*)::integer FROM shop_c WHERE cnt >= 2)
    INTO v_completed_visits, v_lifetime_unique, v_lifetime_repeat,
         v_90d_unique, v_90d_repeat, v_shop_unique, v_shop_repeat;

    IF v_lifetime_unique > 0 THEN
      v_lifetime_repeat_ratio := ROUND((v_lifetime_repeat::numeric / v_lifetime_unique) * 100, 1);
    END IF;
    IF v_90d_unique > 0 THEN
      v_90d_repeat_ratio := ROUND((v_90d_repeat::numeric / v_90d_unique) * 100, 1);
    END IF;
    IF v_shop_unique > 0 THEN
      v_shop_repeat_ratio := ROUND((v_shop_repeat::numeric / v_shop_unique) * 100, 1);
    END IF;

    -- FIXED: public.queue_entry_services uses `assigned_stylist_id`, NOT `barber_id`
    SELECT COUNT(*)::integer INTO v_total_completed_services
    FROM public.queue_entry_services qes
    JOIN public.queue_entries q ON q.id = qes.queue_entry_id
    LEFT JOIN public.barbers b ON b.id = COALESCE(qes.assigned_stylist_id, q.barber_id)
    WHERE b.user_id = v_prof.user_id
      AND q.status = 'completed'
      AND COALESCE(qes.service_status, 'completed') <> 'cancelled';

    IF v_total_completed_services < v_completed_visits THEN
      v_total_completed_services := v_completed_visits;
    END IF;

    -- Skills breakdown using verified completed service snapshots (no fabricated ratings)
    IF v_can_view_skills THEN
      WITH svc_stats AS (
        SELECT
          COALESCE(NULLIF(trim(qes.service_name_snapshot), ''), s.name, 'Service') AS service_name,
          COUNT(*)::integer AS completed_count
        FROM public.queue_entry_services qes
        JOIN public.queue_entries q ON q.id = qes.queue_entry_id
        LEFT JOIN public.services s ON s.id = qes.service_id
        LEFT JOIN public.barbers b ON b.id = COALESCE(qes.assigned_stylist_id, q.barber_id)
        WHERE b.user_id = v_prof.user_id
          AND q.status = 'completed'
          AND COALESCE(qes.service_status, 'completed') <> 'cancelled'
        GROUP BY COALESCE(NULLIF(trim(qes.service_name_snapshot), ''), s.name, 'Service')
        ORDER BY completed_count DESC
        LIMIT 20
      )
      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'service_name', service_name,
          'completed_count', completed_count,
          'avg_rating', NULL,
          'performance_pct', NULL
        )
      ), '[]'::jsonb) INTO v_skills
      FROM svc_stats;
    END IF;

    -- Anonymized stylist reviews & recommendation rate
    IF v_can_view_perf THEN
      SELECT
        ROUND(AVG(CASE WHEN overall_satisfaction >= 4 THEN 100.0 ELSE 0.0 END)::numeric, 1)
      INTO v_recommend_pct
      FROM public.stylist_reviews
      WHERE professional_id = v_prof.id
        AND overall_satisfaction IS NOT NULL;

      SELECT jsonb_build_object(
        '5', COUNT(*) FILTER (WHERE rating = 5),
        '4', COUNT(*) FILTER (WHERE rating = 4),
        '3', COUNT(*) FILTER (WHERE rating = 3),
        '2', COUNT(*) FILTER (WHERE rating = 2),
        '1', COUNT(*) FILTER (WHERE rating = 1)
      ) INTO v_rating_dist
      FROM public.stylist_reviews
      WHERE professional_id = v_prof.id;

      SELECT COALESCE(jsonb_agg(row_to_json(rv)::jsonb), '[]'::jsonb) INTO v_reviews
      FROM (
        SELECT
          sr.id,
          sr.rating,
          sr.service_quality,
          sr.professional_behaviour,
          sr.hygiene,
          sr.communication,
          sr.overall_satisfaction,
          sr.comment,
          sr.created_at
        FROM public.stylist_reviews sr
        WHERE sr.professional_id = v_prof.id
        ORDER BY sr.created_at DESC
        LIMIT 25
      ) rv;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_stats_unavailable := true;
    v_skills := '[]'::jsonb;
    v_reviews := '[]'::jsonb;
    v_rating_dist := '{}'::jsonb;
  END;

  -- Employment history (only when permitted; independent of performance stats)
  IF v_can_view_history THEN
    BEGIN
      SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
      FROM (
        SELECT
          seh.id,
          sh.name AS shop_name,
          sh.logo_url AS shop_logo_url,
          seh.role,
          seh.joined_at,
          seh.left_at,
          seh.status,
          seh.verified_completed_services,
          seh.unique_customers_served,
          seh.repeat_customer_ratio,
          seh.rating_during_employment
        FROM public.staff_employment_history seh
        JOIN public.shops sh ON sh.id = seh.shop_id
        WHERE seh.professional_id = v_prof.id
        ORDER BY seh.joined_at DESC
      ) h;
    EXCEPTION WHEN OTHERS THEN
      v_history := '[]'::jsonb;
    END;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'already_member', v_already_member,
    'already_member_message', CASE WHEN v_already_member THEN 'This worker is already a member of your salon.' ELSE NULL END,
    'pending_joining_request_id', v_pending_invite_id,
    'access_status', v_access_status,
    'stats_unavailable', v_stats_unavailable,
    'worker', jsonb_build_object(
      'worker_id', v_prof.professional_code,
      'full_name', COALESCE(v_profile.full_name, 'Trimly Professional'),
      'avatar_url', CASE WHEN v_can_view_photo THEN v_profile.avatar_url ELSE NULL END,
      'designation', v_current_designation,
      'headline', v_prof.headline,
      'is_verified', v_prof.is_verified,
      'verification_status', v_prof.verification_status,
      'availability_status', v_prof.availability_status,
      'verified_experience_months', v_exp_months,
      'self_declared_experience_months', v_prof.self_declared_experience_months,
      'shops_worked', v_shops_worked,
      'customers_served', v_lifetime_unique,
      'skills_tags', CASE WHEN v_can_view_skills THEN to_jsonb(COALESCE(v_prof.skills, '{}'::text[])) ELSE '[]'::jsonb END
    ),
    'visibility', jsonb_build_object(
      'photo', v_can_view_photo,
      'skills', v_can_view_skills,
      'performance', v_can_view_perf,
      'history', v_can_view_history
    ),
    'overview', CASE WHEN v_can_view_perf AND NOT v_stats_unavailable THEN jsonb_build_object(
      'professional_score', v_score.professional_score,
      'star_average', v_score.star_average,
      'verified_review_count', COALESCE(v_score.verified_review_count, 0),
      'completed_visits', v_completed_visits,
      'completed_services', v_total_completed_services,
      'unique_customers', v_lifetime_unique,
      'repeat_customers', v_lifetime_repeat,
      'repeat_customer_ratio', v_lifetime_repeat_ratio,
      'repeat_90d_ratio', v_90d_repeat_ratio,
      'repeat_current_salon_ratio', v_shop_repeat_ratio,
      'avg_visits_per_customer', CASE WHEN v_lifetime_unique > 0 THEN ROUND(v_completed_visits::numeric / v_lifetime_unique, 2) ELSE NULL END,
      'service_quality_pct', v_score.service_quality_pct,
      'overall_satisfaction_pct', v_score.overall_satisfaction_pct,
      'behaviour_pct', v_score.behaviour_pct,
      'hygiene_pct', v_score.hygiene_pct,
      'recommendation_pct', v_recommend_pct,
      'avg_service_minutes', v_score.avg_service_minutes
    ) ELSE NULL END,
    'skills', v_skills,
    'history', v_history,
    'reviews', v_reviews,
    'rating_distribution', v_rating_dist
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_professional_profile(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_professional_profile(TEXT, UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';


-- ============================================================================
-- 20261221000003_fix_worker_search_and_profile_rls.sql
-- ============================================================================
-- Trimly Corrective Migration: Fix Worker Search qes.barber_id & Infinite RLS Recursion
-- Migration: 20261221000003_fix_worker_search_and_profile_rls.sql
-- Also saved verbatim at repo root: fix_trimly_worker_search_and_profile_rls.sql
--
-- Confirmed live root causes on project wdmnmkhtavqgfgcnxpdd:
--   1. public.get_professional_profile(text, uuid) referenced qes.barber_id, which does NOT exist
--      on public.queue_entry_services. The real FK column is qes.assigned_stylist_id.
--   2. Circular RLS recursion between:
--        professional_profiles (prof_profiles_read) -> queries professional_profile_access_requests
--        professional_profile_access_requests (prof_access_read) -> queries professional_profiles
--        staff_employment_history (staff_emp_read) -> queries professional_profile_access_requests
--      Causing PostgreSQL 42P17: infinite recursion detected in policy for relation "professional_profiles".
--
-- Rollback instructions (run manually only if needed):
--   To revert policies, restore prior definitions from 20261217000002 / 20261220000004 (note: reverting
--   prof_profiles_read and prof_access_read together will reintroduce 42P17 recursion).
--   DROP FUNCTION IF EXISTS public.get_my_performance_stats(TEXT);
--   DROP FUNCTION IF EXISTS public.is_own_professional_profile(UUID);
--   DROP FUNCTION IF EXISTS public.has_approved_professional_access(UUID);
--   DROP FUNCTION IF EXISTS public.is_current_owner_of_worker(UUID);

-- ============================================================================
-- 1. NARROW, NON-RECURSIVE SECURITY DEFINER AUTHORIZATION HELPERS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_own_professional_profile(p_professional_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
    AND p_professional_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.professional_profiles pp
      WHERE pp.id = p_professional_id
        AND pp.user_id = auth.uid()
    );
$$;

CREATE OR REPLACE FUNCTION public.has_approved_professional_access(p_professional_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
    AND p_professional_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.professional_profile_access_requests r
      WHERE r.professional_id = p_professional_id
        AND r.owner_id = auth.uid()
        AND r.status = 'approved'
        AND r.expires_at > timezone('utc'::text, now())
    );
$$;

CREATE OR REPLACE FUNCTION public.is_current_owner_of_worker(p_worker_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
    AND p_worker_user_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.shop_staff ss
      JOIN public.shops sh ON sh.id = ss.shop_id
      WHERE ss.user_id = p_worker_user_id
        AND sh.owner_id = auth.uid()
    );
$$;

REVOKE ALL ON FUNCTION public.is_own_professional_profile(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_own_professional_profile(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.has_approved_professional_access(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_approved_professional_access(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.is_current_owner_of_worker(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_owner_of_worker(UUID) TO authenticated;

-- ============================================================================
-- 2. REBUILD AFFECTED RLS POLICIES (ZERO RECURSION, FAIL-CLOSED, RLS ENABLED)
-- ============================================================================
DROP POLICY IF EXISTS prof_profiles_read ON public.professional_profiles;
CREATE POLICY prof_profiles_read ON public.professional_profiles
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_admin()
    OR public.has_admin_permission('trust.view')
    OR public.has_admin_permission('accounts.view')
    OR public.is_current_owner_of_worker(user_id)
    OR public.has_approved_professional_access(id)
  );

DROP POLICY IF EXISTS prof_access_read ON public.professional_profile_access_requests;
CREATE POLICY prof_access_read ON public.professional_profile_access_requests
  FOR SELECT TO authenticated USING (
    owner_id = auth.uid()
    OR public.is_own_professional_profile(professional_id)
    OR public.is_admin()
    OR public.has_admin_permission('trust.view')
  );

DROP POLICY IF EXISTS staff_emp_read ON public.staff_employment_history;
CREATE POLICY staff_emp_read ON public.staff_employment_history
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.is_admin()
    OR public.has_admin_permission('trust.view')
    OR public.has_approved_professional_access(professional_id)
  );

-- ============================================================================
-- 3. FIX public.get_professional_profile (qes.barber_id -> qes.assigned_stylist_id)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_professional_profile(
  p_worker_id TEXT,
  p_shop_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_is_admin BOOLEAN := false;
  v_clean TEXT;
  v_prof public.professional_profiles%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_score public.professional_performance_scores%ROWTYPE;
  v_already_member BOOLEAN := false;
  v_has_approved_access BOOLEAN := false;
  v_access_status TEXT := 'none';
  v_pending_invite_id UUID;
  v_exp_months INTEGER := 0;
  v_shops_worked INTEGER := 0;
  v_total_completed_services INTEGER := 0;
  v_lifetime_unique INTEGER := 0;
  v_lifetime_repeat INTEGER := 0;
  v_lifetime_repeat_ratio NUMERIC(5,2);
  v_90d_unique INTEGER := 0;
  v_90d_repeat INTEGER := 0;
  v_90d_repeat_ratio NUMERIC(5,2);
  v_shop_unique INTEGER := 0;
  v_shop_repeat INTEGER := 0;
  v_shop_repeat_ratio NUMERIC(5,2);
  v_completed_visits INTEGER := 0;
  v_recommend_pct NUMERIC(5,2);
  v_skills JSONB := '[]'::jsonb;
  v_history JSONB := '[]'::jsonb;
  v_reviews JSONB := '[]'::jsonb;
  v_rating_dist JSONB := '{}'::jsonb;
  v_can_view_perf BOOLEAN := false;
  v_can_view_skills BOOLEAN := false;
  v_can_view_history BOOLEAN := false;
  v_can_view_photo BOOLEAN := false;
  v_current_designation TEXT;
  v_stats_unavailable BOOLEAN := false;
BEGIN
  IF v_caller IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAUTHENTICATED',
      'message', 'Please sign in again.'
    );
  END IF;

  v_is_admin := public.has_admin_permission('trust.view')
    OR public.has_admin_permission('accounts.view')
    OR public.is_admin();

  IF NOT v_is_admin AND (p_shop_id IS NULL OR NOT public.is_shop_owner(p_shop_id)) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'FORBIDDEN',
      'message', 'You must select a salon you own.'
    );
  END IF;

  v_clean := UPPER(REGEXP_REPLACE(COALESCE(p_worker_id, ''), '\s+', '', 'g'));
  IF v_clean !~ '^TR-ST-[0-9]{4,10}$' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INVALID_FORMAT',
      'message', 'Invalid Worker ID.'
    );
  END IF;

  SELECT * INTO v_prof
  FROM public.professional_profiles
  WHERE UPPER(professional_code) = v_clean;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_prof.user_id;
  IF NOT FOUND OR COALESCE(v_profile.account_state, 'active') <> 'active' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  IF v_prof.verification_status = 'suspended' AND NOT v_is_admin THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  IF p_shop_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.shop_staff ss
      WHERE ss.shop_id = p_shop_id AND ss.user_id = v_prof.user_id
    ) INTO v_already_member;

    SELECT id INTO v_pending_invite_id
    FROM public.staff_joining_requests
    WHERE professional_id = v_prof.id
      AND shop_id = p_shop_id
      AND status = 'pending'
      AND expires_at > timezone('utc'::text, now())
    LIMIT 1;
  END IF;

  SELECT status INTO v_access_status
  FROM public.professional_profile_access_requests
  WHERE professional_id = v_prof.id
    AND owner_id = v_caller
    AND (status <> 'approved' OR expires_at > timezone('utc'::text, now()))
  ORDER BY requested_at DESC
  LIMIT 1;

  v_access_status := COALESCE(v_access_status, 'none');
  v_has_approved_access := (v_access_status = 'approved');

  IF NOT v_prof.is_discoverable
     AND NOT v_already_member
     AND NOT v_is_admin
     AND NOT v_has_approved_access THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'UNAVAILABLE',
      'message', 'Worker not found or profile unavailable.'
    );
  END IF;

  v_can_view_photo := v_prof.show_photo OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_skills := v_prof.show_skills OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_perf := v_prof.show_performance_summary OR v_already_member OR v_is_admin OR v_has_approved_access;
  v_can_view_history := v_prof.show_employment_history OR v_already_member OR v_is_admin OR v_has_approved_access;

  SELECT COALESCE(
    v_prof.designation,
    (SELECT ss.role FROM public.shop_staff ss WHERE ss.user_id = v_prof.user_id ORDER BY ss.created_at DESC LIMIT 1),
    'barber'
  ) INTO v_current_designation;

  BEGIN
    v_exp_months := public.compute_verified_experience_months(v_prof.id);
    SELECT COUNT(DISTINCT shop_id)::integer INTO v_shops_worked
    FROM public.staff_employment_history
    WHERE professional_id = v_prof.id;
  EXCEPTION WHEN OTHERS THEN
    v_exp_months := 0;
    v_shops_worked := 0;
  END;

  BEGIN
    SELECT * INTO v_score
    FROM public.professional_performance_scores
    WHERE professional_id = v_prof.id;

    IF NOT FOUND THEN
      BEGIN
        PERFORM public.recalculate_professional_score(v_prof.id);
        SELECT * INTO v_score
        FROM public.professional_performance_scores
        WHERE professional_id = v_prof.id;
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END IF;

    WITH all_visits AS (
      SELECT DISTINCT q.id AS visit_id, q.shop_id, q.customer_id, q.completed_at
      FROM public.queue_entries q
      JOIN public.barbers b ON b.id = q.barber_id
      WHERE b.user_id = v_prof.user_id
        AND q.status = 'completed'
        AND q.customer_id IS NOT NULL
    ),
    life_c AS (
      SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt FROM all_visits GROUP BY customer_id
    ),
    d90_c AS (
      SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
      FROM all_visits
      WHERE completed_at >= now() - interval '90 days'
      GROUP BY customer_id
    ),
    shop_c AS (
      SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
      FROM all_visits
      WHERE p_shop_id IS NOT NULL AND shop_id = p_shop_id
      GROUP BY customer_id
    )
    SELECT
      (SELECT COUNT(DISTINCT visit_id)::integer FROM all_visits),
      (SELECT COUNT(*)::integer FROM life_c),
      (SELECT COUNT(*)::integer FROM life_c WHERE cnt >= 2),
      (SELECT COUNT(*)::integer FROM d90_c),
      (SELECT COUNT(*)::integer FROM d90_c WHERE cnt >= 2),
      (SELECT COUNT(*)::integer FROM shop_c),
      (SELECT COUNT(*)::integer FROM shop_c WHERE cnt >= 2)
    INTO v_completed_visits, v_lifetime_unique, v_lifetime_repeat,
         v_90d_unique, v_90d_repeat, v_shop_unique, v_shop_repeat;

    IF v_lifetime_unique > 0 THEN
      v_lifetime_repeat_ratio := ROUND((v_lifetime_repeat::numeric / v_lifetime_unique) * 100, 1);
    END IF;
    IF v_90d_unique > 0 THEN
      v_90d_repeat_ratio := ROUND((v_90d_repeat::numeric / v_90d_unique) * 100, 1);
    END IF;
    IF v_shop_unique > 0 THEN
      v_shop_repeat_ratio := ROUND((v_shop_repeat::numeric / v_shop_unique) * 100, 1);
    END IF;

    -- FIXED: public.queue_entry_services uses `assigned_stylist_id`, NOT `barber_id`
    SELECT COUNT(*)::integer INTO v_total_completed_services
    FROM public.queue_entry_services qes
    JOIN public.queue_entries q ON q.id = qes.queue_entry_id
    LEFT JOIN public.barbers b ON b.id = COALESCE(qes.assigned_stylist_id, q.barber_id)
    WHERE b.user_id = v_prof.user_id
      AND q.status = 'completed'
      AND COALESCE(qes.service_status, 'completed') <> 'cancelled';

    IF v_total_completed_services < v_completed_visits THEN
      v_total_completed_services := v_completed_visits;
    END IF;

    IF v_can_view_skills THEN
      WITH svc_stats AS (
        SELECT
          COALESCE(NULLIF(trim(qes.service_name_snapshot), ''), s.name, 'Service') AS service_name,
          COUNT(*)::integer AS completed_count
        FROM public.queue_entry_services qes
        JOIN public.queue_entries q ON q.id = qes.queue_entry_id
        LEFT JOIN public.services s ON s.id = qes.service_id
        LEFT JOIN public.barbers b ON b.id = COALESCE(qes.assigned_stylist_id, q.barber_id)
        WHERE b.user_id = v_prof.user_id
          AND q.status = 'completed'
          AND COALESCE(qes.service_status, 'completed') <> 'cancelled'
        GROUP BY COALESCE(NULLIF(trim(qes.service_name_snapshot), ''), s.name, 'Service')
        ORDER BY completed_count DESC
        LIMIT 20
      )
      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'service_name', service_name,
          'completed_count', completed_count,
          'avg_rating', NULL,
          'performance_pct', NULL
        )
      ), '[]'::jsonb) INTO v_skills
      FROM svc_stats;
    END IF;

    IF v_can_view_perf THEN
      SELECT ROUND(AVG(CASE WHEN overall_satisfaction >= 4 THEN 100.0 ELSE 0.0 END)::numeric, 1)
      INTO v_recommend_pct
      FROM public.stylist_reviews
      WHERE professional_id = v_prof.id
        AND overall_satisfaction IS NOT NULL;

      SELECT jsonb_build_object(
        '5', COUNT(*) FILTER (WHERE rating = 5),
        '4', COUNT(*) FILTER (WHERE rating = 4),
        '3', COUNT(*) FILTER (WHERE rating = 3),
        '2', COUNT(*) FILTER (WHERE rating = 2),
        '1', COUNT(*) FILTER (WHERE rating = 1)
      ) INTO v_rating_dist
      FROM public.stylist_reviews
      WHERE professional_id = v_prof.id;

      SELECT COALESCE(jsonb_agg(row_to_json(rv)::jsonb), '[]'::jsonb) INTO v_reviews
      FROM (
        SELECT
          sr.id,
          sr.rating,
          sr.service_quality,
          sr.professional_behaviour,
          sr.hygiene,
          sr.communication,
          sr.overall_satisfaction,
          sr.comment,
          sr.created_at
        FROM public.stylist_reviews sr
        WHERE sr.professional_id = v_prof.id
        ORDER BY sr.created_at DESC
        LIMIT 25
      ) rv;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_stats_unavailable := true;
    v_skills := '[]'::jsonb;
    v_reviews := '[]'::jsonb;
    v_rating_dist := '{}'::jsonb;
  END;

  IF v_can_view_history THEN
    BEGIN
      SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
      FROM (
        SELECT
          seh.id,
          sh.name AS shop_name,
          sh.logo_url AS shop_logo_url,
          seh.role,
          seh.joined_at,
          seh.left_at,
          seh.status,
          seh.verified_completed_services,
          seh.unique_customers_served,
          seh.repeat_customer_ratio,
          seh.rating_during_employment
        FROM public.staff_employment_history seh
        JOIN public.shops sh ON sh.id = seh.shop_id
        WHERE seh.professional_id = v_prof.id
        ORDER BY seh.joined_at DESC
      ) h;
    EXCEPTION WHEN OTHERS THEN
      v_history := '[]'::jsonb;
    END;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'already_member', v_already_member,
    'already_member_message', CASE WHEN v_already_member THEN 'This worker is already a member of your salon.' ELSE NULL END,
    'pending_joining_request_id', v_pending_invite_id,
    'access_status', v_access_status,
    'stats_unavailable', v_stats_unavailable,
    'worker', jsonb_build_object(
      'worker_id', v_prof.professional_code,
      'full_name', COALESCE(v_profile.full_name, 'Trimly Professional'),
      'avatar_url', CASE WHEN v_can_view_photo THEN v_profile.avatar_url ELSE NULL END,
      'designation', v_current_designation,
      'headline', v_prof.headline,
      'is_verified', v_prof.is_verified,
      'verification_status', v_prof.verification_status,
      'availability_status', v_prof.availability_status,
      'verified_experience_months', v_exp_months,
      'self_declared_experience_months', v_prof.self_declared_experience_months,
      'shops_worked', v_shops_worked,
      'customers_served', v_lifetime_unique,
      'skills_tags', CASE WHEN v_can_view_skills THEN to_jsonb(COALESCE(v_prof.skills, '{}'::text[])) ELSE '[]'::jsonb END
    ),
    'visibility', jsonb_build_object(
      'photo', v_can_view_photo,
      'skills', v_can_view_skills,
      'performance', v_can_view_perf,
      'history', v_can_view_history
    ),
    'overview', CASE WHEN v_can_view_perf AND NOT v_stats_unavailable THEN jsonb_build_object(
      'professional_score', v_score.professional_score,
      'star_average', v_score.star_average,
      'verified_review_count', COALESCE(v_score.verified_review_count, 0),
      'completed_visits', v_completed_visits,
      'completed_services', v_total_completed_services,
      'unique_customers', v_lifetime_unique,
      'repeat_customers', v_lifetime_repeat,
      'repeat_customer_ratio', v_lifetime_repeat_ratio,
      'repeat_90d_ratio', v_90d_repeat_ratio,
      'repeat_current_salon_ratio', v_shop_repeat_ratio,
      'avg_visits_per_customer', CASE WHEN v_lifetime_unique > 0 THEN ROUND(v_completed_visits::numeric / v_lifetime_unique, 2) ELSE NULL END,
      'service_quality_pct', v_score.service_quality_pct,
      'overall_satisfaction_pct', v_score.overall_satisfaction_pct,
      'behaviour_pct', v_score.behaviour_pct,
      'hygiene_pct', v_score.hygiene_pct,
      'recommendation_pct', v_recommend_pct,
      'avg_service_minutes', v_score.avg_service_minutes
    ) ELSE NULL END,
    'skills', v_skills,
    'history', v_history,
    'reviews', v_reviews,
    'rating_distribution', v_rating_dist
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_professional_profile(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_professional_profile(TEXT, UUID) TO authenticated;

-- ============================================================================
-- 4. STAFF SELF-SERVICE PERIOD PERFORMANCE RPC (ALL 6 DATE FILTERS, TZ-AWARE)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_my_performance_stats(
  p_period TEXT DEFAULT 'lifetime'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prof_id UUID;
  v_prof public.professional_profiles%ROWTYPE;
  v_tz TEXT := 'Asia/Kolkata';
  v_since TIMESTAMPTZ := NULL;
  v_completed_visits INTEGER := 0;
  v_completed_services INTEGER := 0;
  v_unique_customers INTEGER := 0;
  v_repeat_customers INTEGER := 0;
  v_repeat_ratio NUMERIC(5,2) := NULL;
  v_review_count INTEGER := 0;
  v_star_avg NUMERIC(4,2) := NULL;
  v_svc_q NUMERIC(5,2) := NULL;
  v_sat NUMERIC(5,2) := NULL;
  v_beh NUMERIC(5,2) := NULL;
  v_hyg NUMERIC(5,2) := NULL;
  v_prof_score NUMERIC(5,2) := NULL;
  v_shops_worked INTEGER := 0;
  v_exp_months INTEGER := 0;
  v_avg_minutes NUMERIC(6,2) := NULL;
  v_history JSONB := '[]'::jsonb;
  v_access_requests JSONB := '[]'::jsonb;
  v_period_norm TEXT := lower(trim(COALESCE(p_period, 'lifetime')));
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);
  SELECT * INTO v_prof FROM public.professional_profiles WHERE id = v_prof_id;

  -- Pick active salon timezone if assigned
  SELECT COALESCE(NULLIF(trim(sh.timezone), ''), 'Asia/Kolkata') INTO v_tz
  FROM public.shop_staff ss
  JOIN public.shops sh ON sh.id = ss.shop_id
  WHERE ss.user_id = v_uid
  ORDER BY ss.created_at DESC
  LIMIT 1;
  v_tz := COALESCE(v_tz, 'Asia/Kolkata');

  -- Compute period boundary in business timezone
  v_since := CASE v_period_norm
    WHEN 'today' THEN date_trunc('day', timezone(v_tz, now())) AT TIME ZONE v_tz
    WHEN '7d' THEN (date_trunc('day', timezone(v_tz, now())) - interval '6 days') AT TIME ZONE v_tz
    WHEN '30d' THEN (date_trunc('day', timezone(v_tz, now())) - interval '29 days') AT TIME ZONE v_tz
    WHEN '90d' THEN (date_trunc('day', timezone(v_tz, now())) - interval '89 days') AT TIME ZONE v_tz
    WHEN 'year' THEN date_trunc('year', timezone(v_tz, now())) AT TIME ZONE v_tz
    ELSE NULL
  END;

  -- Deduplicated completed visits & repeat customer ratio
  WITH p_visits AS (
    SELECT DISTINCT q.id AS visit_id, q.customer_id, q.service_started_at, q.completed_at
    FROM public.queue_entries q
    JOIN public.barbers b ON b.id = q.barber_id
    WHERE b.user_id = v_uid
      AND q.status = 'completed'
      AND (v_since IS NULL OR COALESCE(q.completed_at, q.created_at) >= v_since)
  ),
  cust_counts AS (
    SELECT customer_id, COUNT(DISTINCT visit_id) AS cnt
    FROM p_visits
    WHERE customer_id IS NOT NULL
    GROUP BY customer_id
  )
  SELECT
    (SELECT COUNT(DISTINCT visit_id)::integer FROM p_visits),
    (SELECT COUNT(*)::integer FROM cust_counts),
    (SELECT COUNT(*)::integer FROM cust_counts WHERE cnt >= 2),
    (SELECT ROUND(AVG(EXTRACT(EPOCH FROM (completed_at - service_started_at)) / 60.0)::numeric, 1)
     FROM p_visits
     WHERE completed_at IS NOT NULL AND service_started_at IS NOT NULL AND completed_at >= service_started_at)
  INTO v_completed_visits, v_unique_customers, v_repeat_customers, v_avg_minutes;

  IF v_unique_customers > 0 THEN
    v_repeat_ratio := ROUND((v_repeat_customers::numeric / v_unique_customers) * 100, 1);
  END IF;

  -- Completed services count (using qes.assigned_stylist_id, NOT barber_id)
  SELECT COUNT(*)::integer INTO v_completed_services
  FROM public.queue_entry_services qes
  JOIN public.queue_entries q ON q.id = qes.queue_entry_id
  LEFT JOIN public.barbers b ON b.id = COALESCE(qes.assigned_stylist_id, q.barber_id)
  WHERE b.user_id = v_uid
    AND q.status = 'completed'
    AND COALESCE(qes.service_status, 'completed') <> 'cancelled'
    AND (v_since IS NULL OR COALESCE(q.completed_at, q.created_at) >= v_since);

  IF v_completed_services < v_completed_visits THEN
    v_completed_services := v_completed_visits;
  END IF;

  -- Verified stylist reviews within period
  SELECT
    COUNT(*)::integer,
    ROUND(AVG(rating)::numeric, 2),
    ROUND(AVG(service_quality) * 20, 1),
    ROUND(AVG(overall_satisfaction) * 20, 1),
    ROUND(AVG(professional_behaviour) * 20, 1),
    ROUND(AVG(hygiene) * 20, 1)
  INTO v_review_count, v_star_avg, v_svc_q, v_sat, v_beh, v_hyg
  FROM public.stylist_reviews
  WHERE professional_id = v_prof_id
    AND (v_since IS NULL OR created_at >= v_since);

  -- Use cached weighted professional score when lifetime, otherwise compute from available period metrics
  IF v_period_norm = 'lifetime' THEN
    BEGIN
      PERFORM public.recalculate_professional_score(v_prof_id);
      SELECT professional_score INTO v_prof_score
      FROM public.professional_performance_scores
      WHERE professional_id = v_prof_id;
    EXCEPTION WHEN OTHERS THEN
      v_prof_score := NULL;
    END;
  ELSIF v_review_count > 0 THEN
    v_prof_score := ROUND((COALESCE(v_svc_q, v_star_avg * 20) * 0.45
      + COALESCE(v_sat, v_star_avg * 20) * 0.25
      + COALESCE(v_beh, v_star_avg * 20) * 0.15
      + COALESCE(v_hyg, v_star_avg * 20) * 0.15)::numeric, 1);
  END IF;

  SELECT COUNT(DISTINCT shop_id)::integer INTO v_shops_worked
  FROM public.staff_employment_history
  WHERE professional_id = v_prof_id;

  v_exp_months := public.compute_verified_experience_months(v_prof_id);

  SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
  FROM (
    SELECT
      seh.id,
      seh.shop_id,
      sh.name AS shop_name,
      seh.role,
      seh.joined_at,
      seh.left_at,
      seh.status,
      seh.verified_completed_services,
      seh.repeat_customer_ratio
    FROM public.staff_employment_history seh
    JOIN public.shops sh ON sh.id = seh.shop_id
    WHERE seh.professional_id = v_prof_id
    ORDER BY seh.joined_at DESC
  ) h;

  SELECT COALESCE(jsonb_agg(row_to_json(ar)::jsonb), '[]'::jsonb) INTO v_access_requests
  FROM (
    SELECT
      r.id,
      COALESCE(op.full_name, 'Salon Owner') AS owner_name,
      sh.name AS shop_name,
      r.status,
      r.requested_at
    FROM public.professional_profile_access_requests r
    LEFT JOIN public.profiles op ON op.id = r.owner_id
    LEFT JOIN public.shops sh ON sh.id = r.shop_id
    WHERE r.professional_id = v_prof_id
      AND r.status IN ('pending', 'approved')
    ORDER BY r.requested_at DESC
  ) ar;

  RETURN jsonb_build_object(
    'success', true,
    'period', v_period_norm,
    'timezone', v_tz,
    'professional_id', v_prof.id,
    'professional_code', v_prof.professional_code,
    'verified_since', v_prof.verified_since,
    'designation', v_prof.designation,
    'skills', COALESCE(to_jsonb(v_prof.skills), '[]'::jsonb),
    'verified_experience_months', v_exp_months,
    'shops_worked', v_shops_worked,
    'score', jsonb_build_object(
      'professional_score', v_prof_score,
      'star_average', v_star_avg,
      'verified_review_count', v_review_count,
      'completed_visits', v_completed_visits,
      'completed_services', v_completed_services,
      'unique_customers', v_unique_customers,
      'repeat_customers', v_repeat_customers,
      'repeat_customer_ratio', v_repeat_ratio,
      'service_quality_pct', v_svc_q,
      'overall_satisfaction_pct', v_sat,
      'behaviour_pct', v_beh,
      'hygiene_pct', v_hyg,
      'avg_service_minutes', v_avg_minutes
    ),
    'history', v_history,
    'access_requests', v_access_requests
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_performance_stats(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_performance_stats(TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';



-- ============================================================================
-- 20261221000004_staff_geofencing_smart_attendance.sql
-- ============================================================================
-- Trimly GPS Staff Location Restriction, Smart Attendance & Workplace Verification
-- Migration: 20261221000004_staff_geofencing_smart_attendance.sql
--
-- Reuses: public.shops, public.shop_holidays, public.shop_staff, public.barbers,
--         public.professional_profiles, public.staff_breaks, public.queue_entries,
--         public.appointments, public.notifications, public.audit_logs,
--         public.admin_role_permissions.
-- Security: Foreground verification only; zero recursive RLS policies; server-side
--           Haversine distance calculation; ephemeral SHA-256 QR tokens; privacy-minimal
--           approximate-distance event log (no raw GPS track history).
--
-- Rollback instructions (manual only if needed):
--   Drop added RPCs/tables listed below; existing staff_breaks, barbers, queue_entries,
--   appointments, and professional_profiles records remain completely untouched.

-- ============================================================================
-- 1. ADMIN RBAC PERMISSIONS (ALL 6 ROLES RESPECTED)
-- ============================================================================
INSERT INTO public.admin_role_permissions (admin_scope, permission)
VALUES
  ('super_admin', 'workforce.view'),
  ('super_admin', 'workforce.configure'),
  ('super_admin', 'workforce.analytics'),
  ('operations_admin', 'workforce.view'),
  ('operations_admin', 'workforce.configure'),
  ('operations_admin', 'workforce.analytics'),
  ('finance_admin', 'workforce.view'),
  ('finance_admin', 'workforce.analytics'),
  ('support_admin', 'workforce.view'),
  ('account_admin', 'workforce.view'),
  ('analytics_admin', 'workforce.analytics')
ON CONFLICT (admin_scope, permission) DO NOTHING;

-- ============================================================================
-- 2. GLOBAL & PER-SALON GEOFENCING CONFIGURATION
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.workforce_global_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  geofencing_enabled BOOLEAN NOT NULL DEFAULT true,
  default_allowed_radius_m INTEGER NOT NULL DEFAULT 100 CHECK (default_allowed_radius_m BETWEEN 50 AND 500),
  min_allowed_radius_m INTEGER NOT NULL DEFAULT 50 CHECK (min_allowed_radius_m >= 25),
  max_allowed_radius_m INTEGER NOT NULL DEFAULT 500 CHECK (max_allowed_radius_m <= 2000),
  default_warning_radius_m INTEGER NOT NULL DEFAULT 150,
  default_grace_period_minutes INTEGER NOT NULL DEFAULT 5 CHECK (default_grace_period_minutes BETWEEN 1 AND 60),
  max_gps_accuracy_m INTEGER NOT NULL DEFAULT 50 CHECK (max_gps_accuracy_m BETWEEN 10 AND 200),
  recheck_interval_minutes INTEGER NOT NULL DEFAULT 5 CHECK (recheck_interval_minutes BETWEEN 1 AND 60),
  verification_expiry_seconds INTEGER NOT NULL DEFAULT 360 CHECK (verification_expiry_seconds BETWEEN 60 AND 3600),
  max_location_age_seconds INTEGER NOT NULL DEFAULT 60 CHECK (max_location_age_seconds BETWEEN 15 AND 300),
  qr_verification_enabled BOOLEAN NOT NULL DEFAULT true,
  qr_validity_seconds INTEGER NOT NULL DEFAULT 60 CHECK (qr_validity_seconds BETWEEN 30 AND 300),
  temp_approval_enabled BOOLEAN NOT NULL DEFAULT true,
  max_temp_approval_minutes INTEGER NOT NULL DEFAULT 120 CHECK (max_temp_approval_minutes BETWEEN 15 AND 480),
  allow_owner_configuration BOOLEAN NOT NULL DEFAULT true,
  suspicious_alerts_enabled BOOLEAN NOT NULL DEFAULT true,
  location_retention_days INTEGER NOT NULL DEFAULT 30 CHECK (location_retention_days BETWEEN 7 AND 365),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CHECK (default_warning_radius_m >= default_allowed_radius_m),
  CHECK (max_allowed_radius_m >= min_allowed_radius_m)
);

INSERT INTO public.workforce_global_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.salon_geofencing_settings (
  shop_id UUID PRIMARY KEY REFERENCES public.shops(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT true,
  allowed_radius_m INTEGER NOT NULL DEFAULT 100 CHECK (allowed_radius_m BETWEEN 50 AND 500),
  warning_radius_m INTEGER NOT NULL DEFAULT 150,
  grace_period_minutes INTEGER NOT NULL DEFAULT 5 CHECK (grace_period_minutes BETWEEN 1 AND 60),
  max_gps_accuracy_m INTEGER NOT NULL DEFAULT 50 CHECK (max_gps_accuracy_m BETWEEN 10 AND 200),
  recheck_interval_minutes INTEGER NOT NULL DEFAULT 5 CHECK (recheck_interval_minutes BETWEEN 1 AND 60),
  qr_verification_enabled BOOLEAN NOT NULL DEFAULT true,
  qr_fallback_enabled BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CHECK (warning_radius_m >= allowed_radius_m)
);

-- ============================================================================
-- 3. SMART ATTENDANCE, VERIFICATION EVENTS, QR, APPROVALS & CORRECTIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.staff_attendance_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  professional_id UUID REFERENCES public.professional_profiles(id) ON DELETE SET NULL,
  barber_id UUID REFERENCES public.barbers(id) ON DELETE SET NULL,
  attendance_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'checked_in' CHECK (status IN (
    'not_checked_in',
    'checked_in',
    'available',
    'busy',
    'on_break',
    'outside_salon',
    'location_unverified',
    'temporarily_approved',
    'checked_out'
  )),
  check_in_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  check_out_at TIMESTAMPTZ,
  total_break_minutes INTEGER NOT NULL DEFAULT 0,
  total_work_minutes INTEGER NOT NULL DEFAULT 0,
  late_arrival_minutes INTEGER NOT NULL DEFAULT 0,
  early_departure_minutes INTEGER NOT NULL DEFAULT 0,
  overtime_minutes INTEGER NOT NULL DEFAULT 0,
  verification_method TEXT NOT NULL DEFAULT 'gps' CHECK (verification_method IN ('gps', 'qr', 'owner_approval', 'gps_qr')),
  verification_status TEXT NOT NULL DEFAULT 'verified' CHECK (verification_status IN ('verified', 'warning', 'outside', 'unverified', 'temp_approved', 'missing_shop_location')),
  last_distance_m INTEGER,
  last_verified_at TIMESTAMPTZ,
  verification_expires_at TIMESTAMPTZ,
  grace_started_at TIMESTAMPTZ,
  outside_alert_sent_at TIMESTAMPTZ,
  active_approval_id UUID,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Prevent duplicate active shifts across ALL salons for the same worker
CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_active_attendance_user
  ON public.staff_attendance_sessions(user_id)
  WHERE check_out_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_staff_attendance_shop_date
  ON public.staff_attendance_sessions(shop_id, attendance_date DESC);

CREATE INDEX IF NOT EXISTS idx_staff_attendance_user_date
  ON public.staff_attendance_sessions(user_id, attendance_date DESC);

-- Privacy-minimal verification event log (approximate rounded distance only, NO raw GPS coordinates)
CREATE TABLE IF NOT EXISTS public.location_verification_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attendance_session_id UUID REFERENCES public.staff_attendance_sessions(id) ON DELETE SET NULL,
  method TEXT NOT NULL CHECK (method IN ('gps', 'qr', 'owner_approval')),
  result TEXT NOT NULL CHECK (result IN ('verified', 'warning', 'outside', 'poor_accuracy', 'stale', 'missing_shop_location', 'qr_expired', 'qr_invalid', 'qr_duplicate', 'mock_detected', 'approved', 'rejected')),
  approx_distance_m INTEGER,
  accuracy_m INTEGER,
  risk_signals TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_loc_events_shop_created
  ON public.location_verification_events(shop_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_loc_events_user_created
  ON public.location_verification_events(user_id, created_at DESC);

-- Ephemeral dynamic QR attendance tokens (SHA-256 hash stored, never permanent credentials)
CREATE TABLE IF NOT EXISTS public.attendance_qr_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_att_qr_shop_active
  ON public.attendance_qr_sessions(shop_id, expires_at DESC)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.attendance_qr_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  qr_session_id UUID NOT NULL REFERENCES public.attendance_qr_sessions(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_qr_redemption_once_per_worker UNIQUE (qr_session_id, user_id)
);

-- Owner temporary emergency operational access approvals
CREATE TABLE IF NOT EXISTS public.staff_temp_access_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  professional_id UUID REFERENCES public.professional_profiles(id) ON DELETE SET NULL,
  attendance_session_id UUID REFERENCES public.staff_attendance_sessions(id) ON DELETE SET NULL,
  reason_category TEXT NOT NULL CHECK (reason_category IN (
    'gps_unavailable', 'poor_accuracy', 'device_issue',
    'wrong_salon_location', 'outdoor_service', 'other'
  )),
  details TEXT,
  approx_distance_m INTEGER,
  requested_minutes INTEGER NOT NULL DEFAULT 30 CHECK (requested_minutes BETWEEN 15 AND 480),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'revoked', 'expired')),
  approved_minutes INTEGER,
  decision_reason TEXT,
  decided_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_temp_access_shop_status
  ON public.staff_temp_access_requests(shop_id, status, created_at DESC);

-- Attendance correction requests (preserves original records immutably)
CREATE TABLE IF NOT EXISTS public.attendance_correction_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_session_id UUID NOT NULL REFERENCES public.staff_attendance_sessions(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requested_check_in_at TIMESTAMPTZ,
  requested_check_out_at TIMESTAMPTZ,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decision_reason TEXT,
  decided_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_att_corr_shop_status
  ON public.attendance_correction_requests(shop_id, status, created_at DESC);

-- ============================================================================
-- 4. NON-RECURSIVE ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'workforce_global_settings',
    'salon_geofencing_settings',
    'staff_attendance_sessions',
    'location_verification_events',
    'attendance_qr_sessions',
    'attendance_qr_redemptions',
    'staff_temp_access_requests',
    'attendance_correction_requests'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS wf_global_read ON public.workforce_global_settings;
CREATE POLICY wf_global_read ON public.workforce_global_settings
  FOR SELECT TO authenticated USING (public.account_active());

DROP POLICY IF EXISTS salon_geo_read ON public.salon_geofencing_settings;
CREATE POLICY salon_geo_read ON public.salon_geofencing_settings
  FOR SELECT TO authenticated USING (
    public.is_shop_owner(shop_id)
    OR public.is_shop_staff(shop_id)
    OR public.has_admin_permission('workforce.view')
    OR public.is_admin()
  );

DROP POLICY IF EXISTS staff_att_read ON public.staff_attendance_sessions;
CREATE POLICY staff_att_read ON public.staff_attendance_sessions
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('workforce.view')
    OR public.is_admin()
  );

DROP POLICY IF EXISTS loc_events_read ON public.location_verification_events;
CREATE POLICY loc_events_read ON public.location_verification_events
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('workforce.view')
    OR public.is_admin()
  );

DROP POLICY IF EXISTS att_qr_read ON public.attendance_qr_sessions;
CREATE POLICY att_qr_read ON public.attendance_qr_sessions
  FOR SELECT TO authenticated USING (
    public.is_shop_owner(shop_id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS att_qr_red_read ON public.attendance_qr_redemptions;
CREATE POLICY att_qr_red_read ON public.attendance_qr_redemptions
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS temp_access_read ON public.staff_temp_access_requests;
CREATE POLICY temp_access_read ON public.staff_temp_access_requests
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('workforce.view')
    OR public.is_admin()
  );

DROP POLICY IF EXISTS att_corr_read ON public.attendance_correction_requests;
CREATE POLICY att_corr_read ON public.attendance_correction_requests
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR public.is_shop_owner(shop_id)
    OR public.has_admin_permission('workforce.view')
    OR public.is_admin()
  );

-- ============================================================================
-- 5. PURE SERVER-SIDE HAVERSINE DISTANCE (METRES)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.haversine_distance_meters(
  lat1 DOUBLE PRECISION,
  lon1 DOUBLE PRECISION,
  lat2 DOUBLE PRECISION,
  lon2 DOUBLE PRECISION
)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT 2 * 6371000.0 * ASIN(SQRT(
    POWER(SIN(RADIANS(lat2 - lat1) / 2), 2) +
    COS(RADIANS(lat1)) * COS(RADIANS(lat2)) *
    POWER(SIN(RADIANS(lon2 - lon1) / 2), 2)
  ));
$$;

-- ============================================================================
-- 6. VERIFY WORKPLACE LOCATION (GPS) — NEVER TRUSTS CLIENT-COMPUTED DISTANCE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.verify_staff_workplace_location(
  p_shop_id UUID,
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_accuracy_m DOUBLE PRECISION DEFAULT NULL,
  p_captured_at TIMESTAMPTZ DEFAULT NULL,
  p_is_mocked BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_global public.workforce_global_settings%ROWTYPE;
  v_cfg public.salon_geofencing_settings%ROWTYPE;
  v_shop public.shops%ROWTYPE;
  v_sess public.staff_attendance_sessions%ROWTYPE;
  v_dist_m DOUBLE PRECISION;
  v_rounded_m INTEGER;
  v_risk TEXT[] := '{}';
  v_status TEXT;
  v_event_result TEXT;
  v_message TEXT;
  v_expires TIMESTAMPTZ;
  v_grace_expires TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  IF p_shop_id IS NULL OR NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You are not assigned to this salon.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'SHOP_NOT_FOUND', 'message', 'Salon not found.');
  END IF;

  SELECT * INTO v_cfg FROM public.salon_geofencing_settings WHERE shop_id = p_shop_id;
  IF NOT FOUND THEN
    v_cfg.enabled := COALESCE(v_global.geofencing_enabled, true);
    v_cfg.allowed_radius_m := COALESCE(v_global.default_allowed_radius_m, 100);
    v_cfg.warning_radius_m := COALESCE(v_global.default_warning_radius_m, 150);
    v_cfg.grace_period_minutes := COALESCE(v_global.default_grace_period_minutes, 5);
    v_cfg.max_gps_accuracy_m := COALESCE(v_global.max_gps_accuracy_m, 50);
    v_cfg.qr_verification_enabled := COALESCE(v_global.qr_verification_enabled, true);
    v_cfg.qr_fallback_enabled := false;
  END IF;

  -- Check if platform-wide and salon geofencing are both active
  IF NOT COALESCE(v_global.geofencing_enabled, true) OR NOT v_cfg.enabled THEN
    RETURN jsonb_build_object(
      'success', true,
      'status', 'verified',
      'geofencing_disabled', true,
      'distance_m', 0,
      'allowed_radius_m', v_cfg.allowed_radius_m,
      'warning_radius_m', v_cfg.warning_radius_m,
      'verification_expires_at', v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360)),
      'message', 'Location restrictions are disabled for this salon.'
    );
  END IF;

  -- Missing salon GPS coordinates guard (never silently grant unrestricted access!)
  IF v_shop.latitude IS NULL OR v_shop.longitude IS NULL THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
    VALUES (p_shop_id, v_uid, 'gps', 'missing_shop_location');

    INSERT INTO public.notifications (user_id, title, message, type, metadata)
    VALUES (
      v_shop.owner_id,
      'Trimly',
      'Salon location has not been configured for ' || v_shop.name || '. Please pin your salon on the map for staff GPS verification.',
      'workforce_alert',
      jsonb_build_object('event_key', 'missing_gps:' || p_shop_id::text || ':' || to_char(v_now, 'YYYY-MM-DD'), 'shop_id', p_shop_id)
    ) ON CONFLICT DO NOTHING;

    RETURN jsonb_build_object(
      'success', true,
      'status', 'missing_shop_location',
      'allowed_radius_m', v_cfg.allowed_radius_m,
      'warning_radius_m', v_cfg.warning_radius_m,
      'message', 'Salon location has not been configured.'
    );
  END IF;

  -- Validate latitude/longitude bounds
  IF p_lat IS NULL OR p_lng IS NULL OR p_lat < -90 OR p_lat > 90 OR p_lng < -180 OR p_lng > 180 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_COORDS', 'message', 'Invalid location reading. Please try again.');
  END IF;

  -- Defensive mock location signal (risk flag — never auto-suspend!)
  IF COALESCE(p_is_mocked, false) THEN
    v_risk := array_append(v_risk, 'mock_location_indicator');
  END IF;

  -- Staleness check
  IF p_captured_at IS NOT NULL AND p_captured_at < v_now - make_interval(secs => COALESCE(v_global.max_location_age_seconds, 60)) THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result, accuracy_m, risk_signals)
    VALUES (p_shop_id, v_uid, 'gps', 'stale', ROUND(COALESCE(p_accuracy_m, 0))::integer, array_append(v_risk, 'stale_gps'));
    RETURN jsonb_build_object(
      'success', true,
      'status', 'stale',
      'allowed_radius_m', v_cfg.allowed_radius_m,
      'warning_radius_m', v_cfg.warning_radius_m,
      'risk_signals', array_append(v_risk, 'stale_gps'),
      'message', 'Location reading is outdated. Please capture a fresh location.'
    );
  END IF;

  -- Poor GPS accuracy check
  IF p_accuracy_m IS NOT NULL AND p_accuracy_m > v_cfg.max_gps_accuracy_m THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result, accuracy_m, risk_signals)
    VALUES (p_shop_id, v_uid, 'gps', 'poor_accuracy', ROUND(p_accuracy_m)::integer, array_append(v_risk, 'poor_accuracy'));
    RETURN jsonb_build_object(
      'success', true,
      'status', 'poor_accuracy',
      'accuracy_m', ROUND(p_accuracy_m)::integer,
      'max_accuracy_m', v_cfg.max_gps_accuracy_m,
      'allowed_radius_m', v_cfg.allowed_radius_m,
      'warning_radius_m', v_cfg.warning_radius_m,
      'message', 'GPS accuracy is low. Move near a window or retry verification.'
    );
  END IF;

  v_dist_m := public.haversine_distance_meters(p_lat, p_lng, v_shop.latitude, v_shop.longitude);
  v_rounded_m := GREATEST(0, ROUND(v_dist_m)::integer);

  IF v_rounded_m <= v_cfg.allowed_radius_m AND NOT COALESCE(p_is_mocked, false) THEN
    v_status := 'verified';
    v_event_result := 'verified';
    v_expires := v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360));
    v_message := 'Location verified.';
  ELSIF COALESCE(p_is_mocked, false) THEN
    v_status := 'unverified';
    v_event_result := 'mock_detected';
    v_message := 'Unable to verify physical location. Please use Salon QR Code or request owner approval.';
  ELSIF v_rounded_m <= v_cfg.warning_radius_m THEN
    v_status := 'warning';
    v_event_result := 'warning';
    v_message := 'You are near the edge of your salon zone (' || v_rounded_m || 'm).';
  ELSE
    v_status := 'outside';
    v_event_result := 'outside';
    v_message := 'You are outside your salon (' || v_rounded_m || 'm away).';
  END IF;

  -- Update active attendance session if one exists for this salon
  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id = p_shop_id AND check_out_at IS NULL
  FOR UPDATE;

  IF FOUND THEN
    IF v_status = 'verified' THEN
      UPDATE public.staff_attendance_sessions
      SET verification_status = 'verified',
          verification_method = 'gps',
          last_distance_m = v_rounded_m,
          last_verified_at = v_now,
          verification_expires_at = v_expires,
          grace_started_at = NULL,
          outside_alert_sent_at = NULL,
          status = CASE WHEN status IN ('outside_salon', 'location_unverified') THEN 'checked_in' ELSE status END,
          updated_at = v_now
      WHERE id = v_sess.id;
    ELSE
      v_grace_expires := COALESCE(v_sess.grace_started_at, v_now) + make_interval(mins => v_cfg.grace_period_minutes);
      UPDATE public.staff_attendance_sessions
      SET verification_status = CASE WHEN v_status = 'warning' THEN 'warning' ELSE 'outside' END,
          last_distance_m = v_rounded_m,
          grace_started_at = COALESCE(grace_started_at, v_now),
          status = CASE WHEN v_now >= v_grace_expires THEN 'outside_salon' ELSE status END,
          updated_at = v_now
      WHERE id = v_sess.id;

      -- Notify owner once per outside incident after grace period
      IF v_now >= v_grace_expires AND v_sess.outside_alert_sent_at IS NULL THEN
        UPDATE public.staff_attendance_sessions SET outside_alert_sent_at = v_now WHERE id = v_sess.id;
        INSERT INTO public.notifications (user_id, title, message, type, metadata)
        VALUES (
          v_shop.owner_id,
          'Trimly',
          'A checked-in staff member appears outside ' || v_shop.name || ' (' || v_rounded_m || 'm away).',
          'workforce_alert',
          jsonb_build_object('event_key', 'outside:' || v_sess.id::text || ':' || to_char(v_now, 'YYYY-MM-DD-HH24'), 'shop_id', p_shop_id)
        ) ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END IF;

  INSERT INTO public.location_verification_events (
    shop_id, user_id, attendance_session_id, method, result, approx_distance_m, accuracy_m, risk_signals
  ) VALUES (
    p_shop_id, v_uid, v_sess.id, 'gps', v_event_result, v_rounded_m,
    CASE WHEN p_accuracy_m IS NOT NULL THEN ROUND(p_accuracy_m)::integer ELSE NULL END,
    v_risk
  );

  RETURN jsonb_build_object(
    'success', true,
    'status', v_status,
    'distance_m', v_rounded_m,
    'allowed_radius_m', v_cfg.allowed_radius_m,
    'warning_radius_m', v_cfg.warning_radius_m,
    'grace_expires_at', v_grace_expires,
    'verification_expires_at', v_expires,
    'risk_signals', v_risk,
    'message', v_message
  );
END;
$$;

-- ============================================================================
-- 7. SMART ATTENDANCE: CHECK-IN, CHECK-OUT (ALWAYS ALLOWED), BREAKS & GATE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.staff_check_in(
  p_shop_id UUID,
  p_lat DOUBLE PRECISION DEFAULT NULL,
  p_lng DOUBLE PRECISION DEFAULT NULL,
  p_accuracy_m DOUBLE PRECISION DEFAULT NULL,
  p_captured_at TIMESTAMPTZ DEFAULT NULL,
  p_is_mocked BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_shop public.shops%ROWTYPE;
  v_global public.workforce_global_settings%ROWTYPE;
  v_prof_id UUID;
  v_barber_id UUID;
  v_existing public.staff_attendance_sessions%ROWTYPE;
  v_verif JSONB;
  v_tz TEXT;
  v_local_date DATE;
  v_local_time TIME;
  v_late_min INTEGER := 0;
  v_sess_id UUID;
  v_approval public.staff_temp_access_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  IF p_shop_id IS NULL OR NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You are not assigned to this salon.');
  END IF;

  SELECT * INTO v_existing
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND check_out_at IS NULL
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.shop_id = p_shop_id THEN
      RETURN jsonb_build_object('success', false, 'error', 'ALREADY_CHECKED_IN', 'message', 'You are already checked in.', 'session_id', v_existing.id);
    END IF;
    RETURN jsonb_build_object('success', false, 'error', 'SHIFT_ACTIVE_ELSEWHERE', 'message', 'Please check out from your other salon before checking in here.');
  END IF;

  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;

  -- Check active temporary owner approval first
  SELECT * INTO v_approval
  FROM public.staff_temp_access_requests
  WHERE shop_id = p_shop_id AND user_id = v_uid AND status = 'approved' AND expires_at > v_now
  ORDER BY expires_at DESC
  LIMIT 1;

  IF p_lat IS NOT NULL AND p_lng IS NOT NULL THEN
    v_verif := public.verify_staff_workplace_location(p_shop_id, p_lat, p_lng, p_accuracy_m, p_captured_at, p_is_mocked);
  ELSIF v_approval.id IS NOT NULL THEN
    v_verif := jsonb_build_object('success', true, 'status', 'temp_approved', 'verification_expires_at', v_approval.expires_at);
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'LOCATION_REQUIRED', 'message', 'Location verification is required to check in.');
  END IF;

  IF COALESCE((v_verif->>'status'), '') NOT IN ('verified', 'temp_approved') AND v_approval.id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'VERIFICATION_FAILED',
      'verification', v_verif,
      'message', COALESCE(v_verif->>'message', 'You must be inside your salon to check in.')
    );
  END IF;

  v_prof_id := public.ensure_professional_profile_for_user(v_uid);
  SELECT id INTO v_barber_id FROM public.barbers WHERE shop_id = p_shop_id AND user_id = v_uid ORDER BY created_at ASC LIMIT 1;

  v_tz := COALESCE(NULLIF(trim(v_shop.timezone), ''), 'Asia/Kolkata');
  v_local_date := (timezone(v_tz, v_now))::date;
  v_local_time := (timezone(v_tz, v_now))::time;

  IF v_shop.opening_time IS NOT NULL AND v_local_time > v_shop.opening_time THEN
    v_late_min := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_local_time - v_shop.opening_time)) / 60)::integer);
  END IF;

  INSERT INTO public.staff_attendance_sessions (
    shop_id, user_id, professional_id, barber_id, attendance_date, status,
    check_in_at, late_arrival_minutes, verification_method, verification_status,
    last_distance_m, last_verified_at, verification_expires_at, active_approval_id, approved_by
  ) VALUES (
    p_shop_id, v_uid, v_prof_id, v_barber_id, v_local_date,
    CASE WHEN v_approval.id IS NOT NULL AND (v_verif->>'status') <> 'verified' THEN 'temporarily_approved' ELSE 'checked_in' END,
    v_now, v_late_min,
    CASE WHEN v_approval.id IS NOT NULL AND (v_verif->>'status') <> 'verified' THEN 'owner_approval' ELSE 'gps' END,
    CASE WHEN v_approval.id IS NOT NULL AND (v_verif->>'status') <> 'verified' THEN 'temp_approved' ELSE 'verified' END,
    (v_verif->>'distance_m')::integer,
    v_now,
    COALESCE((v_verif->>'verification_expires_at')::timestamptz, v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360))),
    v_approval.id,
    v_approval.decided_by
  )
  RETURNING id INTO v_sess_id;

  IF v_barber_id IS NOT NULL THEN
    UPDATE public.barbers SET is_active = true, membership_status = 'active' WHERE id = v_barber_id AND COALESCE(membership_status, 'active') <> 'former';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'session_id', v_sess_id,
    'check_in_at', v_now,
    'distance_m', (v_verif->>'distance_m')::integer,
    'message', 'Checked in successfully.'
  );
END;
$$;

-- Check-out is ALWAYS allowed from anywhere (protects active services!)
CREATE OR REPLACE FUNCTION public.staff_check_out(p_shop_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_sess public.staff_attendance_sessions%ROWTYPE;
  v_shop public.shops%ROWTYPE;
  v_break_mins INTEGER := 0;
  v_total_mins INTEGER := 0;
  v_work_mins INTEGER := 0;
  v_early_min INTEGER := 0;
  v_over_min INTEGER := 0;
  v_tz TEXT;
  v_local_time TIME;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid
    AND (p_shop_id IS NULL OR shop_id = p_shop_id)
    AND check_out_at IS NULL
  ORDER BY check_in_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_CHECKED_IN', 'message', 'No active check-in session found.');
  END IF;

  -- Preserve active in-chair services cleanly; warn instead of auto-cancelling
  IF EXISTS (
    SELECT 1 FROM public.queue_entries q
    JOIN public.barbers b ON b.id = q.barber_id
    WHERE b.user_id = v_uid AND q.shop_id = v_sess.shop_id AND q.status = 'in_service'
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'ACTIVE_SERVICE',
      'message', 'Please finish or hand over your active customer service before checking out.'
    );
  END IF;

  -- Auto-close any open break for this worker
  UPDATE public.staff_breaks
  SET ended_at = v_now
  WHERE shop_id = v_sess.shop_id AND user_id = v_uid AND ended_at IS NULL;

  SELECT COALESCE(FLOOR(SUM(EXTRACT(EPOCH FROM (COALESCE(ended_at, v_now) - started_at)) / 60.0))::integer, 0)
  INTO v_break_mins
  FROM public.staff_breaks
  WHERE shop_id = v_sess.shop_id
    AND user_id = v_uid
    AND started_at >= v_sess.check_in_at;

  v_total_mins := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_now - v_sess.check_in_at)) / 60.0)::integer);
  v_work_mins := GREATEST(0, v_total_mins - v_break_mins);

  SELECT * INTO v_shop FROM public.shops WHERE id = v_sess.shop_id;
  v_tz := COALESCE(NULLIF(trim(v_shop.timezone), ''), 'Asia/Kolkata');
  v_local_time := (timezone(v_tz, v_now))::time;

  IF v_shop.closing_time IS NOT NULL THEN
    IF v_local_time < v_shop.closing_time THEN
      v_early_min := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_shop.closing_time - v_local_time)) / 60.0)::integer);
    ELSE
      v_over_min := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_local_time - v_shop.closing_time)) / 60.0)::integer);
    END IF;
  END IF;

  UPDATE public.staff_attendance_sessions
  SET status = 'checked_out',
      check_out_at = v_now,
      total_break_minutes = v_break_mins,
      total_work_minutes = v_work_mins,
      early_departure_minutes = v_early_min,
      overtime_minutes = v_over_min,
      updated_at = v_now
  WHERE id = v_sess.id;

  IF v_sess.barber_id IS NOT NULL THEN
    UPDATE public.barbers SET is_active = false WHERE id = v_sess.barber_id AND COALESCE(membership_status, 'active') <> 'former';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'check_out_at', v_now,
    'total_work_minutes', v_work_mins,
    'total_break_minutes', v_break_mins,
    'message', 'Checked out successfully.'
  );
END;
$$;

-- Operational permission validator (callable inside RPCs and UI)
CREATE OR REPLACE FUNCTION public.validate_staff_operational_permission(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_global public.workforce_global_settings%ROWTYPE;
  v_cfg public.salon_geofencing_settings%ROWTYPE;
  v_sess public.staff_attendance_sessions%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'UNAUTHENTICATED');
  END IF;
  IF public.is_shop_owner(p_shop_id) OR public.is_admin() THEN
    RETURN jsonb_build_object('allowed', true, 'reason', 'OWNER_OR_ADMIN');
  END IF;
  IF NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'NOT_STAFF');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  SELECT * INTO v_cfg FROM public.salon_geofencing_settings WHERE shop_id = p_shop_id;
  IF NOT COALESCE(v_global.geofencing_enabled, true) OR (FOUND AND NOT v_cfg.enabled) THEN
    RETURN jsonb_build_object('allowed', true, 'reason', 'GEOFENCING_DISABLED');
  END IF;

  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id = p_shop_id AND check_out_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'NOT_CHECKED_IN', 'message', 'Please check in at your salon first.');
  END IF;

  IF v_sess.verification_expires_at IS NOT NULL AND v_sess.verification_expires_at > v_now THEN
    RETURN jsonb_build_object('allowed', true, 'reason', v_sess.verification_status, 'session_id', v_sess.id);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.staff_temp_access_requests
    WHERE user_id = v_uid AND shop_id = p_shop_id AND status = 'approved' AND expires_at > v_now
  ) THEN
    RETURN jsonb_build_object('allowed', true, 'reason', 'TEMP_APPROVED', 'session_id', v_sess.id);
  END IF;

  RETURN jsonb_build_object('allowed', false, 'reason', 'VERIFICATION_EXPIRED', 'message', 'Please verify your salon location again.');
END;
$$;

-- ============================================================================
-- 8. DYNAMIC 60-SECOND SALON ATTENDANCE QR (OWNER GENERATE / STAFF REDEEM)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.owner_generate_attendance_qr(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_global public.workforce_global_settings%ROWTYPE;
  v_token TEXT;
  v_hash TEXT;
  v_exp TIMESTAMPTZ;
  v_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can generate this QR.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  IF NOT COALESCE(v_global.qr_verification_enabled, true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'DISABLED', 'message', 'QR verification is currently disabled.');
  END IF;

  UPDATE public.attendance_qr_sessions
  SET revoked_at = v_now
  WHERE shop_id = p_shop_id AND revoked_at IS NULL;

  v_token := 'TRATT-' || upper(encode(gen_random_bytes(12), 'hex'));
  v_hash := encode(digest(v_token, 'sha256'), 'hex');
  v_exp := v_now + make_interval(secs => COALESCE(v_global.qr_validity_seconds, 60));

  INSERT INTO public.attendance_qr_sessions (shop_id, token_hash, created_by, expires_at)
  VALUES (p_shop_id, v_hash, v_uid, v_exp)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'success', true,
    'qr_session_id', v_id,
    'token', v_token,
    'expires_at', v_exp,
    'validity_seconds', COALESCE(v_global.qr_validity_seconds, 60)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_redeem_attendance_qr(
  p_shop_id UUID,
  p_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_hash TEXT := encode(digest(trim(COALESCE(p_token, '')), 'sha256'), 'hex');
  v_qr public.attendance_qr_sessions%ROWTYPE;
  v_global public.workforce_global_settings%ROWTYPE;
  v_sess public.staff_attendance_sessions%ROWTYPE;
  v_exp TIMESTAMPTZ;
  v_shop public.shops%ROWTYPE;
  v_prof_id UUID;
  v_barber_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'This QR code is not for your assigned salon.');
  END IF;

  SELECT * INTO v_qr
  FROM public.attendance_qr_sessions
  WHERE shop_id = p_shop_id AND token_hash = v_hash
  LIMIT 1;

  IF NOT FOUND OR v_qr.revoked_at IS NOT NULL THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
    VALUES (p_shop_id, v_uid, 'qr', 'qr_invalid');
    RETURN jsonb_build_object('success', false, 'error', 'QR_INVALID', 'message', 'Invalid or revoked salon QR code.');
  END IF;

  IF v_qr.expires_at <= v_now THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
    VALUES (p_shop_id, v_uid, 'qr', 'qr_expired');
    RETURN jsonb_build_object('success', false, 'error', 'QR_EXPIRED', 'message', 'This QR code has expired. Please scan the latest code.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.attendance_qr_redemptions WHERE qr_session_id = v_qr.id AND user_id = v_uid) THEN
    INSERT INTO public.location_verification_events (shop_id, user_id, method, result)
    VALUES (p_shop_id, v_uid, 'qr', 'qr_duplicate');
    RETURN jsonb_build_object('success', false, 'error', 'QR_DUPLICATE', 'message', 'You have already redeemed this QR code.');
  END IF;

  INSERT INTO public.attendance_qr_redemptions (qr_session_id, shop_id, user_id)
  VALUES (v_qr.id, p_shop_id, v_uid);

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  v_exp := v_now + make_interval(secs => COALESCE(v_global.verification_expiry_seconds, 360));

  SELECT * INTO v_sess
  FROM public.staff_attendance_sessions
  WHERE user_id = v_uid AND shop_id = p_shop_id AND check_out_at IS NULL
  LIMIT 1;

  IF FOUND THEN
    UPDATE public.staff_attendance_sessions
    SET verification_method = CASE WHEN verification_method = 'gps' THEN 'gps_qr' ELSE 'qr' END,
        verification_status = 'verified',
        last_verified_at = v_now,
        verification_expires_at = v_exp,
        grace_started_at = NULL,
        status = CASE WHEN status IN ('outside_salon', 'location_unverified') THEN 'checked_in' ELSE status END,
        updated_at = v_now
    WHERE id = v_sess.id;
  ELSE
    SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;
    v_prof_id := public.ensure_professional_profile_for_user(v_uid);
    SELECT id INTO v_barber_id FROM public.barbers WHERE shop_id = p_shop_id AND user_id = v_uid LIMIT 1;

    INSERT INTO public.staff_attendance_sessions (
      shop_id, user_id, professional_id, barber_id, attendance_date,
      status, check_in_at, verification_method, verification_status,
      last_verified_at, verification_expires_at
    ) VALUES (
      p_shop_id, v_uid, v_prof_id, v_barber_id,
      (timezone(COALESCE(NULLIF(trim(v_shop.timezone), ''), 'Asia/Kolkata'), v_now))::date,
      'checked_in', v_now, 'qr', 'verified', v_now, v_exp
    );
  END IF;

  INSERT INTO public.location_verification_events (shop_id, user_id, attendance_session_id, method, result)
  VALUES (p_shop_id, v_uid, v_sess.id, 'qr', 'verified');

  RETURN jsonb_build_object(
    'success', true,
    'verification_expires_at', v_exp,
    'message', 'Salon QR verified successfully.'
  );
END;
$$;

-- ============================================================================
-- 9. TEMPORARY OWNER APPROVALS & ATTENDANCE CORRECTIONS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.staff_request_temp_access(
  p_shop_id UUID,
  p_reason_category TEXT,
  p_details TEXT DEFAULT NULL,
  p_approx_distance_m INTEGER DEFAULT NULL,
  p_requested_minutes INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_global public.workforce_global_settings%ROWTYPE;
  v_prof_id UUID;
  v_shop public.shops%ROWTYPE;
  v_mins INTEGER;
  v_id UUID;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  IF NOT public.is_shop_staff(p_shop_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'You are not assigned to this salon.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  IF NOT COALESCE(v_global.temp_approval_enabled, true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'DISABLED', 'message', 'Temporary approvals are disabled.');
  END IF;

  v_mins := LEAST(COALESCE(v_global.max_temp_approval_minutes, 120), GREATEST(15, COALESCE(p_requested_minutes, 30)));
  v_prof_id := public.ensure_professional_profile_for_user(v_uid);
  SELECT * INTO v_shop FROM public.shops WHERE id = p_shop_id;

  INSERT INTO public.staff_temp_access_requests (
    shop_id, user_id, professional_id, reason_category, details, approx_distance_m, requested_minutes
  ) VALUES (
    p_shop_id, v_uid, v_prof_id, p_reason_category, NULLIF(left(trim(COALESCE(p_details, '')), 400), ''), p_approx_distance_m, v_mins
  )
  RETURNING id INTO v_id;

  INSERT INTO public.notifications (user_id, title, message, type, metadata)
  VALUES (
    v_shop.owner_id,
    'Trimly',
    'Temporary attendance access requested for ' || v_shop.name || ' (' || v_mins || ' min).',
    'workforce_alert',
    jsonb_build_object('event_key', 'temp_req:' || v_id::text, 'shop_id', p_shop_id)
  ) ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object('success', true, 'request_id', v_id, 'message', 'Approval request sent to your salon owner.');
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_decide_temp_access(
  p_request_id UUID,
  p_decision TEXT,
  p_approved_minutes INTEGER DEFAULT 30,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_req public.staff_temp_access_requests%ROWTYPE;
  v_global public.workforce_global_settings%ROWTYPE;
  v_mins INTEGER;
  v_exp TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;

  SELECT * INTO v_req FROM public.staff_temp_access_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Request not found.');
  END IF;
  IF v_req.user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'SELF_APPROVAL_BLOCKED', 'message', 'You cannot approve your own request.');
  END IF;
  IF NOT (public.is_shop_owner(v_req.shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can decide this request.');
  END IF;
  IF p_decision NOT IN ('approved', 'rejected', 'revoked') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_DECISION', 'message', 'Invalid decision.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  v_mins := LEAST(COALESCE(v_global.max_temp_approval_minutes, 120), GREATEST(15, COALESCE(p_approved_minutes, v_req.requested_minutes)));
  v_exp := CASE WHEN p_decision = 'approved' THEN v_now + make_interval(mins => v_mins) ELSE v_now END;

  UPDATE public.staff_temp_access_requests
  SET status = p_decision,
      approved_minutes = CASE WHEN p_decision = 'approved' THEN v_mins ELSE approved_minutes END,
      decision_reason = NULLIF(left(trim(COALESCE(p_reason, '')), 300), ''),
      decided_by = v_uid,
      decided_at = v_now,
      expires_at = v_exp
  WHERE id = p_request_id;

  IF p_decision = 'approved' THEN
    UPDATE public.staff_attendance_sessions
    SET verification_status = 'temp_approved',
        verification_method = 'owner_approval',
        verification_expires_at = v_exp,
        active_approval_id = p_request_id,
        approved_by = v_uid,
        status = CASE WHEN status IN ('outside_salon', 'location_unverified') THEN 'temporarily_approved' ELSE status END,
        updated_at = v_now
    WHERE user_id = v_req.user_id AND shop_id = v_req.shop_id AND check_out_at IS NULL;
  ELSIF p_decision = 'revoked' THEN
    UPDATE public.staff_attendance_sessions
    SET verification_expires_at = v_now,
        verification_status = 'unverified',
        status = 'location_unverified',
        updated_at = v_now
    WHERE active_approval_id = p_request_id AND check_out_at IS NULL;
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'TEMP_ACCESS_' || upper(p_decision), 'staff_temp_access_requests', p_request_id::text, jsonb_build_object(
    'shop_id', v_req.shop_id, 'staff_user_id', v_req.user_id, 'approved_minutes', v_mins, 'reason', p_reason
  ));

  RETURN jsonb_build_object('success', true, 'status', p_decision, 'expires_at', v_exp);
END;
$$;

-- ============================================================================
-- 10. STAFF MY ATTENDANCE, OWNER DASHBOARD & ADMIN WORKFORCE CONTROL RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_my_attendance_summary(p_month TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_month_start DATE;
  v_month_end DATE;
  v_shop_id UUID;
  v_tz TEXT := 'Asia/Kolkata';
  v_weekly_holidays INTEGER[] := '{}';
  v_holidays JSONB := '[]'::jsonb;
  v_today JSONB;
  v_sessions JSONB := '[]'::jsonb;
  v_corrections JSONB := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;

  SELECT ss.shop_id, COALESCE(NULLIF(trim(sh.timezone), ''), 'Asia/Kolkata'), COALESCE(sh.weekly_holidays, '{}'::integer[])
  INTO v_shop_id, v_tz, v_weekly_holidays
  FROM public.shop_staff ss
  JOIN public.shops sh ON sh.id = ss.shop_id
  WHERE ss.user_id = v_uid
  ORDER BY ss.created_at DESC
  LIMIT 1;

  v_month_start := COALESCE(
    CASE WHEN p_month ~ '^[0-9]{4}-[0-9]{2}$' THEN to_date(p_month || '-01', 'YYYY-MM-DD') ELSE NULL END,
    date_trunc('month', timezone(v_tz, now()))::date
  );
  v_month_end := (v_month_start + interval '1 month' - interval '1 day')::date;

  SELECT to_jsonb(s) INTO v_today
  FROM (
    SELECT * FROM public.staff_attendance_sessions
    WHERE user_id = v_uid
    ORDER BY (check_out_at IS NULL) DESC, check_in_at DESC
    LIMIT 1
  ) s;

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_sessions
  FROM (
    SELECT
      a.id, a.attendance_date, a.status, a.check_in_at, a.check_out_at,
      a.total_break_minutes, a.total_work_minutes, a.late_arrival_minutes,
      a.early_departure_minutes, a.overtime_minutes, a.verification_method,
      a.verification_status, sh.name AS shop_name
    FROM public.staff_attendance_sessions a
    JOIN public.shops sh ON sh.id = a.shop_id
    WHERE a.user_id = v_uid
      AND a.attendance_date BETWEEN v_month_start AND v_month_end
    ORDER BY a.attendance_date DESC, a.check_in_at DESC
  ) r;

  IF v_shop_id IS NOT NULL THEN
    BEGIN
      SELECT COALESCE(jsonb_agg(holiday_date::text), '[]'::jsonb) INTO v_holidays
      FROM public.shop_holidays
      WHERE shop_id = v_shop_id AND holiday_date BETWEEN v_month_start AND v_month_end;
    EXCEPTION WHEN undefined_table THEN
      v_holidays := '[]'::jsonb;
    END;
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(c)::jsonb), '[]'::jsonb) INTO v_corrections
  FROM (
    SELECT id, attendance_session_id, requested_check_in_at, requested_check_out_at, reason, status, decision_reason, created_at
    FROM public.attendance_correction_requests
    WHERE user_id = v_uid
    ORDER BY created_at DESC
    LIMIT 20
  ) c;

  RETURN jsonb_build_object(
    'success', true,
    'timezone', v_tz,
    'month', to_char(v_month_start, 'YYYY-MM'),
    'weekly_holidays', to_jsonb(v_weekly_holidays),
    'holidays', v_holidays,
    'today', v_today,
    'sessions', v_sessions,
    'corrections', v_corrections
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.request_attendance_correction(
  p_session_id UUID,
  p_requested_check_in TIMESTAMPTZ,
  p_requested_check_out TIMESTAMPTZ,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_sess public.staff_attendance_sessions%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  SELECT * INTO v_sess FROM public.staff_attendance_sessions WHERE id = p_session_id AND user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Attendance record not found.');
  END IF;
  IF length(trim(COALESCE(p_reason, ''))) < 5 THEN
    RETURN jsonb_build_object('success', false, 'error', 'REASON_REQUIRED', 'message', 'Please explain the correction needed.');
  END IF;

  INSERT INTO public.attendance_correction_requests (
    attendance_session_id, shop_id, user_id, requested_check_in_at, requested_check_out_at, reason
  ) VALUES (
    p_session_id, v_sess.shop_id, v_uid, p_requested_check_in, p_requested_check_out, trim(p_reason)
  );
  RETURN jsonb_build_object('success', true, 'message', 'Correction request submitted for owner review.');
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_get_workforce_dashboard(
  p_shop_id UUID,
  p_date_from DATE DEFAULT NULL,
  p_date_to DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_global public.workforce_global_settings%ROWTYPE;
  v_cfg public.salon_geofencing_settings%ROWTYPE;
  v_from DATE := COALESCE(p_date_from, CURRENT_DATE - 7);
  v_to DATE := COALESCE(p_date_to, CURRENT_DATE);
  v_pending_approvals JSONB := '[]'::jsonb;
  v_pending_corrections JSONB := '[]'::jsonb;
  v_history JSONB := '[]'::jsonb;
  v_live_counts JSONB;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  SELECT * INTO v_cfg FROM public.salon_geofencing_settings WHERE shop_id = p_shop_id;
  IF NOT FOUND THEN
    v_cfg.shop_id := p_shop_id;
    v_cfg.enabled := COALESCE(v_global.geofencing_enabled, true);
    v_cfg.allowed_radius_m := COALESCE(v_global.default_allowed_radius_m, 100);
    v_cfg.warning_radius_m := COALESCE(v_global.default_warning_radius_m, 150);
    v_cfg.grace_period_minutes := COALESCE(v_global.default_grace_period_minutes, 5);
    v_cfg.max_gps_accuracy_m := COALESCE(v_global.max_gps_accuracy_m, 50);
    v_cfg.recheck_interval_minutes := COALESCE(v_global.recheck_interval_minutes, 5);
    v_cfg.qr_verification_enabled := COALESCE(v_global.qr_verification_enabled, true);
    v_cfg.qr_fallback_enabled := false;
  END IF;

  SELECT jsonb_build_object(
    'total_staff', (SELECT COUNT(*)::integer FROM public.shop_staff WHERE shop_id = p_shop_id),
    'checked_in', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE shop_id = p_shop_id AND check_out_at IS NULL),
    'available', (SELECT COUNT(*)::integer FROM public.barbers WHERE shop_id = p_shop_id AND is_active = true AND COALESCE(membership_status, 'active') <> 'former'),
    'on_break', (SELECT COUNT(*)::integer FROM public.staff_breaks WHERE shop_id = p_shop_id AND ended_at IS NULL),
    'outside_salon', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE shop_id = p_shop_id AND check_out_at IS NULL AND verification_status = 'outside'),
    'pending_approvals', (SELECT COUNT(*)::integer FROM public.staff_temp_access_requests WHERE shop_id = p_shop_id AND status = 'pending'),
    'checked_out_today', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE shop_id = p_shop_id AND attendance_date = CURRENT_DATE AND check_out_at IS NOT NULL)
  ) INTO v_live_counts;

  SELECT COALESCE(jsonb_agg(row_to_json(r)::jsonb), '[]'::jsonb) INTO v_pending_approvals
  FROM (
    SELECT
      t.id, t.user_id, p.full_name AS worker_name, p.avatar_url,
      pp.professional_code AS worker_id, t.reason_category, t.details,
      t.approx_distance_m, t.requested_minutes, t.status, t.expires_at, t.created_at
    FROM public.staff_temp_access_requests t
    JOIN public.profiles p ON p.id = t.user_id
    LEFT JOIN public.professional_profiles pp ON pp.id = t.professional_id
    WHERE t.shop_id = p_shop_id AND t.status IN ('pending', 'approved')
    ORDER BY (t.status = 'pending') DESC, t.created_at DESC
    LIMIT 30
  ) r;

  SELECT COALESCE(jsonb_agg(row_to_json(c)::jsonb), '[]'::jsonb) INTO v_pending_corrections
  FROM (
    SELECT
      cr.id, cr.attendance_session_id, p.full_name AS worker_name,
      cr.requested_check_in_at, cr.requested_check_out_at, cr.reason, cr.status, cr.created_at
    FROM public.attendance_correction_requests cr
    JOIN public.profiles p ON p.id = cr.user_id
    WHERE cr.shop_id = p_shop_id AND cr.status = 'pending'
    ORDER BY cr.created_at DESC
    LIMIT 20
  ) c;

  SELECT COALESCE(jsonb_agg(row_to_json(h)::jsonb), '[]'::jsonb) INTO v_history
  FROM (
    SELECT
      a.id, p.full_name AS worker_name, pp.professional_code AS worker_id,
      a.attendance_date, a.check_in_at, a.check_out_at,
      a.total_work_minutes, a.total_break_minutes,
      a.late_arrival_minutes, a.early_departure_minutes, a.overtime_minutes,
      a.verification_method, a.verification_status, a.status
    FROM public.staff_attendance_sessions a
    JOIN public.profiles p ON p.id = a.user_id
    LEFT JOIN public.professional_profiles pp ON pp.id = a.professional_id
    WHERE a.shop_id = p_shop_id
      AND a.attendance_date BETWEEN v_from AND v_to
    ORDER BY a.attendance_date DESC, a.check_in_at DESC
    LIMIT 200
  ) h;

  RETURN jsonb_build_object(
    'success', true,
    'settings', to_jsonb(v_cfg),
    'limits', jsonb_build_object(
      'min_radius_m', COALESCE(v_global.min_allowed_radius_m, 50),
      'max_radius_m', COALESCE(v_global.max_allowed_radius_m, 500),
      'max_temp_approval_minutes', COALESCE(v_global.max_temp_approval_minutes, 120),
      'allow_owner_configuration', COALESCE(v_global.allow_owner_configuration, true)
    ),
    'live', v_live_counts,
    'approvals', v_pending_approvals,
    'corrections', v_pending_corrections,
    'history', v_history
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_update_geofencing_settings(
  p_shop_id UUID,
  p_enabled BOOLEAN,
  p_allowed_radius_m INTEGER,
  p_warning_radius_m INTEGER,
  p_grace_period_minutes INTEGER,
  p_max_gps_accuracy_m INTEGER,
  p_qr_verification_enabled BOOLEAN,
  p_qr_fallback_enabled BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_global public.workforce_global_settings%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
  END IF;
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can update these settings.');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;
  IF NOT COALESCE(v_global.allow_owner_configuration, true) AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'LOCKED_BY_ADMIN', 'message', 'Location settings are managed by platform administrators.');
  END IF;
  IF p_allowed_radius_m < COALESCE(v_global.min_allowed_radius_m, 50) OR p_allowed_radius_m > COALESCE(v_global.max_allowed_radius_m, 500) THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_RADIUS', 'message', 'Allowed radius must be within platform limits (50–500 m).');
  END IF;
  IF p_warning_radius_m < p_allowed_radius_m THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_WARNING', 'message', 'Warning radius must be greater than or equal to the allowed radius.');
  END IF;

  INSERT INTO public.salon_geofencing_settings (
    shop_id, enabled, allowed_radius_m, warning_radius_m,
    grace_period_minutes, max_gps_accuracy_m, qr_verification_enabled,
    qr_fallback_enabled, updated_by, updated_at
  ) VALUES (
    p_shop_id, p_enabled, p_allowed_radius_m, p_warning_radius_m,
    LEAST(60, GREATEST(1, p_grace_period_minutes)),
    LEAST(200, GREATEST(10, p_max_gps_accuracy_m)),
    p_qr_verification_enabled, p_qr_fallback_enabled, v_uid, timezone('utc'::text, now())
  )
  ON CONFLICT (shop_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    allowed_radius_m = EXCLUDED.allowed_radius_m,
    warning_radius_m = EXCLUDED.warning_radius_m,
    grace_period_minutes = EXCLUDED.grace_period_minutes,
    max_gps_accuracy_m = EXCLUDED.max_gps_accuracy_m,
    qr_verification_enabled = EXCLUDED.qr_verification_enabled,
    qr_fallback_enabled = EXCLUDED.qr_fallback_enabled,
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at;

  RETURN jsonb_build_object('success', true, 'message', 'Location and attendance settings saved.');
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_workforce_control()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_scope TEXT := public.get_active_admin_scope();
  v_global public.workforce_global_settings%ROWTYPE;
BEGIN
  IF v_scope IS NULL OR NOT (
    v_scope = 'super_admin'
    OR public.has_admin_permission('workforce.view')
    OR public.has_admin_permission('workforce.analytics')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN');
  END IF;

  SELECT * INTO v_global FROM public.workforce_global_settings WHERE id = 1;

  RETURN jsonb_build_object(
    'success', true,
    'can_configure', (v_scope = 'super_admin' OR public.has_admin_permission('workforce.configure')),
    'settings', to_jsonb(v_global),
    'analytics', jsonb_build_object(
      'salons_with_geofencing', (SELECT COUNT(*)::integer FROM public.salon_geofencing_settings WHERE enabled = true),
      'checked_in_staff', (SELECT COUNT(*)::integer FROM public.staff_attendance_sessions WHERE check_out_at IS NULL),
      'gps_passed', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE method = 'gps' AND result = 'verified' AND created_at >= now() - interval '30 days'),
      'gps_failed', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE method = 'gps' AND result IN ('outside', 'poor_accuracy', 'stale', 'mock_detected') AND created_at >= now() - interval '30 days'),
      'qr_verifications', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE method = 'qr' AND result = 'verified' AND created_at >= now() - interval '30 days'),
      'temp_approvals', (SELECT COUNT(*)::integer FROM public.staff_temp_access_requests WHERE status = 'approved' AND created_at >= now() - interval '30 days'),
      'suspicious_events', (SELECT COUNT(*)::integer FROM public.location_verification_events WHERE array_length(risk_signals, 1) > 0 AND created_at >= now() - interval '30 days'),
      'salons_missing_gps', (SELECT COUNT(*)::integer FROM public.shops WHERE status = 'approved' AND (latitude IS NULL OR longitude IS NULL))
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_workforce_global_settings(p_settings JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_scope TEXT := public.get_active_admin_scope();
  v_allowed INTEGER;
  v_warn INTEGER;
BEGIN
  IF v_scope IS NULL OR NOT (v_scope = 'super_admin' OR public.has_admin_permission('workforce.configure')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Workforce configuration permission required.');
  END IF;

  v_allowed := LEAST(500, GREATEST(50, COALESCE((p_settings->>'default_allowed_radius_m')::integer, 100)));
  v_warn := GREATEST(v_allowed, COALESCE((p_settings->>'default_warning_radius_m')::integer, 150));

  UPDATE public.workforce_global_settings
  SET geofencing_enabled = COALESCE((p_settings->>'geofencing_enabled')::boolean, geofencing_enabled),
      default_allowed_radius_m = v_allowed,
      default_warning_radius_m = v_warn,
      default_grace_period_minutes = LEAST(60, GREATEST(1, COALESCE((p_settings->>'default_grace_period_minutes')::integer, default_grace_period_minutes))),
      max_gps_accuracy_m = LEAST(200, GREATEST(10, COALESCE((p_settings->>'max_gps_accuracy_m')::integer, max_gps_accuracy_m))),
      qr_verification_enabled = COALESCE((p_settings->>'qr_verification_enabled')::boolean, qr_verification_enabled),
      qr_validity_seconds = LEAST(300, GREATEST(30, COALESCE((p_settings->>'qr_validity_seconds')::integer, qr_validity_seconds))),
      temp_approval_enabled = COALESCE((p_settings->>'temp_approval_enabled')::boolean, temp_approval_enabled),
      max_temp_approval_minutes = LEAST(480, GREATEST(15, COALESCE((p_settings->>'max_temp_approval_minutes')::integer, max_temp_approval_minutes))),
      allow_owner_configuration = COALESCE((p_settings->>'allow_owner_configuration')::boolean, allow_owner_configuration),
      suspicious_alerts_enabled = COALESCE((p_settings->>'suspicious_alerts_enabled')::boolean, suspicious_alerts_enabled),
      location_retention_days = LEAST(365, GREATEST(7, COALESCE((p_settings->>'location_retention_days')::integer, location_retention_days))),
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE id = 1;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'WORKFORCE_SETTINGS_UPDATED', 'workforce_global_settings', '1', p_settings);

  RETURN jsonb_build_object('success', true, 'message', 'Platform workforce settings updated.');
END;
$$;

-- ============================================================================
-- 11. FUNCTION GRANTS (AUTHENTICATED ONLY; NO ANON/PUBLIC ACCESS)
-- ============================================================================
REVOKE ALL ON FUNCTION public.verify_staff_workplace_location(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_staff_workplace_location(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_check_in(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_check_in(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TIMESTAMPTZ, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_check_out(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_check_out(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.validate_staff_operational_permission(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_staff_operational_permission(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_generate_attendance_qr(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_generate_attendance_qr(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_redeem_attendance_qr(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_redeem_attendance_qr(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.staff_request_temp_access(UUID, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_request_temp_access(UUID, TEXT, TEXT, INTEGER, INTEGER) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_decide_temp_access(UUID, TEXT, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_decide_temp_access(UUID, TEXT, INTEGER, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_attendance_summary(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_attendance_summary(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.request_attendance_correction(UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_attendance_correction(UUID, TIMESTAMPTZ, TIMESTAMPTZ, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_get_workforce_dashboard(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_get_workforce_dashboard(UUID, DATE, DATE) TO authenticated;

REVOKE ALL ON FUNCTION public.owner_update_geofencing_settings(UUID, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_update_geofencing_settings(UUID, BOOLEAN, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_get_workforce_control() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_workforce_control() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_workforce_global_settings(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_workforce_global_settings(JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.owner_decide_attendance_correction(
  p_correction_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
  v_cr public.attendance_correction_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT public.account_active() THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in again.');
  END IF;
  SELECT * INTO v_cr FROM public.attendance_correction_requests WHERE id = p_correction_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'NOT_FOUND', 'message', 'Correction request not found.');
  END IF;
  IF v_cr.user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'SELF_APPROVAL_BLOCKED', 'message', 'You cannot approve your own correction.');
  END IF;
  IF NOT (public.is_shop_owner(v_cr.shop_id) OR public.is_admin()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN', 'message', 'Only the salon owner can review corrections.');
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_DECISION', 'message', 'Invalid decision.');
  END IF;

  UPDATE public.attendance_correction_requests
  SET status = p_decision,
      decision_reason = NULLIF(left(trim(COALESCE(p_reason, '')), 300), ''),
      decided_by = v_uid,
      decided_at = v_now
  WHERE id = p_correction_id;

  IF p_decision = 'approved' THEN
    UPDATE public.staff_attendance_sessions
    SET check_in_at = COALESCE(v_cr.requested_check_in_at, check_in_at),
        check_out_at = COALESCE(v_cr.requested_check_out_at, check_out_at),
        updated_at = v_now
    WHERE id = v_cr.attendance_session_id;
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'ATTENDANCE_CORRECTION_' || upper(p_decision), 'attendance_correction_requests', p_correction_id::text, jsonb_build_object(
    'session_id', v_cr.attendance_session_id,
    'staff_user_id', v_cr.user_id,
    'requested_check_in_at', v_cr.requested_check_in_at,
    'requested_check_out_at', v_cr.requested_check_out_at,
    'reason', p_reason
  ));

  RETURN jsonb_build_object('success', true, 'status', p_decision);
END;
$$;

REVOKE ALL ON FUNCTION public.owner_decide_attendance_correction(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_decide_attendance_correction(UUID, TEXT, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

