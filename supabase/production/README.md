# Trimly Production Database Bootstrap Guide (`hoalmucoxcnvoplhfdcr`)

**Target project**: `hoalmucoxcnvoplhfdcr` (`https://hoalmucoxcnvoplhfdcr.supabase.co`)

> **Important Safety Rules**
> - Do **NOT** copy development customers, owners, staff, salons, reviews, bookings, wallets, images, or passwords from `wdmnmkhtavqgfgcnxpdd`.
> - Do **NOT** run `npx supabase db reset` against production.
> - Take a manual check before applying migrations.

## Step 1 — Inspect Whether `hoalmucoxcnvoplhfdcr` Is Empty
In Supabase SQL Editor for `hoalmucoxcnvoplhfdcr`, run:
```sql
SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
```

## Step 2 — Apply All 66 Verified Migrations (Dependency Order)
From Windows PowerShell inside the project root:
```powershell
npx supabase link --project-ref hoalmucoxcnvoplhfdcr
npx supabase db push --remote
```
*(Alternatively, run `supabase/setup_all_part1.sql` followed by `supabase/setup_all_part2.sql` if using the SQL Editor — never run `seed.sql` on production!)*

## Step 3 — Lock Down Initial Production Payment Settings
Run [`production_initial_settings.sql`](production_initial_settings.sql) to ensure online fees, walk-in fees, and live payments start **DISABLED**.

## Step 4 — Deploy Edge Functions (Once Reviewed)
```powershell
npx supabase functions deploy checkout --project-ref hoalmucoxcnvoplhfdcr
npx supabase functions deploy dispatch --project-ref hoalmucoxcnvoplhfdcr
npx supabase functions deploy salon-logo --project-ref hoalmucoxcnvoplhfdcr
npx supabase functions deploy wallet-topup --project-ref hoalmucoxcnvoplhfdcr
npx supabase functions deploy system-health --project-ref hoalmucoxcnvoplhfdcr
```

## Step 5 — Create Your First Production Super Admin Securely
1. Open **Authentication → Users → Add User** in `hoalmucoxcnvoplhfdcr`.
2. Create your user with a strong unique password.
3. Run [`create_initial_super_admin.sql`](create_initial_super_admin.sql) with your exact email.

## Step 6 — Paste Production Anon Key Locally
Open `.env.production` (gitignored) and replace `ENTER_PRODUCTION_ANON_KEY_HERE` with the real anon/publishable key from `hoalmucoxcnvoplhfdcr` → **Project Settings → API**. Then verify:
```powershell
npm run check:production
```
