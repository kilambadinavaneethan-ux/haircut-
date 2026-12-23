# Trimly Rollback & Recovery Guide

## 1. Failed Mobile App Release
1. Halt rollout immediately in Google Play Console.
2. Promote the previous stable version or ship a hotfix build with incremented `versionCode`.

## 2. Failed Web Dashboard Release
1. Revert deployment to the previous immutable build.
2. Verify `VITE_APP_ENV=production` and `VITE_SUPABASE_URL` point to `hoalmucoxcnvoplhfdcr`.

## 3. Failed Database Migration
1. **Do NOT run `db reset` on either remote project.**
2. Write a new forward corrective migration (never edit already-applied migrations).
3. Test the fix on development (`wdmnmkhtavqgfgcnxpdd`) first before applying to production.

## 4. Incident Communication
1. Enable Maintenance Mode inside **Trimly Admin → More → System Health & Diagnostics** if needed.
2. Review sanitized error logs without exposing tokens or customer PII.
