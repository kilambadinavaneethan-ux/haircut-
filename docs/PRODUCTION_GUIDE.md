# Trimly Production Guide

## 1. Production Safety Rules

- Dedicated `trimly-production` Supabase project (HTTPS only).
- **Zero** dummy accounts, **zero** test login, **zero** environment badge, **zero** `Back to All Apps` launcher button, **zero** Testing Center screen.
- Payments stay `EXPO_PUBLIC_PAYMENT_MODE=disabled` until live Razorpay keys and webhook secrets are configured and verified server-side.
- Never run `db:reset` or `seed:staging` against production (blocked by `scripts/db-guard.mjs`).

## 2. Validate Production Config

```powershell
npm run check:production
```

Confirm zero errors, correct `PRODUCTION_PROJECT_REF`, HTTPS URL, and no `rzp_test_*` keys.

## 3. Build Production Customer App AAB (Google Play Store)

```powershell
npm run build:customer:production
```

- Uses `com.quickcut.customer` (unchanged production package ID).
- Outputs `.aab` (Android App Bundle) via `eas.json` `production` profile.
- Uses isolated `production` Expo Updates channel so staging updates can never reach live users.
- Keep existing production signing credentials untouched.
- Owner, Staff, and Admin apps remain internal distribution.

## 4. Do Not Auto-Publish

Always test the release bundle internally and verify [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) before uploading to Google Play Console manually.
