# Trimmly Testing Checklist (Staging `xqkpasezsdcjezwojpbc`)

Verify all items on **Trimmly Beta** (`xqkpasezsdcjezwojpbc`) before promoting any update to Production (`wdmnmkhtavqgfgcnxpdd`).

## Customer App

- [ ] Registration, mandatory gender selection, login & logout
- [ ] GPS location detection & settings auto-retry
- [ ] Nearby salons, map view, search, filters & all categories
- [ ] Favourites, salon profile, logo & cover images
- [ ] Queue joining, appointment booking, holiday exclusion & cancellation
- [ ] Wallet balance, test payment simulation & reward credits
- [ ] Reviews & ratings, profile & local photo storage
- [ ] Dynamic loading animations (25 animations) & Trimmly popups

## Owner App

- [ ] Salon registration, multi-salon switching, logo & cover compression
- [ ] Business hours, holiday management & services
- [ ] Worker ID search (`TR-ST-...`), invitations & soft removal
- [ ] Attendance, GPS restrictions, dynamic 60s QR & queue management

## Staff App

- [ ] Permanent Worker ID, profile, performance stats & history
- [ ] GPS verification, QR attendance, check-in/out & breaks
- [ ] Customer assignment, completion & joining another salon

## Admin App (Staging Super Admin)

- [ ] All 6 admin roles & RBAC restrictions
- [ ] Account provisioning, salon approval/suspension & fees
- [ ] Wallet management, maintenance mode, GPS master switch & System Health
- [ ] Testing Center (probes, seed plan, payment simulator, Release Readiness)

## Isolation Checks

- [ ] Production (`wdmnmkhtavqgfgcnxpdd`) cannot be targeted by Dev/Staging scripts
- [ ] Staging (`xqkpasezsdcjezwojpbc`) cannot use `rzp_live_*` keys
- [ ] Production excludes `TestingCenter`, `DEV`/`BETA` badges & launcher controls
