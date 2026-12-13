# Implementation Status (2026-12-13)

Branch: `feat/quickcut-production-upgrade` (commit `e1ce551` + local Dec 13 workspace changes).

## COMPLETED AND VERIFIED

- **Critical Bug Fixes (Phase 1)**: Recoverable account deletion + `account_deletion_requests` + configurable recovery days + last-admin guard; zero-fallback immutable transaction revenue snapshots; `Asia/Kolkata` shop-local wait/duration metrics; resilient queue discovery with `unknown` status, retry backoff, and sync timestamp.
- **QuickCut Convenience Fee Business Model (Phase 2)**: ₹0 owner/staff commission & subscription; default ₹5 (`500` paise) customer convenience fee; online direct Razorpay collection vs walk-in cash/UPI collection + weekly owner settlement; excluded cancelled/no-show/uncollected entries.
- **Shared Packages & UI System (Phase 13)**: Shared `convenienceFee.ts`, `reports.ts`, English formatting/INR/IST date helpers (`language.ts`), `LoadingSkeleton`, `RevenueCard`, `SettlementCard` (wired into Owner Mobile `FinanceCard`), `@media print` receipt stylesheet on Owner Web, Vite vendor chunk splitting, light/dark `automatic` styling in mobile `app.json` files (English-only UI with Tamil support removed per product request), Owner Web/Mobile parity (`weekly_holidays`, `city`, `district`, `queue_capacity`, `emergency_closed`, `offer_label`, P&L, staff salary creation/mark-paid, discrete queue monitor waits), and District/City shop filtering across Admin Web and Admin Mobile.
- **Documentation Suite (Phase 19)**: Complete docs including `NOTIFICATION_SETUP.md` and `MAP_SETUP.md` alongside architecture, migrations, payment, settlement, testing, local Android build, deployment, rollback, business rules, and changelog.
- **Database Schema & PGlite Financial Invariants (Phase 5)**: All 33 forward migrations (including `20261213000001` through `20261213000004`) plus `supabase/tests/finance.sql` verified in isolated PGlite Postgres; `packages/shared/src/types/upgrade.ts` regenerated.
- **Automated Unit & Financial Suite (Phase 17)**: `npm run test` passed across `quickcut.test.ts`, `owner.test.ts`, `customer.test.ts`, `payment.test.ts`, and `financial.test.ts`, proving all 16 mandatory financial tests, zero owner commission, Annual 12-month charts, `called` queue wait calculations, P&L calculations, and English formatting helpers.
- **Workspace Builds, Typecheck, Lint, Format & Expo Exports (Phase 18)**: `npm run validate:all` and `npm run format:check` exit 0; sequential `npx expo export --platform android --max-workers 1` exited 0 for Customer, Staff, Owner Mobile, and Admin Mobile.

## IMPLEMENTED BUT NOT VERIFIED

- **Razorpay Hosted Checkout, Webhooks & Refunds (Phase 3)**: Edge Function (`supabase/functions/checkout/index.ts`), `payment_webhook_events` deduplication, HMAC signature verification, order cancellation, and client retry/cancel UI implemented, but live Razorpay test-mode payment links and webhook delivery cannot run without `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`.
- **Supabase Push Dispatch (Phase 11)**: Multi-role `notify_transaction()` triggers, `dispatch` Edge Function, `POST_NOTIFICATIONS` permissions, and 3/2/1-ahead + called proximity alerts implemented; physical Android/iOS foreground/background/killed push delivery requires FCM/APNs credentials and physical devices.
- **Owner & Admin Settlement Workflows (Phase 4)**: Complete settlement ledger, disputes, adjustments, Excel-BOM CSV statements, receipts, and platform-wide `admin_settlement_overview()` implemented and DB-tested in PGlite; end-to-end UI payment verification pending live Supabase/Razorpay test environment.
- **Full-Stack Web & Mobile UI Flows (Phases 6–9, 12, 15–16)**: Code implemented across Customer (5 tabs), Staff (2 tabs), Owner Web & Mobile, Admin Web & Mobile (with sub-role `admin_scope`), free OpenFreeMap discovery/pickers, and selective polling intervals (Customer queue 30s / discovery 60s / Staff 15s / Owner 30s / Admin 60s); interactive browser UI smoke testing against a running Supabase instance was not executed.

## PARTIALLY COMPLETED

- **Docker/Supabase Concurrency Suite (`npm run test:integration`)**: PGlite DB tests cover transactional invariants (`finance.sql`), while Jest/Node live-Supabase HTTP concurrency test (`concurrency.integration.test.ts`) runs only when Docker + Supabase CLI are installed (handled in CI `database` job).
- **Owner & Admin Secondary Gaps (Partial)**: Shop photo/logo file upload UI, dedicated native `.pdf` file export (currently `.csv` + browser `@media print`), and Admin location-based fee override rules remain unbuilt.

## BLOCKED

- **Live Payment Gateway & Webhook E2E Verification**: Blocked by absent live/test Razorpay credentials and webhook tunnel in this offline workspace.
- **Physical Device Push Notification Testing**: Blocked by absent Expo/FCM credentials and physical Android/iOS devices.
- **Live Docker Supabase Local Stack**: Blocked locally because `docker`, `supabase`, and `deno` CLIs are not installed on this machine (covered by GitHub Actions workflows).
- **Headless Browser UI Preview**: Blocked because Google Chrome remote debugging (`DevToolsActivePort`) is not running on the host workstation.

## NOT STARTED

- **Production Deployment & Live Database Push**: Intentionally excluded per project safety rules until manual review and credential setup.
