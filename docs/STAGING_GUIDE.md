# Trimly Staging (Beta) Guide

## 1. Validate Staging Config

```powershell
npm run check:staging
```

## 2. Start Staging Apps (PowerShell)

```powershell
npm run staging             # Unified launcher in STAGING mode
npm run staging:customer    # Trimly Beta (Customer App)
npm run staging:owner       # Trimly Owner Beta
npm run staging:staff       # Trimly Staff Beta
npm run staging:admin       # Trimly Admin Beta (includes Testing Center)
```

## 3. Generate Synthetic Dummy Data & Local Test Accounts

Dry-run (safe default — prints counts and creates gitignored `staging-test-credentials.local.json`):

```powershell
npm run seed:staging
```

Never commit `staging-test-credentials.local.json` and never send real emails/SMS/push notifications during seeding.

## 4. Safely Reset Tagged Synthetic Data

```powershell
$env:ALLOW_STAGING_SEED = "yes"
npm run seed:staging:reset
```

The reset targets **only** records tagged `[TRIMLY-TEST]` or `@staging.trimly.test` (`supabase/staging/synthetic_reset.sql`). It is hard-blocked on production.

## 5. Build Trimly Beta APK (Side-by-Side with Production)

```powershell
npm run build:customer:staging
```

Because `apps/customer/app.config.js` appends `.staging` to `com.quickcut.customer`, **Trimly Beta** installs alongside production **Trimly** on the same Android phone.

## 6. Payment Testing in Staging

- Always keep `EXPO_PUBLIC_PAYMENT_MODE=simulator` or `test` (`rzp_test_*`).
- Every simulated checkout displays: **"TEST PAYMENT — No real money will be charged."**
- Live Razorpay keys (`rzp_live_*`) are automatically blocked in Staging.

## 7. Admin Testing Center

Open **Trimly Admin Beta → More → Testing Center (Staging Only)** (visible only to `super_admin` in Development/Staging) to inspect connected project ref, seed targets, payment simulator scenarios, System Health, and Release Readiness.
