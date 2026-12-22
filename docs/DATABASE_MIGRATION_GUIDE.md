# Trimly Database Migration Workflow

Never modify previously applied migrations. Every schema change follows this 10-step flow:

1. **Create a new versioned migration** under `supabase/migrations/YYYYMMDDHHMMSS_description.sql`.
2. **Test on a disposable local database** (`npm run db:start` and `npm run test:embedded`).
3. **Verify environment guard** (`npm run env:verify-db`).
4. **Apply to `trimly-staging`**:
   ```powershell
   npx supabase link --project-ref YOUR-STAGING-REF
   npx supabase db push --remote
   ```
5. **Verify existing data compatibility** & run regression tests (`npm test`).
6. **Verify RLS policies & all 6 admin role permissions** (zero recursion, fail-closed access).
7. **Prepare production backup & rollback plan** (take a manual backup/snapshot in Supabase Dashboard).
8. **Require explicit human approval** before touching production.
9. **Apply verified migration to `trimly-production`**:
   ```powershell
   npx supabase link --project-ref YOUR-PRODUCTION-REF
   npx supabase db push --remote
   ```
10. **Run production smoke checks** (auth, salon discovery, queue read, System Health dashboard).

> **NEVER** run `npx supabase db reset` against production.
> **NEVER** copy production customer data, auth users, wallet balances, or payments into staging.
