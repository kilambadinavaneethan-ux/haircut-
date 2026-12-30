# Trimmly scalability and reliability plan

**Proposed only.** Phase 0 produced this plan and the [evidence register](TRIMMLY_ARCHITECTURE_AUDIT.md). None of phases 1–11 has been implemented. Approval is requested for local development only. Release decisions, hosted writes, live payments, legal publication, DNS, purchases and pushes remain separate.

## Priorities and sequence

1. **P0 · Establish controls and reproduce critical defects.** Freeze live payment activation. Inventory effective grants and deployed-version assumptions with the operator. Build isolated failing fixtures for authorization, transaction races and money flows before remediation. Begin the measurement and recovery preparation from phases 9–10 here.
2. **P0 · Protect admission and settlement.** Prioritize phases 1, 3 and 6, plus the authorization fixes from phase 8. Block approval of any money path with unreconciled evidence. Preserve the existing fee schedule, queue exceptions, commissions and approval controls.
3. **P1 · Reduce load and ensure delivery.** Measure phase 2 before adding indexes, then tackle 4, 5, 7 and remaining 8. Establish invalidation before increasing cache lifetimes.
4. **P1 · Prove recoverability and capacity.** Complete 9 and 10. Phase 11 is a decision review using measured bottlenecks. No new infrastructure in the initial design.

All SQL changes would use new timestamped migrations in supabase/migrations/. Inventory same-name overloads, indexes, grants, function owners, dependencies and legacy states first. Use additive schema, restrictive privileges and compatible RPC wrappers where old Expo clients remain in service. No historic migration edits, migration history repair, production backfill or remote reset. Use feature flags and retain old readers until verified. Stop on permission drift, new duplicate IDs, unexplained paise differences or blocked existing clients. Disable the affected feature and use a reviewed forward correction. Never undo posted money by deleting records.

## Work packages and acceptance criteria

Paths below extend the exact baseline paths in the audit. Effort is an initial engineering estimate for one experienced developer with access to an isolated test stack, excluding review delays, external approvals and any provider provisioning.

| Phase and priority | Proposed work and affected files | Main risk and release evidence | Effort |
|---|---|---|---|
| Access prerequisites · P0 | apps/owner/mobile/src/services/ownerAuthService.ts, apps/owner/mobile/src/hooks/useOwnerApp.ts, apps/admin/src/services/adminWebAuthService.ts, admin mobile service, system-health handler and SQL grants. Use authoritative active roles and tenant membership. Confirm approved MFA policy and enforce assurance on privileged server operations and session restoration. Isolate scheduler-only privilege from interactive calls. | Prevent lockouts with synthetic role matrix, inactive and revoked memberships, cross-tenant denial, recovery and re-login tests. Verify RLS and RPC grants independently. | 3–5 days |
| 1 · P0 | Add PostgreSQL policy rows and atomic counters by action and authenticated subject, plus shop where appropriate. Apply inside authoritative queue join, booking create/cancel, reviews, referral, QR, search and privileged mutations. Integrate checkout and wallet-topup Edge handlers and client error mapping. Review Auth dashboard quotas separately. | Handle contention and counter rollback. Test exact limit, expiry, concurrent last token, blocked cooldown and shared mobile networks. Check 429 and Retry-After for HTTP. | 4–6 days |
| 2 · P1 | apps/customer/src/services/{shopsService,queueService,walletService,notificationCenterService}.ts, Staff attendance queries, Owner data services and Admin analytics. Add bounded projections, stable cursors, aggregate availability and queue summaries. Rank within radius before LIMIT. | Compare returned IDs and totals under RLS. Record EXPLAIN (ANALYZE, BUFFERS) on isolated synthetic data. Add an index only if it improves plans and write latency remains acceptable. | 4–7 days |
| 3 · P0 | Booking/queue/lifecycle RPCs and customer booking services. Serialize capacity per shop and local date, lock old and new days in fixed order, share holiday, hours and reschedule checks. Bind idempotency to caller, action and immutable payload. Retain approved multi-capacity and appointment exceptions. | Simultaneous same-stylist, different-stylist, unassigned, cancellation, holiday and midnight tests. Exactly permitted capacity, single QR transition and deterministic replay. | 5–8 days |
| 4 · P1 | useMapCatalog.ts, useShopsDiscovery.ts, shared storage and mutation handlers. Separate catalog and queue age, invalidate on revision and owner updates. Bound entries and evict private data on account change. | Price, staff or availability changes cannot survive final server validation. Verify logout while requests are in flight and offline recovery. | 3–5 days |
| 5 · P1 | Extend notification claims, supabase/functions/dispatch/index.ts, existing scheduled SQL and webhook retry state. Add outbox rows, lease fencing, support for retry and admin inspection. | Kill workers before/after acknowledgement, expire leases, replay identical events. Verify no duplicate internal side effects and document ambiguous external outcomes. | 5–8 days |
| 6 · P0 | ShopDetailModal.tsx, JoinQueueFooter.tsx, checkout and wallet-topup Edge handlers, reserve/capture, allocation, wallet and refund SQL. Bind mode to reservation and reconcile payment transitions atomically. | Both fee examples, partial recovery, timeout, duplicate and reordered callbacks, late refunds and ledger balancing must pass in mocked test mode. | 7–12 days |
| 7 · P1 | Customer ticket, queue and discovery hooks, useStaffQueue.ts, Owner and Admin data services. Scope channels by active user/shop, coalesce changes and use one foreground refresh with jittered fallback. | Measure subscriptions and reads per session. Verify disconnect, logout, re-entry, no stale callbacks, no query per countdown tick. | 3–5 days |
| 8 · P0 authorization, P1 metrics | Extend existing SystemHealthScreen.tsx, packages/ui/src/utils/systemHealthClient.ts, health SQL and system-health/index.ts. Reuse RPCs across clients. | Distinguish failed, stale and unknown evidence. Restrict actions and redact all diagnostics. Test alert transitions, repeat acknowledgements and permission denials. | 4–7 days |
| 9 · P1 | Extend docs and supabase/recovery/ with a separate isolated restore procedure for DB, Storage and configuration inventory. | Require verified object checksums and financial reconciliation before readiness. No production restore. | 2–4 days |
| 10 · P1 throughout | Extend packages/shared/tests/concurrency.integration.test.ts, supabase/tests/finance.sql, mobile hook tests, synthetic harness and .github/workflows/ci.yml. Include website and dashboard checks explicitly. | Record reproducible comparisons and full suite output. Reject external endpoints and live keys in the harness. | 5–8 days |
| 11 · F | Publish cost model and trigger review after measurements. | Review three comparable observation windows, staffing cost, rollback and data ownership before adopting a service. | 1–2 days |

Estimated total effort is 46–77 engineering days if work packages are performed sequentially. Re-estimate after reproducing the critical issues.

## Proposed controls

**Admission.** Keep quotas configurable per action, window, cooldown and risk tier. Derive actor from a verified session. Reserve a token by atomic upsert or locked row using database time. Use consistent lock order across subject and tenant buckets. Return a structured denial without rolling back needed counter updates. Handle strict failed-attempt budgets in a separate committed admission step if the business transaction can abort. Prevent direct bypass through alternative RPCs or table grants. Use secondary IP signals sparingly for anonymous abuse. Preserve legitimate idempotent replies and provider callbacks. Avoid charging retries as new bookings. Start in observation mode for tuning. Review [Auth settings](https://supabase.com/docs/guides/auth/rate-limits) with the operator rather than copying CI overrides.

**Financial acceptance examples.** For a synthetic ₹180 service and ₹5 fee, use integer paise and the approved controls below. Values are test inputs, never new fee defaults.

| Mode | Provider capture | Due at salon | Collected service eligible for pending owner allocation | Platform fee before charges |
|---|---:|---:|---:|---:|
| Pay at salon | 500 | 18,000 | 0 | 500 |
| Full online | 18,500 | 0 | 18,000 | 500 |

Read service price, current eligibility and fees on the server. Record the approved quote, currency and mode with the intent. Validate actor, provider order and payment IDs, amount, capture state and verified signature over the required bytes. Isolate webhook event IDs from payment-level uniqueness. Lock the payment, booking and ledger rows in a consistent order. Commit state transition, unique allocation, balanced ledger and outbox together. Never credit a failed or refund-pending capture as successful. Release pending earnings once only under approved completion rules. Account separately for taxes, provider charges, commissions and reversals. Protect wallet recharge keys by payer, environment and immutable amount. Reserve locally before external calls, reconcile uncertain outcomes before retrying and maintain audit trails. Keep live transfers and forced wallet refunds disabled.

**Reads and caching.** Generate dense and sparse regions and skewed tenant volumes. Compare shop status/location, active queue by shop/status/time, shop/day/stylist, customer/date, attendance/user/day, wallet/time and unread/user/time access paths with existing indexes. Verify rows scanned, buffers, sort spill, count accuracy, RLS cost and write overhead. Use stable time/ID cursors. Do not infer query latency from static code. Start with versioned public profiles, service categories, photos, opening hours, reviews, discovery areas and non-sensitive settings. Cache keys include environment, filters, geography, revision and identity when needed. Drop superseded responses. Never use cached money, availability or prices as authority.

**Delivery and monitoring.** Outbox uniqueness uses event kind, entity and business transition version. Persist pending, processing, completed, failed and dead-letter states. Claim bounded batches with SKIP LOCKED. Store attempts, next attempt, lease expiry and a claim token. Fence completion against the token. Retry transient failures with capped exponential backoff and jitter. Verify provider receipts and ambiguous outcomes before replay. Deduplicate notifications at the consumer too. A worker cannot guarantee exactly-once delivery by itself. Keep ledger and booking writes transactional. Jobs may deliver reminders, confirmations, receipts, controlled rewards, refund reconciliation, analytics and eligible cleanup. Audit restricted manual retries against the original key.

Track database availability and timing, API percentiles, handler errors, queue lag, booking conflicts, failed or aging payments, ledger mismatches, job failures, rate-limit counts, bytes used, reconnects and backup evidence. Each sample needs source, period, last successful time, freshness and redaction. Display Healthy, Warning or Critical only when supported. Show Unknown for unavailable backup or provider evidence. Retain manual refresh and historical trends. Use approved thresholds, deduplicated alerts and bounded retention.

## Recovery and measurement gates

Before any hosted change, verify the actual backup plan, retention, last successful snapshot and restore permissions. Maintain a separate encrypted, versioned inventory of Storage objects including salon and user uploads, checksums and bucket policies. Keep Edge source, migration order, dependency locks and configuration names in controlled version control. Keep secrets in a separate approved vault. Agree business recovery point and time objectives with the operator. Supabase [database backups](https://supabase.com/docs/guides/platform/backups) do not restore stored files.

Rehearse only on an isolated local or disposable target using synthetic or approved sanitized data. Disable provider calls, cron delivery and outbound email. Recreate compatible schema, roles and policies, restore database and object snapshots to matched versions, verify checksums, counts, access boundaries, identity links, queued jobs, bookings, owner earnings and ledger totals. Compare test gateway evidence for unmatched events without replaying payouts. Record elapsed time, data gap, sign-off and cleanup. Recovery is unverified until a drill succeeds.

Use real local PostgreSQL for contention tests, with synthetic users and mocked services. Require a disposable allowlist and stop on any nonlocal dependency. Warm up once, then record three equal runs each at 10, 50, 100 and 250 simulated users if resources allow. Use identical hardware, dataset, concurrency mix and build versions before and after. Separate hot-shop contention from distributed discovery and separate expected conflicts and throttles from unexpected errors. Collect mean/p95 wall time, failure percentage, SQL duration, lock waits, queue latency, duplicate IDs and credits, booking conflict outcomes, CPU, memory, connections, rows read and frame times. Stop on invariant failure, unexpected writes, resource exhaustion or growing backlog. Report skipped tiers. No throughput or capacity promise follows from unit tests.

## Illustrative monthly infrastructure budget

USD estimates for one Supabase organization, one continuously running database per listed project, Cloudflare Pages static sites within Free limits, no paid add-ons. Published rounded compute prices assume a full month. Existing subscriptions and actual usage were not inspected. These are alternative budgets, not a proposal to buy infrastructure.

| Scenario | Assumed setup | Estimated monthly platform baseline |
|---|---|---:|
| Development | Local stack or eligible Free project | $0 |
| Private beta | Pro with one Micro | $25 |
| Public launch | Pro with production and staging Micro | $35 |
| Growing regional | Pro with Medium production and Micro staging | $85 |
| Multi-city | Pro with Large production and Micro staging | $135 |

Formula from [Supabase pricing](https://supabase.com/pricing) and [compute billing](https://supabase.com/docs/guides/platform/manage-your-usage/compute) is $25 Pro plus compute less one $10 organization credit. Micro about $10, Medium $60, Large $110. Compare [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/) before increasing build frequency. Excludes taxes, domain renewal, email, SMS, Expo services, independent backups, point-in-time recovery, extra storage and egress, Realtime overages, payment charges and engineering labor. Prices can change. Confirm the actual dashboard before any purchase. No new paid infrastructure required for Phase 0.

## Decision triggers for later review

These are proposed investigation thresholds rather than measured Trimmly limits. Use representative peaks across at least three observation windows. Require a local comparison, cost owner and rollback plan before adopting anything.

| Candidate | Review only when |
|---|---|
| Redis | Repeated safe reads still consume over 30% of DB time after local caches and query tuning, with a measured shared-cache hit opportunity above 80%. |
| Dedicated workers | Oldest ready job repeatedly exceeds its approved delivery deadline or peak drain throughput stays below arrivals for 15 minutes. |
| Read replicas | Sustained primary CPU above 70% is predominantly read-driven and reports can tolerate measured replication lag. Keep money and availability on primary. |
| External search | Tuned, indexed PostgreSQL search exceeds a trial 300 ms p95 at target load or required ranking cannot meet relevance tests. |
| Message broker | Outbox contention exceeds 10% of database time after tuning or several independent consumers cannot meet delivery deadlines. |
| Load balancing | Multiple stateless instances are available and request queues still grow at over 70% application utilization while SQL has headroom. |
| Partitioning | Retention or vacuum misses two maintenance windows and representative plans demonstrate useful partition pruning. |
| Microservices | Two or more independently owned domains repeatedly block one another's releases or resource isolation. Require measured operational advantage over separate modules. |

## Approval boundary

The only Phase 0 deliverables are this plan and TRIMMLY_ARCHITECTURE_AUDIT.md. The detailed performance, payment reliability, disaster recovery, infrastructure costs, staging deployment and launch readiness reports are deferred to their approved phases. No deployment is implied by approval to implement locally. Obtain separate permission for hosted inspection involving private data, any migration application, account or configuration changes, purchases, pushes or releases.
