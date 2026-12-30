# Trimly Production Migration Recovery Report (`wdmnmkhtavqgfgcnxpdd`)

**Date**: 2026-12-23
**Branch**: `feat/quickcut-production-upgrade`
**PROTECTED PRODUCTION Project**: `wdmnmkhtavqgfgcnxpdd` (`https://wdmnmkhtavqgfgcnxpdd.supabase.co`)
**Dedicated STAGING Project**: `xqkpasezsdcjezwojpbc` (`https://xqkpasezsdcjezwojpbc.supabase.co`)
**Linked Local CLI Project Ref** (`supabase/.temp/project-ref`): `wdmnmkhtavqgfgcnxpdd` (**PRODUCTION — PROTECTED**)

---

## 1. Verified Status Summary

| Area                                                              | Status                         | Evidence                                                                                                                                                                                                   |
| :---------------------------------------------------------------- | :----------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local 66-migration audit                                          | **VERIFIED**                   | 66 files (`20261022000001` → `20261222000004`); 0 `DROP TABLE` statements.                                                                                                                                 |
| Root cause of `20261115092953` mismatch on `wdmnmkhtavqgfgcnxpdd` | **VERIFIED**                   | Remote `20261115092953` (`referral_system_and_staff_details`) matches local `20261115000001_referral_system_and_staff_details.sql` line-for-line (sections 1–4). Applied once via Dashboard/MCP timestamp. |
| All 16 milestones & 5 DB error fixes on `wdmnmkhtavqgfgcnxpdd`    | **VERIFIED (16 / 16 PRESENT)** | Live read-only SQL checks confirmed all 6 previously reported pending migrations and all 5 DB error fixes are already present in `wdmnmkhtavqgfgcnxpdd`.                                                   |
| `supabase/config.toml` warnings                                   | **COMPLETED**                  | Fixed deprecated `auth.email.enable_signup` → `enabled` and invalid `double_positive_sign_in` → `double_confirm_changes`.                                                                                  |
| Production migration history repair                               | **PENDING APPROVAL**           | Do **NOT** execute automatically; requires backup + explicit approval.                                                                                                                                     |
| Staging DB (`xqkpasezsdcjezwojpbc`) bootstrap                     | **PENDING**                    | Inspect empty state via `supabase/staging/01_inspect_new_staging.sql` before pushing migrations.                                                                                                           |

---

## 2. Safety Reminders

- **`wdmnmkhtavqgfgcnxpdd` is now PRODUCTION** — protect immediately!
- Do **NOT** run `pending_migrations_20261221_to_20261222.sql` blindly against `wdmnmkhtavqgfgcnxpdd`.
- Relink CLI explicitly (`npx supabase link --project-ref xqkpasezsdcjezwojpbc`) before deploying anything to staging.
