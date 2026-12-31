-- A privileged operator records explicit owner consent for one English version.
-- Set revoked_at to withdraw that approval. Never mark it as legal review.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TABLE public.website_policy_owner_approvals (
  document_id uuid PRIMARY KEY REFERENCES public.legal_documents(id),
  approved_at timestamptz NOT NULL DEFAULT now(),
  approval_source text NOT NULL CHECK (btrim(approval_source) <> ''),
  approved_content jsonb NOT NULL,
  revoked_at timestamptz
);
ALTER TABLE public.website_policy_owner_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.website_policy_owner_approvals FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.website_published_policy(p_doc_type text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT jsonb_build_object(
    'doc_type', doc_type, 'title_en', title_en, 'summary_en', summary_en,
    'body_en', body_en, 'version', version, 'effective_at', effective_at,
    'published_at', published_at, 'status', status, 'is_legal_reviewed', is_legal_reviewed,
    'is_owner_approved', a.document_id IS NOT NULL
  )
  FROM public.legal_documents d
  LEFT JOIN public.website_policy_owner_approvals a ON a.document_id = d.id
    AND a.revoked_at IS NULL AND a.approved_at <= now()
    AND a.approved_content = jsonb_build_array(d.doc_type,d.version,d.title_en,d.summary_en,d.body_en)
  WHERE doc_type = p_doc_type
    AND doc_type IN ('privacy_policy', 'terms_conditions', 'cookie_policy',
      'cancellation_refund_policy', 'wallet_policy')
    AND status = 'published' AND (is_legal_reviewed IS TRUE OR a.document_id IS NOT NULL)
    AND published_at <= now() AND effective_at <= now();
$$;
REVOKE ALL ON FUNCTION public.website_published_policy(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.website_published_policy(text) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
