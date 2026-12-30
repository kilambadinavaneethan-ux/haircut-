# Trimmly Staging Database Bootstrap Guide (`xqkpasezsdcjezwojpbc`)

**Target project**: `xqkpasezsdcjezwojpbc` (`https://xqkpasezsdcjezwojpbc.supabase.co`)

> **Important Safety Rules**
>
> - Do **NOT** copy production customers, owners, staff, salons, reviews, bookings, wallets, phone numbers, images, or passwords from `wdmnmkhtavqgfgcnxpdd`.
> - Do **NOT** run `npx supabase db reset` against either remote Supabase project.
> - Remember: your local CLI is currently linked to **PRODUCTION (`wdmnmkhtavqgfgcnxpdd`)** — explicitly relink to `xqkpasezsdcjezwojpbc` before pushing staging migrations!

## Step 1 — Inspect `xqkpasezsdcjezwojpbc` (Read-Only)

Run [`01_inspect_new_staging.sql`](01_inspect_new_staging.sql) in the SQL Editor for `xqkpasezsdcjezwojpbc` to check whether the database is empty or already contains objects.

## Step 2 — Test Clean Migration Chain Locally First

```powershell
npm run test:embedded
```

## Step 3 — Link & Push Reviewed Migrations to STAGING

```powershell
npx supabase link --project-ref xqkpasezsdcjezwojpbc
Get-Content supabase\.temp\project-ref   # MUST print xqkpasezsdcjezwojpbc!
npx supabase db push --remote --dry-run
# After reviewing the dry-run output:
npx supabase db push --remote
```

## Step 4 — Deploy Edge Functions to STAGING

```powershell
npx supabase functions deploy checkout --project-ref xqkpasezsdcjezwojpbc
npx supabase functions deploy dispatch --project-ref xqkpasezsdcjezwojpbc
npx supabase functions deploy salon-logo --project-ref xqkpasezsdcjezwojpbc
npx supabase functions deploy wallet-topup --project-ref xqkpasezsdcjezwojpbc
npx supabase functions deploy system-health --project-ref xqkpasezsdcjezwojpbc
```

## Step 5 — Configure Staging Anon Key Locally

Paste the real anon/publishable key from **Supabase Dashboard → `xqkpasezsdcjezwojpbc` → Project Settings → API** into `.env.staging` and `.env.development` (and `apps/*/.env`), then verify:

```powershell
npm run check:staging
npm run check:development
```
