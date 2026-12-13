# QuickCut Development Plan

Baseline: `e73c025` -> `e1ce551` on `feat/quickcut-production-upgrade`.
Target: Complete production-ready upgrade across all 20 phases while preserving working functionality, Expo SDK 58 / React Native 0.88 / React 19.3 compatibility, and sequential execution on 8 GB RAM Windows hardware.

## Execution Order

1. **Database & Backend Edge Functions (`supabase/migrations`, `supabase/functions`):**
   - Add forward migration `20261213000001_complete_platform_upgrade.sql` covering `customer_favourites`, `shop_holidays`, `staff_salary_records`, extended `shop_expenses`, review editing/reporting/moderation, `payment_webhook_events`, `called`/`skipped` queue states + chair reassignment RPC, `account_policy` update RPC, `platform_settings` operational fields & `feature_flags`, granular `admin_role`, multi-role queue/settlement notifications (`3/2/1 ahead`, `called`, `shop paused/closed`), and platform-wide `admin_settlement_overview()` RPC.
   - Upgrade `checkout` (webhook event logging, explicit cancellation action, `payment_link.cancelled`/`expired` handling, safe structured error responses) and `dispatch` (deep-link screen routing & category-aware messages).
   - Sync `scripts/check-database.mjs` and regenerate `packages/shared/src/types/upgrade.ts`.

2. **Shared Packages (`packages/shared`, `packages/ui`):**
   - Move/share reporting & revenue/wait-time calculations (`calculateReport`, `netServicePaise`, `queuePrice`), convenience fee & settlement status helpers, and formatting utilities in `@quickcut/shared`.
   - Clean up legacy commission/billable exports and remove unused legacy fee components.
   - Expand `packages/shared/src/utils/language.ts` with complete English & Tamil dictionaries (~150+ keys) + INR/date formatting helpers, and expose `useTranslation()` via `@quickcut/ui`.
   - Add reusable UI primitives (`Skeleton`, `StatsCard`, `SettlementCard`, `RevenueCard`) in `@quickcut/ui`.

3. **Customer & Staff Mobile Apps (`apps/customer`, `apps/staff`):**
   - Upgrade Customer bottom navigation to 5 tabs (`Home`, `Search`, `My Queue`, `History`, `Profile`), add dedicated Home dashboard, manual location picker, service/rating/barber search filters, smart Travel+Wait recommendations, review edit/report, refund/payment details in Live Queue & History, and Tamil translations.
   - Upgrade Staff 2-tab (`Home`, `Profile`) workflow with `Called`/`Skipped` actions, Next Customer card, convenience fee & total payable breakdown, digital walk-in receipt sharing, break/attendance history, 15s fallback copy fix, and Tamil translations.

4. **Owner & Admin Web/Mobile (`apps/owner`, `apps/admin`):**
   - Upgrade Owner Web & Mobile with full 10-section workflows (Dashboard, Queue, Staff + Salaries/Attendance, Services + Discounts/Categories, Revenue, Expenses, Settlements + Status/Pay Full/Receipts, Reports + Annual/P&L/Excel-BOM CSV/PDF, Shop Settings + Holidays/Capacity, Profile + Tamil/Theme).
   - Upgrade Admin Web & Mobile with full KPIs, District/City analytics, DB-backed Platform Settings & Feature Flags, Account Recovery days configuration, Granular Admin Roles, All-Shop Settlement Overview + Filters + CSV Export, and Admin Shops Map.
   - Add Vite `manualChunks` code-splitting for Owner Web & Admin Web to eliminate >500 kB chunk warnings.

5. **Testing, CI & Documentation:**
   - Implement all 16 mandatory financial tests in `packages/shared/tests/` & `supabase/tests/finance.sql`, update legacy zero-fee tests while preserving zero-commission invariant tests, and add `test:embedded` to `.github/workflows/ci.yml`.
   - Run full sequential verification (`validate:all`, `format:check`, `test:embedded`, 4 sequential Expo Android exports) and update all `docs/*.md` + final 26-part report.
