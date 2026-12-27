-- Trimly Pre-Launch Privacy, Legal, Grievance & Compliance System
-- Migration: 20261227000005_legal_privacy_compliance_system.sql
--
-- Environment & Safety Guarantees:
--   - Forward-only, idempotent DDL (safe to apply once on staging after review).
--   - Zero auto-published legal documents (status defaults strictly to 'draft').
--   - Fail-closed legal approvals (wallet_refund_policy_approved defaults to false).
--   - Non-recursive RLS using (select auth.uid()) and explicit profiles.admin_scope helper.
--   - SECURITY DEFINER functions pin search_path = public, pg_temp and revoke public EXECUTE.
--   - Preserves existing shop_reviews, request_my_account_deletion, and wallet/payment tables.

BEGIN;

-- 1. Helper: non-recursive compliance role checker (never references admin_users!)
CREATE OR REPLACE FUNCTION public.has_compliance_role(p_allowed_scopes TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
      AND p.role = 'admin'
      AND p.admin_scope = ANY(p_allowed_scopes)
  );
$$;

REVOKE ALL ON FUNCTION public.has_compliance_role(TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_compliance_role(TEXT[]) TO authenticated;

-- 2. Legal Business Details & Global Compliance Flags (singleton id = 1)
CREATE TABLE IF NOT EXISTS public.legal_business_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  brand_name TEXT NOT NULL DEFAULT 'Trimly',
  legal_entity_name TEXT,
  support_email TEXT,
  support_phone TEXT,
  business_address TEXT,
  grievance_officer_name TEXT,
  grievance_officer_email TEXT,
  grievance_officer_phone TEXT,
  registration_details TEXT,
  jurisdiction_city TEXT,
  wallet_refund_policy_approved BOOLEAN NOT NULL DEFAULT false,
  ppi_legal_review_completed BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.legal_business_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- 3. Versioned Bilingual Legal Documents (EN + TA)
CREATE TABLE IF NOT EXISTS public.legal_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_type TEXT NOT NULL CHECK (doc_type IN (
    'privacy_policy',
    'terms_conditions',
    'cookie_policy',
    'cancellation_refund_policy',
    'wallet_policy'
  )),
  version TEXT NOT NULL CHECK (length(trim(version)) BETWEEN 3 AND 32),
  title_en TEXT NOT NULL CHECK (length(trim(title_en)) >= 3),
  title_ta TEXT NOT NULL CHECK (length(trim(title_ta)) >= 2),
  summary_en TEXT NOT NULL DEFAULT '',
  summary_ta TEXT NOT NULL DEFAULT '',
  body_en TEXT NOT NULL CHECK (length(trim(body_en)) >= 30),
  body_ta TEXT NOT NULL CHECK (length(trim(body_ta)) >= 20),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  effective_at TIMESTAMPTZ,
  requires_reconsent BOOLEAN NOT NULL DEFAULT false,
  is_legal_reviewed BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  published_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  UNIQUE (doc_type, version)
);

CREATE INDEX IF NOT EXISTS idx_legal_documents_type_status
  ON public.legal_documents (doc_type, status, published_at DESC);

-- Ensure at most one currently published version per doc_type
CREATE UNIQUE INDEX IF NOT EXISTS idx_legal_documents_one_published
  ON public.legal_documents (doc_type)
  WHERE status = 'published';

-- 4. Policy Acceptances & Separate Consent Ledger (supports easy withdrawal)
CREATE TABLE IF NOT EXISTS public.user_policy_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL CHECK (doc_type IN (
    'privacy_policy',
    'terms_conditions',
    'cookie_policy',
    'cancellation_refund_policy',
    'wallet_policy'
  )),
  doc_version TEXT NOT NULL CHECK (length(trim(doc_version)) BETWEEN 1 AND 32),
  document_id UUID REFERENCES public.legal_documents(id) ON DELETE SET NULL,
  consent_purpose TEXT NOT NULL CHECK (consent_purpose IN (
    'terms_privacy',
    'marketing_email',
    'marketing_sms',
    'optional_diagnostics',
    'location_foreground',
    'refund_wallet_alternative'
  )),
  granted BOOLEAN NOT NULL,
  source_app TEXT NOT NULL CHECK (source_app IN (
    'customer', 'staff', 'owner_mobile', 'admin_mobile', 'owner_web', 'admin_web'
  )),
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  withdrawn_at TIMESTAMPTZ,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_user_policy_acceptances_user
  ON public.user_policy_acceptances (user_id, consent_purpose, accepted_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_policy_acceptances_doc
  ON public.user_policy_acceptances (doc_type, doc_version);

-- 5. Privacy Requests, DSARs, Grievances & Refund Complaints (48h ack / 30d SLA)
CREATE TABLE IF NOT EXISTS public.privacy_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code TEXT NOT NULL UNIQUE DEFAULT ('TR-PR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_type TEXT NOT NULL CHECK (request_type IN (
    'data_export',
    'data_correction',
    'account_deletion',
    'consent_withdrawal',
    'grievance',
    'refund_complaint'
  )),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN (
    'open', 'acknowledged', 'in_progress', 'resolved', 'rejected'
  )),
  subject TEXT NOT NULL CHECK (length(trim(subject)) BETWEEN 3 AND 160),
  details TEXT NOT NULL CHECK (length(trim(details)) BETWEEN 5 AND 4000),
  ack_due_at TIMESTAMPTZ NOT NULL DEFAULT (timezone('utc'::text, now()) + interval '48 hours'),
  resolution_due_at TIMESTAMPTZ NOT NULL DEFAULT (timezone('utc'::text, now()) + interval '30 days'),
  acknowledged_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  resolution_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_privacy_requests_user
  ON public.privacy_requests (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_privacy_requests_status_due
  ON public.privacy_requests (status, ack_due_at ASC);

-- 6. Admin 20-Point Compliance Checklist Tracker
CREATE TABLE IF NOT EXISTS public.compliance_checklist_items (
  item_number INTEGER PRIMARY KEY CHECK (item_number BETWEEN 1 AND 20),
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'legal_review' CHECK (status IN (
    'completed_verified',
    'partially_completed',
    'critical_issue',
    'manual_config',
    'legal_review'
  )),
  priority TEXT NOT NULL DEFAULT 'P1' CHECK (priority IN ('P0', 'P1', 'P2')),
  notes TEXT NOT NULL DEFAULT '',
  last_reviewed_at TIMESTAMPTZ,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 7. Reuse existing public.review_reports table (created in 20261217000002)
--    with review_id, reporter_id, reporter_role, and UNIQUE(review_id, reporter_id).
CREATE INDEX IF NOT EXISTS idx_review_reports_review_created
  ON public.review_reports (review_id, created_at DESC);

-- 8. Row Level Security & Least-Privilege Grants
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'legal_business_settings',
    'legal_documents',
    'user_policy_acceptances',
    'privacy_requests',
    'compliance_checklist_items'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
  END LOOP;
END $$;

GRANT SELECT ON public.legal_business_settings TO anon, authenticated;
DROP POLICY IF EXISTS legal_business_read ON public.legal_business_settings;
CREATE POLICY legal_business_read ON public.legal_business_settings
  FOR SELECT TO anon, authenticated USING (true);

GRANT SELECT ON public.legal_documents TO anon, authenticated;
DROP POLICY IF EXISTS legal_docs_read_published ON public.legal_documents;
CREATE POLICY legal_docs_read_published ON public.legal_documents
  FOR SELECT TO anon, authenticated
  USING (
    status = 'published'
    OR public.has_compliance_role(ARRAY[
      'super_admin','operations_admin','finance_admin','support_admin',
      'account_admin','analytics_admin','review_admin','read_only_analyst'
    ])
  );

GRANT SELECT ON public.user_policy_acceptances TO authenticated;
DROP POLICY IF EXISTS policy_acceptances_read ON public.user_policy_acceptances;
CREATE POLICY policy_acceptances_read ON public.user_policy_acceptances
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.has_compliance_role(ARRAY['super_admin','account_admin','support_admin'])
  );

GRANT SELECT ON public.privacy_requests TO authenticated;
DROP POLICY IF EXISTS privacy_requests_read ON public.privacy_requests;
CREATE POLICY privacy_requests_read ON public.privacy_requests
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR public.has_compliance_role(ARRAY['super_admin','account_admin','support_admin','finance_admin'])
  );

GRANT SELECT ON public.compliance_checklist_items TO authenticated;
DROP POLICY IF EXISTS compliance_checklist_admin_read ON public.compliance_checklist_items;
CREATE POLICY compliance_checklist_admin_read ON public.compliance_checklist_items
  FOR SELECT TO authenticated
  USING (
    public.has_compliance_role(ARRAY[
      'super_admin','operations_admin','finance_admin','support_admin',
      'account_admin','analytics_admin','review_admin','read_only_analyst'
    ])
  );

-- 9. Public & Authenticated RPCs
CREATE OR REPLACE FUNCTION public.get_published_legal_documents()
RETURNS SETOF public.legal_documents
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT *
  FROM public.legal_documents
  WHERE status = 'published'
  ORDER BY doc_type ASC, published_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_published_legal_documents() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_published_legal_documents() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_user_consent(
  p_doc_type TEXT,
  p_doc_version TEXT,
  p_consent_purpose TEXT,
  p_granted BOOLEAN,
  p_source_app TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_doc_id UUID;
  v_id UUID;
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id INTO v_doc_id
  FROM public.legal_documents
  WHERE doc_type = p_doc_type AND version = trim(p_doc_version)
  LIMIT 1;

  INSERT INTO public.user_policy_acceptances (
    user_id, doc_type, doc_version, document_id,
    consent_purpose, granted, source_app, accepted_at, withdrawn_at
  )
  VALUES (
    v_uid, p_doc_type, trim(p_doc_version), v_doc_id,
    p_consent_purpose, p_granted, p_source_app, v_now,
    CASE WHEN p_granted THEN NULL ELSE v_now END
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object(
    'id', v_id,
    'doc_type', p_doc_type,
    'doc_version', trim(p_doc_version),
    'consent_purpose', p_consent_purpose,
    'granted', p_granted,
    'recorded_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_user_consent(TEXT, TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_user_consent(TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_privacy_request(
  p_request_type TEXT,
  p_subject TEXT,
  p_details TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_row public.privacy_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  INSERT INTO public.privacy_requests (user_id, request_type, subject, details)
  VALUES (v_uid, p_request_type, trim(p_subject), trim(p_details))
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'reference_code', v_row.reference_code,
    'status', v_row.status,
    'ack_due_at', v_row.ack_due_at,
    'resolution_due_at', v_row.resolution_due_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_privacy_request(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_privacy_request(TEXT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_privacy_data_export()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_profile JSONB;
  v_consents JSONB;
  v_bookings JSONB;
  v_reviews JSONB;
  v_wallet JSONB;
  v_requests JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT jsonb_build_object(
    'id', p.id,
    'full_name', p.full_name,
    'phone', p.phone,
    'role', p.role,
    'gender', p.gender,
    'customer_code', p.customer_code,
    'hide_name_from_shop', p.hide_name_from_shop,
    'hide_phone_from_shop', p.hide_phone_from_shop,
    'created_at', p.created_at
  ) INTO v_profile
  FROM public.profiles p
  WHERE p.id = v_uid;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'doc_type', a.doc_type,
    'doc_version', a.doc_version,
    'consent_purpose', a.consent_purpose,
    'granted', a.granted,
    'source_app', a.source_app,
    'accepted_at', a.accepted_at,
    'withdrawn_at', a.withdrawn_at
  ) ORDER BY a.accepted_at DESC), '[]'::jsonb) INTO v_consents
  FROM public.user_policy_acceptances a
  WHERE a.user_id = v_uid;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', q.id,
    'shop_id', q.shop_id,
    'status', q.status,
    'created_at', q.created_at
  ) ORDER BY q.created_at DESC), '[]'::jsonb) INTO v_bookings
  FROM (SELECT id, shop_id, status, created_at FROM public.queue_entries WHERE customer_id = v_uid ORDER BY created_at DESC LIMIT 200) q;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'queue_id', r.queue_id,
    'shop_id', r.shop_id,
    'rating', r.rating,
    'comment', r.comment,
    'created_at', r.created_at
  ) ORDER BY r.created_at DESC), '[]'::jsonb) INTO v_reviews
  FROM public.shop_reviews r
  WHERE r.customer_id = v_uid;

  SELECT jsonb_build_object(
    'cash_paise', w.cash_paise,
    'credits_paise', w.credits_paise,
    'frozen_paise', w.frozen_paise,
    'status', w.status
  ) INTO v_wallet
  FROM public.customer_wallets w
  WHERE w.customer_id = v_uid;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'reference_code', pr.reference_code,
    'request_type', pr.request_type,
    'status', pr.status,
    'subject', pr.subject,
    'created_at', pr.created_at,
    'ack_due_at', pr.ack_due_at,
    'resolution_due_at', pr.resolution_due_at
  ) ORDER BY pr.created_at DESC), '[]'::jsonb) INTO v_requests
  FROM public.privacy_requests pr
  WHERE pr.user_id = v_uid;

  RETURN jsonb_build_object(
    'format', 'trimly-customer-data-export-v1',
    'exported_at', timezone('utc'::text, now()),
    'profile', v_profile,
    'consents', v_consents,
    'bookings', v_bookings,
    'reviews', v_reviews,
    'wallet_summary', v_wallet,
    'privacy_requests', v_requests
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_privacy_data_export() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_privacy_data_export() TO authenticated;

-- 10. Super Admin / Compliance RPCs
CREATE OR REPLACE FUNCTION public.admin_upsert_legal_document(
  p_doc_type TEXT,
  p_version TEXT,
  p_title_en TEXT,
  p_title_ta TEXT,
  p_summary_en TEXT,
  p_summary_ta TEXT,
  p_body_en TEXT,
  p_body_ta TEXT,
  p_effective_at TIMESTAMPTZ DEFAULT NULL,
  p_requires_reconsent BOOLEAN DEFAULT false,
  p_is_legal_reviewed BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_row public.legal_documents%ROWTYPE;
BEGIN
  IF NOT public.has_compliance_role(ARRAY['super_admin']) THEN
    RAISE EXCEPTION 'Only Super Admin may create or edit legal policy drafts.';
  END IF;

  INSERT INTO public.legal_documents (
    doc_type, version, title_en, title_ta, summary_en, summary_ta,
    body_en, body_ta, status, effective_at, requires_reconsent,
    is_legal_reviewed, created_by
  )
  VALUES (
    p_doc_type, trim(p_version), trim(p_title_en), trim(p_title_ta),
    trim(coalesce(p_summary_en, '')), trim(coalesce(p_summary_ta, '')),
    trim(p_body_en), trim(p_body_ta), 'draft', p_effective_at,
    coalesce(p_requires_reconsent, false), coalesce(p_is_legal_reviewed, false), v_uid
  )
  ON CONFLICT (doc_type, version) DO UPDATE SET
    title_en = EXCLUDED.title_en,
    title_ta = EXCLUDED.title_ta,
    summary_en = EXCLUDED.summary_en,
    summary_ta = EXCLUDED.summary_ta,
    body_en = EXCLUDED.body_en,
    body_ta = EXCLUDED.body_ta,
    effective_at = EXCLUDED.effective_at,
    requires_reconsent = EXCLUDED.requires_reconsent,
    is_legal_reviewed = EXCLUDED.is_legal_reviewed,
    updated_at = timezone('utc'::text, now())
  WHERE public.legal_documents.status = 'draft'
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Published or archived policy versions are immutable. Create a new version.';
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'LEGAL_DRAFT_SAVED', 'legal_documents', v_row.id::text,
    jsonb_build_object('doc_type', v_row.doc_type, 'version', v_row.version));

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_legal_document(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, BOOLEAN, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_legal_document(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, BOOLEAN, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_publish_legal_document(
  p_document_id UUID,
  p_requires_reconsent BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_doc public.legal_documents%ROWTYPE;
BEGIN
  IF NOT public.has_compliance_role(ARRAY['super_admin']) THEN
    RAISE EXCEPTION 'Only Super Admin may publish legal documents.';
  END IF;

  SELECT * INTO v_doc FROM public.legal_documents WHERE id = p_document_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Legal document not found.';
  END IF;
  IF v_doc.is_legal_reviewed IS NOT TRUE THEN
    RAISE EXCEPTION 'Confirm legal review before publishing this policy document.';
  END IF;

  UPDATE public.legal_documents
  SET status = 'archived', updated_at = timezone('utc'::text, now())
  WHERE doc_type = v_doc.doc_type AND status = 'published';

  UPDATE public.legal_documents
  SET status = 'published',
      requires_reconsent = coalesce(p_requires_reconsent, v_doc.requires_reconsent),
      published_by = v_uid,
      published_at = timezone('utc'::text, now()),
      effective_at = coalesce(v_doc.effective_at, timezone('utc'::text, now())),
      updated_at = timezone('utc'::text, now())
  WHERE id = p_document_id
  RETURNING * INTO v_doc;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'LEGAL_POLICY_PUBLISHED', 'legal_documents', v_doc.id::text,
    jsonb_build_object('doc_type', v_doc.doc_type, 'version', v_doc.version, 'requires_reconsent', v_doc.requires_reconsent));

  RETURN to_jsonb(v_doc);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_publish_legal_document(UUID, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_publish_legal_document(UUID, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_privacy_request(
  p_request_id UUID,
  p_status TEXT,
  p_resolution_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_row public.privacy_requests%ROWTYPE;
BEGIN
  IF NOT public.has_compliance_role(ARRAY['super_admin','account_admin','support_admin','finance_admin']) THEN
    RAISE EXCEPTION 'Not authorized to manage privacy or grievance requests.';
  END IF;

  UPDATE public.privacy_requests
  SET status = p_status,
      resolution_note = coalesce(nullif(trim(coalesce(p_resolution_note, '')), ''), resolution_note),
      acknowledged_at = CASE WHEN p_status IN ('acknowledged','in_progress','resolved','rejected') AND acknowledged_at IS NULL THEN timezone('utc'::text, now()) ELSE acknowledged_at END,
      resolved_at = CASE WHEN p_status IN ('resolved','rejected') THEN timezone('utc'::text, now()) ELSE resolved_at END,
      assigned_to = coalesce(assigned_to, v_uid),
      updated_at = timezone('utc'::text, now())
  WHERE id = p_request_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Privacy request not found.';
  END IF;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (v_uid, 'PRIVACY_REQUEST_UPDATED', 'privacy_requests', v_row.id::text,
    jsonb_build_object('reference_code', v_row.reference_code, 'status', p_status));

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_privacy_request(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_privacy_request(UUID, TEXT, TEXT) TO authenticated;

-- 11. Deduplicated Review Reporting Companion (reuses existing review_reports schema)
CREATE OR REPLACE FUNCTION public.report_shop_review_v2(p_queue_id UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := (SELECT auth.uid());
  v_review_id UUID;
  v_owner_id UUID;
  v_reporter_role TEXT := 'customer';
  v_report_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF length(trim(coalesce(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Provide a brief reason';
  END IF;

  SELECT id, customer_id INTO v_review_id, v_owner_id
  FROM public.shop_reviews
  WHERE queue_id = p_queue_id;
  IF NOT FOUND OR v_review_id IS NULL THEN
    RAISE EXCEPTION 'Review not found';
  END IF;
  IF v_owner_id = v_uid THEN
    RAISE EXCEPTION 'You cannot report your own review.';
  END IF;

  SELECT coalesce(role::text, 'customer') INTO v_reporter_role
  FROM public.profiles
  WHERE id = v_uid;

  INSERT INTO public.review_reports (review_id, reporter_id, reporter_role, reason)
  VALUES (v_review_id, v_uid, v_reporter_role, left(trim(p_reason), 300))
  ON CONFLICT ON CONSTRAINT uq_review_report_once DO NOTHING;

  SELECT count(*)::integer INTO v_report_count
  FROM public.review_reports
  WHERE review_id = v_review_id;

  -- Require >= 2 distinct reporters before flagging for moderation queue (review stays visible!)
  IF v_report_count >= 2 THEN
    UPDATE public.shop_reviews
    SET is_reported = true,
        report_reason = left(trim(p_reason), 300),
        moderation_status = CASE WHEN moderation_status = 'visible' THEN 'flagged' ELSE moderation_status END
    WHERE id = v_review_id;
  END IF;

  RETURN jsonb_build_object('queue_id', p_queue_id, 'review_id', v_review_id, 'distinct_reports', v_report_count);
END;
$$;

REVOKE ALL ON FUNCTION public.report_shop_review_v2(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.report_shop_review_v2(UUID, TEXT) TO authenticated;

COMMIT;
