# Trimly Database Migration Workflow

Never modify previously applied migrations. Every schema change follows this safe flow:

1. Create a new versioned migration under `supabase/migrations/YYYYMMDDHHMMSS_description.sql`.
2. Test against a disposable local database (`npm run db:start` / `npm run test:embedded`).
3. Verify environment guard (`npm run env:verify-db`).
4. Apply and verify on your development project (`wdmnmkhtavqgfgcnxpdd`).
5. Confirm RLS policies, all 6 admin roles, and existing data compatibility.
6. Take a backup snapshot of production (`hoalmucoxcnvoplhfdcr`) before deploying.
7. Apply verified migrations to `hoalmucoxcnvoplhfdcr` after explicit approval.
8. Run smoke checks and verify System Health monitoring.

> Never run `npx supabase db reset` against either remote Supabase project.
