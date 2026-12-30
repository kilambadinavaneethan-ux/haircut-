-- Project an explicit English public subset. This reader has no draft mode,
-- even for an administrator. Existing publication and consent workflows stay intact.
BEGIN;
CREATE FUNCTION public.website_published_policy(p_doc_type text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT jsonb_build_object(
    'doc_type', doc_type, 'title_en', title_en, 'summary_en', summary_en,
    'body_en', body_en, 'version', version, 'effective_at', effective_at,
    'published_at', published_at, 'status', status, 'is_legal_reviewed', is_legal_reviewed
  )
  FROM public.legal_documents
  WHERE doc_type = p_doc_type
    AND doc_type IN ('privacy_policy', 'terms_conditions', 'cookie_policy',
      'cancellation_refund_policy', 'wallet_policy')
    AND status = 'published' AND is_legal_reviewed IS TRUE
    AND published_at <= now() AND effective_at <= now();
$$;
REVOKE ALL ON FUNCTION public.website_published_policy(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.website_published_policy(text) TO anon, authenticated;
COMMIT;
