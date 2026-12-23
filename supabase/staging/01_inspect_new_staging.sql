-- ============================================================================
-- TRIMLY STAGING (xqkpasezsdcjezwojpbc) — READ-ONLY SCHEMA & EMPTY-DB CHECK
-- Run in Supabase SQL Editor for STAGING (xqkpasezsdcjezwojpbc).
-- Makes ZERO modifications. Confirms whether the project is empty or populated.
-- ============================================================================

SELECT COUNT(*) AS public_table_count
FROM pg_tables
WHERE schemaname = 'public';

SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

SELECT id, name, public, file_size_limit
FROM storage.buckets
ORDER BY name;
