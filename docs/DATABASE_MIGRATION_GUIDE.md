# Trimmly Database Migration Guide

## Authoritative Project Separation

- **STAGING** (`xqkpasezsdcjezwojpbc`): Test all new migrations here first.
- **PRODUCTION** (`wdmnmkhtavqgfgcnxpdd`): Existing database — **PROTECTED**. Never reset or run unverified SQL.

## Separate Migration Plans

### A. Staging (`xqkpasezsdcjezwojpbc`)

1. Test cleanly locally: `npm run test:embedded`
2. Link explicitly to staging: `npx supabase link --project-ref xqkpasezsdcjezwojpbc`
3. Dry-run: `npx supabase db push --remote --dry-run`
4. Apply after review: `npx supabase db push --remote`
5. Run [`../supabase/staging/01_inspect_new_staging.sql`](../supabase/staging/01_inspect_new_staging.sql) and verify RLS/RPCs.

### B. Production (`wdmnmkhtavqgfgcnxpdd`)

1. Take a verified backup outside Git first.
2. See [`MIGRATION_RECOVERY_REPORT.md`](MIGRATION_RECOVERY_REPORT.md) for the verified `20261115092953` vs `20261115000001` alignment status (all 16/16 milestones & 5 error fixes already confirmed `PRESENT` in live read-only checks).
3. **Require explicit approval** before executing any migration history repair or forward migration on production.
4. Never run `supabase db reset` on either remote project.
