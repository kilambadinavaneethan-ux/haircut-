# Trimly Release Readiness & Promotion Checklist

## Git Branch Workflow

- `feat/*` / `feat/quickcut-production-upgrade` → Daily feature development
- `staging` → Verified features promoted for Beta QA (create manually when ready)
- `main` → Stable production release only

> Never force push. Never merge unverified changes. Never push to GitHub without explicit review.

## Release Readiness Status Definitions

- **GREEN** — All tests passed, zero critical/high issues, valid env, migrations & payments verified (ready for human review)
- **YELLOW** — Further testing or verification required (promotion blocked)
- **RED** — Critical issue, failed test, or invalid env config (promotion blocked)
- **GREY** — Insufficient test evidence (promotion blocked)

## Pre-Release Gates
- [ ] `npm run check:staging` passed
- [ ] `npm run check:production` passed
- [ ] `npm run typecheck:all` passed
- [ ] `npm test` passed
- [ ] `npm run build:owner && npm run build:admin` passed
- [ ] Database migrations tested on staging
- [ ] Manual backup taken on production Supabase
- [ ] Staging Beta APK smoke-tested on a real Android phone
- [ ] Production AAB built (`npm run build:customer:production`)
- [ ] Release notes prepared for manual Play Store upload
