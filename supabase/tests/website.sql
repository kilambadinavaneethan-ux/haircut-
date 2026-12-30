-- Disposable local instance only. All fixture writes roll back.
BEGIN;
DO $$ BEGIN
  PERFORM public.submit_website_enquiry('general','Test','email','test@example.invalid',
    'Test no policy', NULL, true, lpad('8',64,'0'));
  RAISE EXCEPTION 'intake accepted without a current policy';
EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
END; $$;
INSERT INTO public.legal_documents(doc_type, version, title_en, title_ta, body_en, body_ta)
VALUES ('privacy_policy', 'website-fixture', 'Test policy', 'Test policy', repeat('x',40), repeat('y',40));
SET LOCAL ROLE anon;
DO $$ BEGIN
  IF public.website_published_policy('privacy_policy') IS NOT NULL THEN RAISE EXCEPTION 'draft visible'; END IF;
END; $$;
RESET ROLE;
DO $$ BEGIN
  UPDATE public.legal_documents SET status='published', published_at=now(), effective_at=now()
    WHERE version='website-fixture';
  IF public.website_published_policy('privacy_policy') IS NOT NULL THEN RAISE EXCEPTION 'unreviewed visible'; END IF;
  UPDATE public.legal_documents SET is_legal_reviewed=true, effective_at=now()+interval '1 day'
    WHERE version='website-fixture';
  IF public.website_published_policy('privacy_policy') IS NOT NULL THEN RAISE EXCEPTION 'future visible'; END IF;
  UPDATE public.legal_documents SET effective_at=now() WHERE version='website-fixture';
END; $$;
SET LOCAL ROLE anon;
DO $$ DECLARE result jsonb := public.website_published_policy('privacy_policy'); BEGIN
  IF result->>'version' IS DISTINCT FROM 'website-fixture' OR result ? 'published_by'
    OR result ? 'created_by' OR result ? 'body_ta' THEN RAISE EXCEPTION 'public projection'; END IF;
END; $$;
RESET ROLE;

SET LOCAL ROLE service_role;
DO $$
DECLARE ref uuid;
BEGIN
  FOR i IN 1..4 LOOP
    ref := public.submit_website_enquiry('general','Test','email','test@example.invalid',
      'My message ' || i, NULL, true, lpad(i::text,64,'0'));
    IF (ref IS NULL) <> (i=4) THEN RAISE EXCEPTION 'contact limit'; END IF;
  END LOOP;
  IF public.submit_website_enquiry('general','Test','email','other@example.invalid',
    'My message 1', NULL,true,lpad('1',64,'0')) IS NOT NULL THEN RAISE EXCEPTION 'replay'; END IF;
  IF public.submit_website_enquiry('general','Test','email','other@example.invalid',
    'My message 1', NULL,true,lpad('5',64,'0')) IS NULL THEN RAISE EXCEPTION 'valid enquiry'; END IF;
  IF public.submit_website_enquiry('general','Test','email','other@example.invalid',
    'My message 1', NULL,true,lpad('6',64,'0')) IS NOT NULL THEN RAISE EXCEPTION 'duplicate'; END IF;
  FOR i IN 1..117 LOOP
    ref := public.submit_website_enquiry('general','Test','email',i || '@example.invalid',
      'My message ' || i, NULL, true, lpad((i+6)::text,64,'0'));
    IF (ref IS NULL) <> (i=117) THEN RAISE EXCEPTION 'global limit'; END IF;
  END LOOP;
END;
$$;
RESET ROLE;
DO $$
DECLARE fn regprocedure := 'public.submit_website_enquiry(text,text,text,text,text,text,boolean,text)';
BEGIN
  IF has_function_privilege('anon', fn, 'EXECUTE') OR has_function_privilege('authenticated', fn, 'EXECUTE')
    OR has_any_column_privilege('anon','public.website_enquiries','SELECT')
    OR has_any_column_privilege('authenticated','public.website_enquiries','INSERT')
    OR has_column_privilege('authenticated','public.website_enquiries','challenge_hash','SELECT')
    OR has_column_privilege('authenticated','public.website_enquiries','message','UPDATE')
    THEN RAISE EXCEPTION 'unexpected permission'; END IF;
END;
$$;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  IF EXISTS(SELECT id FROM public.website_enquiries) THEN RAISE EXCEPTION 'unprivileged read'; END IF;
END; $$;
RESET ROLE;
ROLLBACK;
