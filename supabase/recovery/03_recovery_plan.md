# Trimly Production Database Migration Recovery Plan (`wdmnmkhtavqgfgcnxpdd`)

> **Scope**: PROTECTED PRODUCTION (`wdmnmkhtavqgfgcnxpdd`) — **READ-ONLY / APPROVAL REQUIRED**.
> **STAGING (`xqkpasezsdcjezwojpbc`)**: Use `supabase/staging/README.md` instead.
> **Production (`xqkpasezsdcjezwojpbc`)**: Completely untouched.
> **Rule**: Never run `db reset` on either remote project. Never blindly mark all 66 migrations as applied before verifying the audit output.

---

## Step 1 — Take a Real Backup First (Outside Git)

From Windows PowerShell (in `D:\my-first-website\hair cut app`):

```powershell
# Confirm you are linked to PRODUCTION (must print wdmnmkhtavqgfgcnxpdd)
Get-Content supabase\.temp\project-ref

# Create backup folder outside repo
New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\trimly-backups" | Out-Null
$ts = Get-Date -Format "yyyyMMdd_HHmmss"

# Export schema + migration history + data (requires DB password prompt or Dashboard backup)
npx supabase db dump --remote -f "$env:USERPROFILE\trimly-backups\prod_schema_$ts.sql"
npx supabase db dump --remote --data-only -f "$env:USERPROFILE\trimly-backups\prod_data_$ts.sql"
```

_(Never save database dumps inside the Git repository.)_

---

## Step 2 — Run the Read-Only Remote Audit

Open **Supabase Dashboard → `wdmnmkhtavqgfgcnxpdd` → SQL Editor** and run:

1. [`01_read_only_audit.sql`](01_read_only_audit.sql) — inspect what `20261115092953` actually contains and check all functions/policies/FKs.
2. [`02_schema_verification.sql`](02_schema_verification.sql) — prints `PRESENT` vs `MISSING_OR_PARTIAL` for every milestone including all 6 pending migrations and all 5 DB error signatures.

---

## Step 3 — Handle Remote-Only Migration `20261115092953`

Based on Step 2 output:

- **Case A** — If `20261115092953` matches `20261115000001_referral_system_and_staff_details.sql` (or an older SQL Editor snapshot whose objects are already superseded locally):
  - **WAIT FOR EXPLICIT APPROVAL** before running:
    ```powershell
    npx supabase migration repair --status reverted 20261115092953
    ```
  - This modifies **only** the tracking row in `supabase_migrations.schema_migrations` — it deletes **zero** tables or data!
- **Case B** — If `20261115092953` contains unique custom SQL not in local `supabase/migrations/`:
  - Export its exact statements from Step 2 and restore it as a real local migration file before proceeding.

---

## Step 4 — Align Verified History Rows (Only After Reviewing Step 2!)

For every migration verified as **`PRESENT`** (fully applied manually via SQL Editor / `setup_all.sql` earlier), mark **only those verified versions** as applied in `supabase_migrations.schema_migrations`:

```powershell
# Example syntax — DO NOT RUN BLINDLY until 02_schema_verification.sql confirms each version!
# npx supabase migration repair --status applied <verified_version_1> <verified_version_2> ...
```

Leave genuinely **`MISSING_OR_PARTIAL`** migrations (expected: `20261221000003` through `20261222000004` if not yet applied) **unmarked** so `db push` applies only those cleanly!

---

## Step 5 — Dry-Run & Verify Before Applying

```powershell
npx supabase migration list --remote
npx supabase db push --remote --dry-run
```

Confirm:

- Zero unexplained remote-only versions.
- Zero unexpected historical migrations trying to re-run.
- Only genuinely missing reviewed migrations appear pending.

---

## Step 6 — Apply Verified Pending Migrations & Deploy `system-health`

After explicit approval:

```powershell
npx supabase db push --remote
npx supabase functions deploy system-health --project-ref wdmnmkhtavqgfgcnxpdd
```

Then run [`04_post_recovery_verification.sql`](04_post_recovery_verification.sql) to confirm all 5 DB errors are gone and all existing data counts match your Step 1 baseline!
