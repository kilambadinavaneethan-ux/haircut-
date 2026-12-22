# Trimly Rollback & Recovery Guide

## 1. Failed Mobile App Release
1. In Google Play Console, **halt rollout** immediately.
2. Promote the previous stable version or release a hotfix build with incremented `versionCode`.
3. If using Expo Updates on the `production` channel, republish the last known-good commit bundle to the `production` channel only.

## 2. Failed Web Dashboard Release
1. Revert the deployment in your hosting provider to the previous immutable build.
2. Confirm `VITE_APP_ENV=production` and `VITE_SUPABASE_URL` still point to `trimly-production`.

## 3. Failed Database Migration
1. **Do NOT run `db reset` on production.**
2. Write a **new forward corrective migration** (never edit already-applied migrations).
3. Test the rollback/fix on `trimly-staging` first.
4. For severe data corruption, restore the pre-release Supabase backup snapshot to a new project and verify before switching traffic.

## 4. Incident Communication
1. Enable **Maintenance Mode** in **Trimly Admin → More → System Health & Diagnostics** if customer actions are failing.
2. Review sanitized error logs (never expose tokens or customer PII).
3. Record root cause and add a regression test before the next promotion.
