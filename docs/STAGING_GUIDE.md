# Trimmly Staging (Beta) Guide (`xqkpasezsdcjezwojpbc`)

## 1. Verify Staging Config

```powershell
npm run check:staging
npm run env:verify-db
```

## 2. Start Staging Applications

```powershell
npm run staging             # Root launcher (STAGING -> xqkpasezsdcjezwojpbc)
npm run staging:customer    # Trimmly Beta (Customer App)
npm run staging:owner       # Trimmly Owner Beta
npm run staging:staff       # Trimmly Staff Beta
npm run staging:admin       # Trimmly Admin Beta (includes Testing Center)
```

## 3. Bootstrap the New Staging Database (`xqkpasezsdcjezwojpbc`)

See [`../supabase/staging/README.md`](../supabase/staging/README.md):

```powershell
npx supabase link --project-ref xqkpasezsdcjezwojpbc
npx supabase db push --remote --dry-run
npx supabase db push --remote
```

## 4. Synthetic Test Data (Dry-Run by Default)

```powershell
npm run seed:staging        # Prints batch-tagged plan + creates gitignored credentials file
```

Targets 8 Tamil Nadu cities (Erode, Kodumudi, Coimbatore, Salem, Tiruppur, Chennai, Madurai, Karur), 20 salons, 50 customers, 20 owners, 60 staff, 6 admin roles. Every record is tagged `[TRIMLY-TEST][BATCH:<id>]`.

Targeted reset (deletes **only** tagged synthetic records; blocked on production):

```powershell
$env:ALLOW_STAGING_SEED = "yes"
npm run seed:staging:reset
```

## 5. Admin Testing Center

Available **only** when `APP_ENV=staging` and role is `super_admin`:
**Trimmly Admin Beta → More → Testing Center**

- Environment Status (live DB, Auth, Storage, Edge Function, Realtime, migration readiness probes)
- Synthetic Test Data targets & safe batch reset guidance
- Payment test scenarios (`TEST PAYMENT — No real money will be charged.`)
- Honest Release Readiness (`GREEN / YELLOW / RED / GREY`)

## 6. Build Trimmly Beta APK

```powershell
npm run build:customer:staging
```

Produces an internal Android APK (`com.quickcut.customer.staging`) that installs alongside production `Trimmly`.
