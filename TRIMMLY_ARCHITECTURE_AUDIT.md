# Trimmly architecture audit · Phase 0

**Decision requested** · Approve the [local implementation plan](TRIMMLY_SCALABILITY_PLAN.md) before any engineering changes. Keep live payments, settlements, new paid resources and deployment on hold.

## Scope and confidence

Baseline on feat/quickcut-production-upgrade at 5a6abec, 1,064 tracked files, 77 numbered migrations. Existing untracked .codex-attachments/ and animation-review/ are outside the change set. This repository-wide inventory and targeted source review covers all app workspaces, shared libraries, six Edge handlers, scripts, migration history and tests. It is not a line-by-line certification, a hosted audit or proof of database state. Local history may differ from applied versions. Check exact grants, owners, schemas, Auth quotas, bucket policies, scheduler status and real query plans separately with authorization. No secret values collected for this report.

**Reading the tables** · V = Already implemented and verified within the stated test scope. I = Implemented but requires improvement or runtime confirmation. M = Missing in the reviewed paths. C = Critical issue to resolve or rule out before launch. F = Future improvement contingent on measurement. A source finding indicates potential impact, not an observed incident. Paths are relative to the root. SQL filenames below are in supabase/migrations/. Line references describe this snapshot.

## System boundaries

React Native and Expo clients, the Owner and Admin Vite dashboards and shared packages use Supabase Auth, PostgREST, SQL RPCs and Realtime. PostgreSQL owns the durable operational state. Edge Functions handle provider calls and selected privileged operations. The standalone website renders public pages without a mandatory backend. Preserve existing workspace names, scheme and storage identifiers, business gates and posted records.

| Feature | Class | Evidence and implication |
|---|---|---|
| Environment separation | V | scripts/check-env.mjs and scripts/db-guard.mjs, local checks passed. Linked CLI points to staging xqkpasezsdcjezwojpbc. Protected production wdmnmkhtavqgfgcnxpdd. This checks local configuration only. |
| Configuration drift | I | Production check warns about outdated staging reference metadata. Have the authorized operator reconcile separately. Preserve .env.production. |
| Shared sessions | I | packages/shared/src/supabase/client.ts:110–248 coordinates client lifecycle and web storage. packages/ui/src/utils/supabaseStorage.ts:109–174 includes file-backed text persistence. Confirm actual adapter use and OS backup exclusions. Plan reversible secure storage upgrades without forced account resets. |
| Customer and Staff access | I | apps/customer/src/app/RootNavigator.tsx:169–237 restores session and loads scoped state. apps/staff/src/hooks/useStaffAuthAndShop.ts:102–109 restores staff. Confirm revoked membership, disabled accounts, app resume and account switching against RLS. |
| Owner access parity | C | apps/owner/mobile/src/services/ownerAuthService.ts:84–125 accepts an email substring during restoration and lacks the same explicit role check at password login. apps/owner/mobile/src/hooks/useOwnerApp.ts:112–135 consumes that user. Compare apps/owner/src/services/ownerWebAuthService.ts:13–62. Require active owner identity and shop membership server-side. No cross-shop data disclosure established. |
| Admin identity | C | apps/admin/src/services/adminWebAuthService.ts:40–65,117–155 validates profile and password. apps/admin/src/screens/Auth/AdminAuthForm.tsx:264–281 marks second factor unavailable. No web assurance check demonstrated on restore. apps/admin/mobile/src/services/adminAuthService.ts:18–47 checks profile and is_admin. Confirm approved MFA requirements, hosted enforcement and recovery before public use. |
| RLS and privileged calls | I | 20261214000001_salon_upgrade.sql:373–388 and 20261221000004_staff_geofencing_smart_attendance.sql:221–236 contain access rules. supabase/config.toml:44–60 delegates several routes to handler verification. Test effective grants for anonymous, normal user, different tenant, inactive and restricted admins. UI checks alone cannot establish isolation. |
| Health authorization | C | 20261222000004_internal_system_health_monitoring.sql:400–432,1230–1231 grants authenticated execution while its privileged branch relies on current_user in a SECURITY DEFINER function. That identity changes to the function owner. Verify actual owner and separate scheduler-only execution from permission-checked human entry. supabase/functions/system-health/index.ts:33–49 checks active admin role, not fine-grained scope. [PostgreSQL identity semantics](https://www.postgresql.org/docs/current/functions-info.html). |
| Public site | I | apps/website/src/forms/Enquiry.tsx, supabase/functions/website-enquiry/, 20261229000002_website_enquiries.sql and 20261229000003_website_published_policy.sql. Server intake has independent safeguards. Gmail drafts in disabled mode bypass server intake by design and may put contact details in browser history. Review privacy before launch. Keep legal publication gates. |
| Asset storage | I | supabase/functions/salon-logo/index.ts:8–33,278–338 validates size and ownership for salon logos and covers. Verify mobile upload paths, object policies, stale image cleanup, authorized URLs and lifecycle separately. |

## Hot reads, caching and Realtime

| Feature | Class | Evidence and implication |
|---|---|---|
| Salon discovery and search | I | apps/customer/src/services/shopsService.ts:88–141 batches queue summaries and uses bounds. Name ordering and 250-row cut before distance ranking can lose the nearest salon. Move filtering, stable distance order and pagination ahead of the cap. Check dense and sparse regions. |
| Availability | I | Same service:158–176 parallelizes seven reads. Future appointments can be restricted to the viewer by RLS. Show bounded free/busy counts computed server-side without returning other customers’ rows. Revalidate at reservation time. |
| Catalog and media | I | apps/customer/src/components/map/useMapCatalog.ts:34–76,104–109 caches five areas. Queue refresh can renew catalog freshness without reloading details. Split timestamps. apps/customer/src/components/map/MapPreviews.tsx:493,543 uses FlatList. Measure image decode, memory and frame time on budget hardware. |
| Cache invalidation | M | No common revision contract identified across profile, service category, price, photo, hours, reviews and discovery. Add scoped invalidation and private-state purge tests. Preserve per-screen cache where sufficient. |
| Queue and history | I | apps/customer/src/services/queueService.ts:216–219,700–704 includes a 50-row appointments cap and offset history. apps/customer/src/services/walletService.ts:84–88 pages ledger. apps/customer/src/services/notificationCenterService.ts:13–66 has a cache, ranged reads and separate exact count. Check time plus ID keysets and page stability. |
| Customer live updates | I | apps/customer/src/hooks/useActiveTicket.ts:265–307, useLiveQueue.ts:174–214, useShopsDiscovery.ts:180–191,252 and apps/customer/src/constants/customer.ts:30–31 include reconnect, lifecycle and 30/60-second fallbacks. Trace duplicate refreshes during map, foreground and reconnect. useCustomerNotifications.ts:122 and RootNavigator.tsx:1638 include cleanup. |
| Staff and attendance | I | apps/staff/src/hooks/useStaffQueue.ts:82–175 coalesces queue loads but can also refresh stats. apps/staff/src/services/staffQueueService.ts:294–325 scopes listeners. apps/staff/src/components/CurrentlyServingCard.tsx:59 has a local ticker. 20261221000004_staff_geofencing_smart_attendance.sql:121–162 already indexes attendance. Preserve GPS rules. |
| Owner web and mobile | I | apps/owner/src/hooks/useOwnerWebDashboard.ts:88–153 reloads a bundle on queue events. apps/owner/src/services/ownerWebDataService.ts:77–101 lacks channel status handling. apps/owner/mobile/src/services/ownerDataService.ts:55–80,107–143 debounces multi-read refresh. Patch specific rows and reconcile after gaps. |
| Admin web analytics | I | apps/admin/src/services/adminWebDataService.ts:19–78 loads six broad reads including two capped at 200. Errors can resemble empty data. Global queue, shop and audit events amplify refresh. Use permission-scoped aggregate RPCs and explicit partial failures. |
| Admin mobile map | I | apps/admin/mobile/src/hooks/useAdminAccountMap.ts:104–172 debounces wide refresh. apps/admin/mobile/src/services/adminAccountMapService.ts:3,34,43 reads two 600-row ranges. Check pagination beyond 1,200. |
| Spatial indexing | F | No PostGIS distance query or matching spatial index identified. Compare bounding box plus distance with ST_DWithin and GiST using representative data first. Parallel bundles are fan-out, not proof of N+1. Instrument calls per rendered row. |

## Transactions, abuse prevention and operational readiness

| Feature | Class | Evidence and implication |
|---|---|---|
| Abuse limits | I | 20261220000004_worker_id_search_joining_requests.sql:291–340,822–826 and website enquiry SQL have targeted controls. supabase/functions/website-enquiry/handler.ts:180 returns 429. No shared race-safe limiter across the ten requested operations found. Duplicate protection is separate from request throttling. |
| Auth quotas | I | supabase/config.toml:28–43 defines local Auth settings. .github/workflows/ci.yml temporarily sets sign_in_sign_ups to 500 inside a disposable job. This tells us nothing about deployed values. Review login/signup, verification, OTP resend, reset and custom SMTP limits per project against [Supabase Auth limits](https://supabase.com/docs/guides/auth/rate-limits). |
| Appointments | C | apps/customer/src/services/shopsService.ts:375 calls creation. 20261214000001_salon_upgrade.sql:331–371,730–889 has indexes, explicit-stylist overlap guard, opening/holiday checks. A shared shop lock and count before insert do not serialize daily capacity across different or unassigned stylists. No stable submission key identified on this path. 20261215000001_fix_appointment_checkin_and_lifecycle.sql:690–755 rescheduling needs equivalent horizon and capacity checks. |
| Queue and QR | I | 20261023000001_security_and_invariants_fix.sql:19–25 active uniqueness covers waiting/in_service. 20261223000001_staging_testing_center_and_seed_rpcs.sql:1479–1551 checks additional states and uses an atomic counter and capacity lock with an appointment exception. Clarify called/skipped semantics before schema changes. 20261215000001_fix_appointment_checkin_and_lifecycle.sql:277+,757–837 contains lifecycle and locked QR checks. Exercise repeat scans and transition races. |
| Fee vs full online | C | apps/customer/src/screens/ShopDetail/ShopDetailModal.tsx:199–224 and JoinQueueFooter.tsx:45,76 expose mode selection. supabase/functions/checkout/index.ts:679–729 checks eligibility but omits mode from reserve_checkout. 20261214000002_salon_checkout_and_notifications.sql:114,220,367 and 20261227000001_dual_payments_owner_wallet_route.sql:28 show fee reservation and pay-at-salon default. Full collection cannot be signed off from UI calculations. |
| Owner credit | C | checkout/index.ts:230–248 calls allocation separately without first gating on capture result and attempts to suppress errors. 20261214000002_salon_checkout_and_notifications.sql:379–527 can return refund_pending. 20261227000001_dual_payments_owner_wallet_route.sql:387–457 contains mode-aware allocation and release. No active release caller identified. Confirm SQL transaction, release conditions and recovery for existing pending amounts. |
| Recharge | C | supabase/functions/wallet-topup/index.ts:445–480 reads by request key without binding to payer, amount and environment, then creates gateway order before local insert. Scope and reserve intent first, compare request fingerprint and return minimal fields. :60–68 contains a live-key branch. Source presence does not imply activation. Keep test-only gates. |
| Payment evidence | I | checkout/index.ts:98,228–239,309,339,505–540 covers test gating, amount checks, signature, event claim and bounded reconciliation. wallet-topup/index.ts:131–134,504–526 includes signature checks. 20261223000002_razorpay_webhook_hub_and_reconciliation.sql:186,312,881,993 tracks claims, completion, retry and audit. Verify durable next_retry_at consumption and payment-level replay across distinct event IDs. |
| Wallet and refunds | I | 20261227000003_wallet_booking_payments_and_reservations.sql:322–346 and 20261227000004_wallet_refund_policy_and_rpc.sql:24–191 include expiration and refund policy controls. 20261227000006_fix_wallet_notification_currency_format.sql:80–160 locks and credits with idempotency. Check payment identity on captured replay and late failures after refund against wallet-topup/index.ts:290–301. Preserve history and approved refund options. |
| Push and reminders | I | 20261212000009_notifications.sql:37–46 has SKIP LOCKED claiming, retry window and attempt bounds. supabase/functions/dispatch/index.ts:11–60 handles Expo tickets/receipts. Verify actual schedule, expiry outcomes, fencing and token retirement. |
| General outbox | M | No complete multi-purpose transactional queue, leased consumer, dead-letter triage and safe replay contract identified. Extend existing mechanisms for receipts, reminders, confirmations, rewards, reconciliation, rollups and cleanup. |
| System Health | I | apps/admin/mobile/src/screens/More/SystemHealthScreen.tsx:293–453,807 uses dashboard, webhook overview, manual refresh, alert and settings RPCs. 20261222000004_internal_system_health_monitoring.sql:378–400,438–691,1264 has Realtime, probes, incidents and scheduling. supabase/functions/system-health/index.ts:51–79 probes database and buckets. Counting profiles does not measure Auth latency. A negative-balance check does not reconcile ledgers. Bucket reachability does not measure storage bytes. No equivalent dedicated web panel found. |
| Recovery evidence | M | docs/DATABASE_MIGRATION_GUIDE.md:17, docs/MIGRATION_RECOVERY_REPORT.md:19 and supabase/recovery/ cover migration recovery. No verified full database plus object restore drill, backup age signal or measured recovery objective found. [Database backups exclude Storage objects](https://supabase.com/docs/guides/platform/backups). |
| Regression baseline | V | packages/shared/tests/, apps/website/tests/website.test.ts, apps/dashboard-shared/environment.test.ts and supabase/tests/website_enquiry.test.ts passed locally as below. |
| Concurrency and capacity | I | packages/shared/tests/concurrency.integration.test.ts:35–59,159–406 covers ten-client queue conflicts, repetition, cross-shop exclusion and QR denial. CI runs supabase/tests/finance.sql and disposable integration with zero online fee. packages/shared/tests/dualPayments.test.ts:398 checks function existence. Neither substitutes for actual two-mode settlement and refund concurrency tests. No measured 10/50/100/250-user capacity report found. |

## Local baseline and commands

Run in PowerShell on the installed working tree. The following checks all exited 0. Builds generate local output. No application or migration source was modified.

~~~powershell
Set-Location 'D:\my-first-website\hair cut app'
git branch --show-current
git status --short
npm.cmd run check:development
npm.cmd run check:staging
npm.cmd run check:production
npm.cmd run env:verify-db
npm.cmd run build:shared
npm.cmd run typecheck:all
npm.cmd run build:owner
npm.cmd run build:admin
npm.cmd test
npm.cmd run typecheck:website
npm.cmd run test:website
node_modules/.bin/tsx.cmd --test apps/dashboard-shared/environment.test.ts supabase/tests/website_enquiry.test.ts
~~~

| Check | Phase 0 result |
|---|---|
| Three environment checks and local database guard | Passed with the production metadata warning above |
| Shared build, monorepo typecheck, Owner and Admin builds, website typecheck | Passed. typecheck:all includes UI and four mobile clients |
| Root suite | 427 passed, zero skipped. About 28.75 seconds of test runner time |
| Website suite | 7 passed, zero skipped |
| Additional dashboard and Edge handler tests | 7 passed |
| Total | 441 passing tests. No production or staging writes, no load test, no live provider and no authenticated customer session used |

No disposable PostgreSQL concurrency suite, Docker stack, Edge runtime, phone profiling, real SMTP/OTP delivery, hosted backup checks or restore drill were executed in this phase. No response-time, p95, query-duration or throughput improvement is claimed. Reported timings concern the test process only. Re-run the baseline after each approved change and isolate new tests from provider networks.
