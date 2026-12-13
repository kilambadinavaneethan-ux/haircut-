# Testing Guide

## Local Validation Commands

Run from `D:\my-first-website\hair cut app`:

- **Full offline workspace validation**: `npm run validate:all`
  - Builds `@quickcut/shared` (`npm run build:shared`)
  - Builds Owner Web (`npm run build:owner`) and Admin Web (`npm run build:admin`)
  - Typechecks UI, Customer, Staff, Admin Web+Mobile, and Owner Web+Mobile (`npm run typecheck:all`)
  - Lints all workspaces (`npm run lint`)
  - Runs unit tests (`npm run test`): **128 tests** across `packages/shared/tests/` (including all 16 mandatory financial scenarios, zero owner commission proofs, `Annual` 12-month report buckets, `called` wait simulation, IST local dates, P&L calculations, and English/INR formatting helpers).
- **Formatting verification**: `npm run format:check`
- **Embedded Postgres database + financial invariant suite**:
  - Uses `@electric-sql/pglite@0.3.14` (installed outside the repo lockfile on demand or via CI).
  - Run `npm run test:embedded` to execute all **33** SQL migrations plus `supabase/tests/finance.sql` in an isolated in-memory Postgres instance.
- **Sequential Expo Android bundle exports**:
  - `npx expo export --platform android --max-workers 1` inside each mobile workspace (`apps/customer`, `apps/staff`, `apps/owner/mobile`, `apps/admin/mobile`).

## Suites Requiring External Services

- `npm run test:integration` (`packages/shared/tests/concurrency.integration.test.ts`) requires an isolated local Supabase instance (`docker` + `supabase start` + `RUN_DB_INTEGRATION=1`). Neither Docker nor Supabase CLI is installed on this workstation, so live Edge Function / concurrency integration runs remain **NOT VERIFIED** locally (handled via CI `database` job).
- Razorpay test-mode checkout links, live webhooks, and physical-device FCM/APNs push notifications require test credentials and physical Android/iOS hardware.
