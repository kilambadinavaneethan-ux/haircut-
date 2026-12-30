-- Unauthenticated website enquiries have no verified profile. Never use them
-- to change an account, process a refund or initiate a formal privacy action.
BEGIN;

CREATE TABLE public.website_enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  category text NOT NULL CHECK (category IN (
    'general', 'booking', 'payment', 'refund', 'privacy', 'partnership'
  )),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 80),
  contact_method text NOT NULL CHECK (contact_method IN ('phone', 'email')),
  contact text NOT NULL CHECK (
    (contact_method = 'phone' AND contact ~ '^[+]?[0-9]{8,15}$') OR
    (contact_method = 'email' AND length(contact) <= 254 AND
      contact ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$')
  ),
  message text NOT NULL CHECK (length(btrim(message)) BETWEEN 10 AND 2000),
  salon_name text,
  CHECK (CASE WHEN category = 'partnership'
    THEN salon_name IS NOT NULL AND length(btrim(salon_name)) BETWEEN 2 AND 120
    ELSE salon_name IS NULL END),
  consent_to_contact boolean NOT NULL CHECK (consent_to_contact IS TRUE),
  status public.ticket_status NOT NULL DEFAULT 'open',
  -- A keyed fingerprint allows replay detection without storing the challenge.
  challenge_hash text UNIQUE NOT NULL CHECK (challenge_hash ~ '^[a-f0-9]{64}$')
);

CREATE INDEX website_enquiries_created ON public.website_enquiries (created_at DESC);
ALTER TABLE public.website_enquiries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.website_enquiries FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT (id, created_at, category, name, contact_method, contact,
  message, salon_name, consent_to_contact, status) ON public.website_enquiries TO authenticated;
GRANT UPDATE (status) ON public.website_enquiries TO authenticated;
CREATE POLICY website_enquiry_review ON public.website_enquiries
  FOR SELECT TO authenticated USING ((SELECT public.has_admin_permission('support.manage')));
CREATE POLICY website_enquiry_status ON public.website_enquiries
  FOR UPDATE TO authenticated USING ((SELECT public.has_admin_permission('support.manage')))
  WITH CHECK ((SELECT public.has_admin_permission('support.manage')));

-- Sole service-role write path. One short transaction serializes checks and
-- inserts across Edge instances. The index bounds scans to the latest hour.
CREATE FUNCTION public.submit_website_enquiry(
  p_category text, p_name text, p_contact_method text, p_contact text, p_message text,
  p_salon_name text, p_consent boolean, p_challenge_hash text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_time timestamptz;
  v_reference uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(20261229, 2);
  -- An open browser may still have the form enabled after a policy is withdrawn.
  IF NOT EXISTS (
    SELECT 1 FROM public.legal_documents
    WHERE doc_type = 'privacy_policy' AND status = 'published'
      AND is_legal_reviewed IS TRUE AND effective_at <= now() AND published_at <= now()
      AND length(trim(body_en)) > 0
  ) THEN
    RAISE EXCEPTION 'Website intake unavailable' USING ERRCODE = '55000';
  END IF;
  v_time := clock_timestamp();
  IF EXISTS (
    SELECT 1 FROM public.website_enquiries
    WHERE created_at > v_time - interval '1 hour'
    HAVING count(*) >= 120
      OR count(*) FILTER (WHERE contact_method = p_contact_method AND
        lower(ltrim(contact, '+')) = lower(ltrim(p_contact, '+'))) >= 3
      OR bool_or(created_at > v_time - interval '10 minutes' AND
        contact_method = p_contact_method AND lower(contact) = lower(p_contact)
        AND category = p_category AND message = p_message
        AND salon_name IS NOT DISTINCT FROM p_salon_name)
  ) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.website_enquiries
    (category, name, contact_method, contact, message, salon_name, consent_to_contact, challenge_hash)
  VALUES (p_category, p_name, p_contact_method, p_contact, p_message,
    p_salon_name, p_consent, p_challenge_hash)
  ON CONFLICT (challenge_hash) DO NOTHING
  RETURNING id INTO v_reference;
  RETURN v_reference;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_website_enquiry(text,text,text,text,text,text,boolean,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_website_enquiry(text,text,text,text,text,text,boolean,text)
  TO service_role;
COMMIT;
