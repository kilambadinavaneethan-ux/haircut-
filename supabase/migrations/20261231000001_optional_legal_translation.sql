-- Keep the existing English requirements and minimum translated lengths.
-- A translation is either complete or absent, including when a draft is edited.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.legal_documents
  ALTER COLUMN title_ta DROP NOT NULL,
  ALTER COLUMN body_ta DROP NOT NULL,
  ADD CONSTRAINT legal_documents_translation_complete CHECK (
    (title_ta IS NULL AND body_ta IS NULL AND btrim(summary_ta) = '')
    OR (title_ta IS NOT NULL AND body_ta IS NOT NULL)
  );
NOTIFY pgrst, 'reload schema';
COMMIT;
