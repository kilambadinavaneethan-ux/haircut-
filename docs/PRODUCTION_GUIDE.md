# Trimly Production Guide

## 1. Production Safety Rules
- Dedicated `hoalmucoxcnvoplhfdcr` Supabase project (HTTPS only).
- **Zero** dummy accounts, **zero** test login, **zero** environment badge, **zero** `Back to All Apps` launcher button.
- Payments stay `EXPO_PUBLIC_PAYMENT_MODE=disabled` until live Razorpay keys and webhook secrets are configured and verified server-side.
- Never run `db:reset` against remote development or production projects (blocked by `scripts/db-guard.mjs`).

## 2. Validate & Build Customer App AAB
```powershell
npm run check:production
npm run build:customer:production
```
- Uses `com.quickcut.customer` (unchanged production package ID).
- Outputs `.aab` (Android App Bundle) via `eas.json` `production` profile.
- Uses isolated `production` Expo Updates channel.
- Do not auto-publish — test and upload manually in Google Play Console.
