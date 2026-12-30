# Trimmly Rollback & Recovery Guide

## 1. Failed Mobile App Release

1. Halt rollout immediately in Google Play Console.
2. Promote the previous stable version or ship a hotfix with incremented `versionCode`.
3. Never push staging updates to the `production` Expo Updates channel.

## 2. Failed Web Dashboard Release

1. Revert deployment to the previous immutable build.
2. Confirm `VITE_APP_ENV=production` and `VITE_SUPABASE_URL` point to `wdmnmkhtavqgfgcnxpdd`.

## 3. Failed Database Migration

1. **Do NOT run `db reset` on either remote project.**
2. Write a new forward corrective migration (never edit already-applied migrations).
3. Test the fix on staging (`xqkpasezsdcjezwojpbc`) first before applying to production (`wdmnmkhtavqgfgcnxpdd`).

## 4. Incident Response

1. Enable Maintenance Mode in **Trimmly Admin → More → System Health & Diagnostics** if required.
2. Inspect sanitized error logs (zero secrets or PII).
