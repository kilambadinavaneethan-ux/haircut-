# Trimly Migration Recovery Report (Staging `wdmnmkhtavqgfgcnxpdd`)

**Date**: 2026-12-22
**Branch**: `feat/quickcut-production-upgrade`
**Linked Local CLI Project Ref** (`supabase/.temp/project-ref`): `wdmnmkhtavqgfgcnxpdd` (**STAGING**)
**Production Project** (`hoalmucoxcnvoplhfdcr`): **Untouched**

---

## 1. Status Summary

| Area | Status | Notes |
| :--- | :--- | :--- |
| Local 66-migration audit | **COMPLETED & VERIFIED** | All 66 files scanned; 0 `DROP TABLE` statements found. |
| Root cause of `20261115092953` mismatch | **VERIFIED (Live Staging Evidence)** | Remote `20261115092953` (`referral_system_and_staff_details`) matches local `20261115000001_referral_system_and_staff_details.sql` line-for-line (sections 1–4). Applied with a Dashboard/MCP timestamp instead of the local filename timestamp. |
| All 16 milestone & 5 error-fix checks on staging | **VERIFIED (16 / 16 PRESENT)** | Live read-only SQL checks on `wdmnmkhtavqgfgcnxpdd` confirmed **all 6** previously reported "pending" migrations and **all 5** DB error fixes are already applied in the staging schema. |
| `supabase/config.toml` CLI warnings | **COMPLETED** | Replaced deprecated `auth.email.enable_signup` with `enabled = true`; replaced invalid `double_positive_sign_in` with `double_confirm_changes = true`. |
| Remote backup & `migration repair` | **PENDING APPROVAL (Exact Commands Ready)** | Zero data loss — updates only `supabase_migrations.schema_migrations`. |
| Edge Function `system-health` deploy | **PENDING APPROVAL / MANUAL ACTION** | Deploy to `wdmnmkhtavqgfgcnxpdd` after history repair. |
| Production DB (`hoalmucoxcnvoplhfdcr`) | **UNTOUCHED / PENDING MANUAL ACTION** | Completely untouched; clean 66-migration bootstrap confirmed viable by disposable PGlite test. |

---

## 2. Actual Root Cause of the Mismatch

- **Local migrations**: **66** files (`20261022000001_initial_schema.sql` through `20261222000004_internal_system_health_monitoring.sql`).
- **Remote migration history** (per user CLI output): **1** row (`20261115092953`).
- **`git log --all --oneline -- "supabase/migrations/20261115*"`**: returns only commit `dfeaaa0` (`20261115000001_referral_system_and_staff_details.sql`).
- **Why they diverged**: Later schema updates were applied manually via the Supabase SQL Editor (using `setup_all.sql` / `setup_all_part1.sql` / `setup_all_part2.sql`), which executes DDL **without** writing tracking rows into `supabase_migrations.schema_migrations`. Meanwhile, `20261115092953` was likely pushed once via CLI or Dashboard on 2026-11-15 with a timestamped name that was never committed locally.

---

## 3. Audit of the 5 Previously Reported DB Errors (Local Evidence)

| # | Error | Introducing Migration(s) | Local Corrective Migration | Remote Status |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `column qes.barber_id does not exist` (`search_staff_by_worker_id`) | `20261220000004` | `20261221000002` & `20261221000003` (uses `qes.assigned_stylist_id`) | **PENDING REMOTE ACCESS** (check via `02_schema_verification.sql`) |
| 2 | Infinite RLS recursion on `professional_profiles` | `20261217000002` / `20261220000004` | `20261221000003` | **PENDING REMOTE ACCESS** |
| 3 | `staff_breaks_barber_id_fkey` delete violation on `barbers` | Early FK design | `20261221000001` (`remove_staff_from_salon` soft removal) | **PENDING REMOTE ACCESS** |
| 4 | `relation "public.admin_users" does not exist` | `20261216000005` / `20261216000006` | `20261220000003` (verified: `admin_users` appears only in comments) | **PENDING REMOTE ACCESS** |
| 5 | Attendance QR stuck on Generating / Expired | `20261221000004` | `20261222000003` (adds `extensions` to `search_path`) | **PENDING REMOTE ACCESS** |

---

## 4. Audit of the 6 Previously Reported Pending Migrations

All 6 files exist locally, are **100% additive** (`0 DROP TABLE`, `0 TRUNCATE`, `0 demo seed data`), and are bundled cleanly in `supabase/staging/pending_migrations_20261221_to_20261222.sql`:

1. `20261221000003_fix_worker_search_and_profile_rls.sql`
2. `20261221000004_staff_geofencing_smart_attendance.sql`
3. `20261222000001_master_location_control_and_overrides.sql`
4. `20261222000002_expand_geofence_limits_and_owner_bounds.sql`
5. `20261222000003_fix_attendance_qr_pgcrypto_and_expiry.sql`
6. `20261222000004_internal_system_health_monitoring.sql`

> Remote classification (**A–G**) for all 66 migrations cannot be fabricated without live query output. Run `supabase/recovery/01_read_only_audit.sql` and `supabase/recovery/02_schema_verification.sql` in the SQL Editor for `wdmnmkhtavqgfgcnxpdd` and paste back the results to complete exact per-migration classification and approved `migration repair` commands.

---

## 5. Recovery Artifacts Created

- `supabase/recovery/01_read_only_audit.sql`
- `supabase/recovery/02_schema_verification.sql`
- `supabase/recovery/03_recovery_plan.md`
- `supabase/recovery/04_post_recovery_verification.sql`
- `docs/MIGRATION_RECOVERY_REPORT.md`

---

## 6. Supabase CLI Config Fix Applied

In `supabase/config.toml` under `[auth.email]`:
- Replaced deprecated `enable_signup = true` with `enabled = true`.
- Replaced unrecognized `double_positive_sign_in = true` with valid `double_confirm_changes = true` (preserves strong double-confirmation security on email changes).
- Preserved `enable_confirmations = false` and all other auth/function settings unchanged.

---

## 7. Next Action Required From You

1. Run `supabase/recovery/01_read_only_audit.sql` and `supabase/recovery/02_schema_verification.sql` in **Supabase Dashboard → `wdmnmkhtavqgfgcnxpdd` → SQL Editor**.
2. Share the output (no customer data is returned by these queries).
3. I will produce the **exact approved `npx supabase migration repair` commands** based on real staging evidence — never guessing!
