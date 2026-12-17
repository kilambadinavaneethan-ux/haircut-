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
