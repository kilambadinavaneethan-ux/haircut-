-- HISTORICAL SNAPSHOT ONLY. Includes development seed data and outdated account and billing logic. Use numbered migrations instead.
-- QuickCut Platform - Initial Schema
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
    CREATE TYPE queue_status AS ENUM ('waiting', 'in_service', 'completed', 'cancelled', 'no_show');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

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
-- QuickCut operates at â‚¹0 platform fee. No queue entry is billable.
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

-- 6. Monthly Fee Aggregator Function (Deactivated - â‚¹0 Platform Fee Model)
CREATE OR REPLACE FUNCTION public.generate_monthly_fee_record(p_shop_id UUID, p_month TEXT)
RETURNS UUID AS $$
BEGIN
    -- QuickCut operates at â‚¹0 platform fee. No fee invoices are generated.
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
-- âš ï¸  CRITICAL PRODUCTION PROTECTION GUARD:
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
) ON CONFLICT (id) DO UPDATE SET 
    encrypted_password = EXCLUDED.encrypted_password,
    confirmation_token = EXCLUDED.confirmation_token,
    recovery_token = EXCLUDED.recovery_token,
    email_change_token_new = EXCLUDED.email_change_token_new,
    email_change = EXCLUDED.email_change,
    email_change_token_current = EXCLUDED.email_change_token_current,
    phone_change = EXCLUDED.phone_change,
    phone_change_token = EXCLUDED.phone_change_token,
    reauthentication_token = EXCLUDED.reauthentication_token;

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
) ON CONFLICT (id) DO UPDATE SET 
    encrypted_password = EXCLUDED.encrypted_password,
    confirmation_token = EXCLUDED.confirmation_token,
    recovery_token = EXCLUDED.recovery_token,
    email_change_token_new = EXCLUDED.email_change_token_new,
    email_change = EXCLUDED.email_change,
    email_change_token_current = EXCLUDED.email_change_token_current,
    phone_change = EXCLUDED.phone_change,
    phone_change_token = EXCLUDED.phone_change_token,
    reauthentication_token = EXCLUDED.reauthentication_token;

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
) ON CONFLICT (id) DO UPDATE SET 
    encrypted_password = EXCLUDED.encrypted_password,
    confirmation_token = EXCLUDED.confirmation_token,
    recovery_token = EXCLUDED.recovery_token,
    email_change_token_new = EXCLUDED.email_change_token_new,
    email_change = EXCLUDED.email_change,
    email_change_token_current = EXCLUDED.email_change_token_current,
    phone_change = EXCLUDED.phone_change,
    phone_change_token = EXCLUDED.phone_change_token,
    reauthentication_token = EXCLUDED.reauthentication_token;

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
) ON CONFLICT (id) DO UPDATE SET 
    encrypted_password = EXCLUDED.encrypted_password,
    confirmation_token = EXCLUDED.confirmation_token,
    recovery_token = EXCLUDED.recovery_token,
    email_change_token_new = EXCLUDED.email_change_token_new,
    email_change = EXCLUDED.email_change,
    email_change_token_current = EXCLUDED.email_change_token_current,
    phone_change = EXCLUDED.phone_change,
    phone_change_token = EXCLUDED.phone_change_token,
    reauthentication_token = EXCLUDED.reauthentication_token;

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
) ON CONFLICT (id) DO UPDATE SET 
    encrypted_password = EXCLUDED.encrypted_password,
    confirmation_token = EXCLUDED.confirmation_token,
    recovery_token = EXCLUDED.recovery_token,
    email_change_token_new = EXCLUDED.email_change_token_new,
    email_change = EXCLUDED.email_change,
    email_change_token_current = EXCLUDED.email_change_token_current,
    phone_change = EXCLUDED.phone_change,
    phone_change_token = EXCLUDED.phone_change_token,
    reauthentication_token = EXCLUDED.reauthentication_token;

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

-- 2. Insert Profiles (Mapped to above auth.users)
-- Admin
INSERT INTO public.profiles (id, role, full_name, phone, avatar_url)
VALUES (
    '00000000-0000-0000-0000-000000000001',
    'admin',
    'Platform Administrator',
    '+91 98765 00001',
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'
) ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name;

-- Shop Owner: Alex Miller
INSERT INTO public.profiles (id, role, full_name, phone, avatar_url)
VALUES (
    '00000000-0000-0000-0000-000000000002',
    'owner',
    'Alex Miller',
    '+91 98765 00002',
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150'
) ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name;

-- Staff: Sam Barber
INSERT INTO public.profiles (id, role, full_name, phone, avatar_url)
VALUES (
    '00000000-0000-0000-0000-000000000003',
    'staff',
    'Sam Wilson',
    '+91 98765 00003',
    'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150'
) ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name;

-- Customer 1: Rahul Sharma
INSERT INTO public.profiles (id, role, full_name, phone, avatar_url)
VALUES (
    '00000000-0000-0000-0000-000000000004',
    'customer',
    'Rahul Sharma',
    '+91 98765 00004',
    'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=150'
) ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name;

-- Customer 2: Priya Patel
INSERT INTO public.profiles (id, role, full_name, phone, avatar_url)
VALUES (
    '00000000-0000-0000-0000-000000000005',
    'customer',
    'Priya Patel',
    '+91 98765 00005',
    'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150'
) ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name;

-- Insert Shops
-- 1. Crown & Blade Barbershop (Approved)
INSERT INTO public.shops (id, owner_id, name, address, phone, latitude, longitude, status, opening_time, closing_time)
VALUES (
    '10000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000002',
    'Crown & Blade Barbershop',
    '42 Brigade Road, Indiranagar, Bengaluru',
    '+91 80 4123 4567',
    12.9716,
    77.5946,
    'approved',
    '09:00:00',
    '21:00:00'
) ON CONFLICT (id) DO NOTHING;

-- 2. Urban Fades Lounge (Pending Admin Approval)
INSERT INTO public.shops (id, owner_id, name, address, phone, latitude, longitude, status, opening_time, closing_time)
VALUES (
    '10000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000002',
    'Urban Fades Lounge',
    '18 Koramangala 5th Block, Bengaluru',
    '+91 80 4987 6543',
    12.9352,
    77.6245,
    'pending',
    '10:00:00',
    '22:00:00'
) ON CONFLICT (id) DO NOTHING;

-- Insert Staff Assignment
INSERT INTO public.shop_staff (id, shop_id, user_id, role)
VALUES (
    '20000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000003',
    'senior_barber'
) ON CONFLICT (id) DO NOTHING;

-- Insert Barbers / Chairs
INSERT INTO public.barbers (id, shop_id, user_id, name, is_active)
VALUES 
(
    '30000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000003',
    'Sam Wilson (Master Stylist)',
    true
),
(
    '30000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000001',
    NULL,
    'Leo Gomez (Fade Specialist)',
    true
),
(
    '30000000-0000-0000-0000-000000000003',
    '10000000-0000-0000-0000-000000000001',
    NULL,
    'Marco Rossi (Beard Artist)',
    true
) ON CONFLICT (id) DO NOTHING;

-- Insert Services
INSERT INTO public.services (id, shop_id, name, price, avg_minutes, is_active)
VALUES
(
    '40000000-0000-0000-0000-000000000001',
    '10000000-0000-0000-0000-000000000001',
    'Classic Haircut & Styling',
    350.00,
    25,
    true
),
(
    '40000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000001',
    'Beard Sculpting & Hot Towel',
    200.00,
    15,
    true
),
(
    '40000000-0000-0000-0000-000000000003',
    '10000000-0000-0000-0000-000000000001',
    'The Executive Royal Package (Hair + Beard + Wash)',
    650.00,
    45,
    true
) ON CONFLICT (id) DO NOTHING;

-- Insert Queue Entries demonstrating logic:
-- 1. In Service entry (Rahul Sharma, Classic Haircut = 25 mins)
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
) ON CONFLICT (id) DO NOTHING;

-- 2. Waiting entry (Priya Patel, Beard/Trim = 15 mins). 
-- Wait time will be calculated dynamically based on entries ahead!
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
) ON CONFLICT (id) DO NOTHING;

-- 3. Completed entry (Customer QR Check-in + Staff Completion + Not Walkin)
-- QuickCut operates at â‚¹0 platform fee. No service is billable.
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
) ON CONFLICT (id) DO NOTHING;

-- 4. Completed Walk-In entry (Should NOT be billable: is_walkin = true)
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
) ON CONFLICT (id) DO NOTHING;

-- Insert Fee Record for Shop (Demonstrates Rs 5 per billable service)
-- Insert Notifications
INSERT INTO public.notifications (user_id, title, message, type, read)
VALUES 
(
    '00000000-0000-0000-0000-000000000004',
    'Your Turn is Approaching!',
    'Crown & Blade Barbershop: Sam Wilson is ready to welcome you shortly.',
    'queue_update',
    false
);

-- Insert Support Ticket
INSERT INTO public.support_tickets (user_id, shop_id, subject, message, status, priority)
VALUES (
    '00000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000001',
    'Inquiry about QR Scanner Hardware Support',
    'We are planning to add a fixed tablet scanner at our entrance. Does the staff app support continuous camera scan mode?',
    'open',
    'medium'
);

-- Insert Audit Log
INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
VALUES (
    '00000000-0000-0000-0000-000000000001',
    'SHOP_APPROVED',
    'shops',
    '10000000-0000-0000-0000-000000000001',
    '{"shop_name": "Crown & Blade Barbershop", "reviewer": "admin"}'::jsonb
);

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
    -- QuickCut operates at â‚¹0 platform fee. No queue entry is billable.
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
-- QuickCut operates with ZERO platform fees (â‚¹0 per service, â‚¹0 monthly subscription, â‚¹0 commission).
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
        'message', 'Platform fee is â‚¹0. No fee payment is required.',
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
REVOKE ALL ON FUNCTION public.fn_compute_queue_entry_billable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_assign_queue_number() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_handle_shop_status_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_prevent_profile_role_escalation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_protect_fee_record_updates() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_protect_shop_updates() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_adjust_fee_record(UUID, fee_status, NUMERIC, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_fee_record(UUID, fee_status, NUMERIC, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.dispute_fee_record(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dispute_fee_record(UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.generate_monthly_fee_record(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_monthly_fee_record(UUID, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.process_fee_payment(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_fee_payment(UUID, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.join_queue(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_queue(UUID, UUID, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.log_staff_audit_event(TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_staff_audit_event(TEXT, TEXT, JSONB) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.start_service_atomic(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_service_atomic(UUID, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated, service_role;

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

-- Notify PostgREST to reload the schema cache immediately
NOTIFY pgrst, 'reload schema';

SELECT 'SUCCESS: QuickCut database setup completed successfully! PostgREST schema cache reloaded.' AS result;
