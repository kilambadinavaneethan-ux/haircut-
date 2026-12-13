# QuickCut Baseline Report

Recorded on: 2026-12-13 (local inspection on branch `feat/quickcut-production-upgrade` at commit `e1ce551`, following prior reference `e73c025`).

## 1. Environment & Toolchain

- **OS:** Windows (Intel Core i3-1005G1, 8 GB RAM)
- **Node.js / npm:** `v24.22.3` / `12.2.3`
- **Java / Android:** `jdk-17.0.19.10-hotspot` (`java.exe`) and Android SDK `platform-tools` (`adb.exe`) detected on PATH.
- **Docker / Supabase CLI / Deno:** Not installed on PATH (`docker`, `supabase`, `deno` absent).
- **Embedded Postgres:** `@electric-sql/pglite@0.3.14` installed in `.system_generated`.

## 2. Baseline Verification Results

| Check                              | Command                      | Result              | Notes                                                                                                                                                                                                                                                                           |
| ---------------------------------- | ---------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build, Typecheck, Lint, Unit Tests | `npm run validate:all`       | **PASSED** (exit 0) | Built `@quickcut/shared`, `@quickcut/admin` (603.04 kB JS), `@quickcut/owner` (591.07 kB JS); typechecked UI, customer, staff, admin, owner; ESLint 0 errors (16 warnings); 109 unit tests passed (`quickcut.test.ts`, `owner.test.ts`, `customer.test.ts`, `payment.test.ts`). |
| Formatting                         | `npm run format:check`       | **PASSED**          | All matched files pass Prettier.                                                                                                                                                                                                                                                |
| Embedded Migrations & SQL Fixture  | `npm run test:embedded`      | **PASSED**          | Applied 29 migrations (`20261022000001` through `20261212000009`) + `supabase/tests/finance.sql` in PGlite.                                                                                                                                                                     |
| Vite Chunk Advisory                | `build:admin`, `build:owner` | **WARNING**         | Both web bundles > 500 kB (no code-splitting configured).                                                                                                                                                                                                                       |

## 3. Baseline Condition & Confirmed Gaps

An earlier pass on `feat/quickcut-production-upgrade` implemented foundational database lifecycle/ledger/checkout tables, edge functions (`checkout`, `dispatch`), and initial UI hooks. The following gaps were confirmed at baseline:

1. **Legacy Commission Code & Tests:** `packages/shared/src/utils/commission.ts`, `billable.ts`, unused `apps/admin/mobile/src/screens/Fees/CommissionSettingsCard.tsx` / `adminFeesService.ts`, and `packages/shared/tests/quickcut.test.ts` still retain legacy commission logic and tests asserting ₹0 platform fees.
2. **Account Lifecycle:** `account_policy.recovery_days` defaults to 30 days in DB, with no admin UI/RPC to configure recovery days.
3. **Shared Analytics:** `apps/owner/src/utils/report.ts` lives inside the web app and is imported via relative path by Owner Mobile instead of living in `@quickcut/shared`.
4. **Payment Gateway & Reconciliation:** No `payment_webhook_events` deduplication table, no explicit order/payment-link cancellation RPC/endpoint, and `checkout/index.ts` masks actionable errors under generic 503.
5. **Settlements (Owner & Admin):** Owner has basic settlement card/panel without full status badges (`Open`, `Pending`, `Partially Paid`, `Paid`, `Overdue`, `Disputed`, `Adjusted`, `Reversed`), Pay Full shortcut, or printable receipts. Admin settlement screen only inspects one shop at a time without platform-wide totals, district/city/status filters, or multi-shop export.
6. **Database Schema Gaps:** Missing tables/columns for `customer_favourites`, `shop_holidays`, `staff_salary_records`, extended `shop_expenses` (`expense_date`, `description`, `receipt_url`), `shop_reviews` edit/report/moderation, `platform_settings` (`maintenance_mode`, `min_app_version`, `feature_flags`, `fee_effective_at`), granular `admin_role`, and `called`/`skipped` queue states.
7. **Customer App:** Uses 4 tabs (`Explore`, `Live Queue`, `Profile`, `History`) instead of the required 5 (`Home`, `Search`, `My Queue`, `History`, `Profile`); lacks a dedicated Home dashboard (greeting, manual location, nearby/favourites/recently visited/recommended/offers), service-name/rating/barber search filters, review editing/reporting, and full Tamil localization.
8. **Staff App:** Lacks `Called` / `Skipped` actions, dedicated Next Customer highlight, service amount + convenience fee breakdown per card, digital walk-in receipt preview/share, break/attendance history view, and Tamil localization (Profile copy still mentions "every 5s").
9. **Owner Web & Mobile:** Missing dedicated Expenses/Revenue/Reports/Settlements/Settings navigation sections on mobile and web, salary records, holiday management, annual/P&L reports, and Excel-compatible CSV export.
10. **Admin Web & Mobile:** Platform Settings web screen writes only to browser `localStorage` rather than database `platform_settings`/`feature_flags`; lacks district/city analytics, all-shop map, configurable recovery period, and granular admin role assignment.
11. **Internationalization & UI:** `packages/shared/src/utils/language.ts` covers only ~38 keys and is not wired into screens via context/hook.
12. **Mandatory Financial Tests:** Not all 16 mandatory financial test scenarios are explicitly covered in the automated unit/SQL suites.
