# Trimmly Production Guide (`wdmnmkhtavqgfgcnxpdd`)

**PROTECTED PRODUCTION PROJECT**: `wdmnmkhtavqgfgcnxpdd` (`https://wdmnmkhtavqgfgcnxpdd.supabase.co`)

## 1. Strict Production Protections

- **Contains existing Trimmly data** — never reset, never seed, never connect Dev/Staging to it.
- Zero `DEV` / `BETA` badge, zero `Back to All Apps` launcher button, zero `Testing Center`.
- Payments stay **`EXPO_PUBLIC_PAYMENT_MODE=disabled`** until live Razorpay keys & webhook secrets are configured and verified server-side.
- Separate production webhook secrets, Edge Function secrets, and `production` Expo Updates channel.

## 2. Verify Production Config

```powershell
npm run check:production
```

## 3. Build Customer App AAB (Google Play Store)

```powershell
npm run build:customer:production
```

- Uses unchanged production package ID `com.quickcut.customer`.
- Builds an `.aab` (Android App Bundle) via EAS Cloud (`production` profile). For local builds on Windows, run via WSL2 Ubuntu.
- Owner, Staff, and Admin apps remain internal distribution.
- **Do not auto-publish** — verify [`RELEASE_CHECKLIST.md`](RELEASE_CHECKLIST.md) and upload manually to Google Play Console.
