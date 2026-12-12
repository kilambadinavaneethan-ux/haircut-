# Repeatable local checks

Run sequentially from the repository root.

```powershell
npm run validate:all
npm run format:check
npm install --prefix .system_generated --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.3.14
npm run test:embedded
```

The embedded test loads every migration into an empty in-memory PostgreSQL instance, uses synthetic Auth and Storage objects, skips pgcrypto installation and executes supabase/tests/finance.sql in a rolled-back transaction. It temporarily bypasses the profile role trigger solely to bootstrap a synthetic administrator in this disposable transaction. It cannot validate PostgREST, actual GoTrue, Storage, push, real provider calls or concurrent sessions.

For full integration use the separate CI database job on an ephemeral runner. It starts local Supabase with seeds off, runs the finance fixture, sets the online fee to zero for the legacy join concurrency tests, and tears down the instance. The Node integration suite requires QUICKCUT_DISPOSABLE=yes, exactly http://127.0.0.1:54321 and local anonymous and service-role keys. Never supply hosted credentials. Do not point the fixture at a persistent database.

## Manual acceptance

- Register synthetic users. Verify session reload, logout, revoked tokens, last-admin protection, owner transfer, reinstatement, cross-shop denial, masked identity and Storage paths.
- Disable GPS and network. Confirm unknown queue counts, stale times, recovery, map attribution and search. Check each language and theme on a small phone.
- Try parallel joins and chair assignments, duplicate scans, another shop's QR, breaks during service and shift resume. Confirm historical prices survive edits.
- Test paid, abandoned, failed, late, duplicate and app-closed Razorpay test checkouts. Cancel and mark no-show. Confirm a single ticket or refund and match the provider reference.
- Verify separate cash, UPI, unpaid, zero-price and uncollected cases. Reconcile 20 walk-ins, partial and full payments, disputes, credits, expenses and timezone boundaries.
- Test Android foreground, background and terminated notification delivery, offline logout, token removal, silent hours and deep links. Review bundle sizes and profile low-memory behavior before release.
