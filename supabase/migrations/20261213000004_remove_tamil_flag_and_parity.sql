-- Retire Tamil language feature flag (English-only platform configuration).
DELETE FROM public.feature_flags WHERE key = 'tamil_language';

NOTIFY pgrst, 'reload schema';
