# Trimmly Release Readiness & Promotion Checklist

## Branch Flow

- `feat/quickcut-production-upgrade` → Daily development & staging verification
- `main` → Stable production release only

## Status Definitions

- **GREEN** — All required checks verified (ready for human production review)
- **YELLOW** — Non-critical issues or untested features remain (blocked)
- **RED** — Critical issues, failing tests, or invalid config (blocked)
- **GREY** — Not tested yet (blocked)

## Pre-Release Gates

- [ ] `npm run check:staging` passed (`xqkpasezsdcjezwojpbc`)
- [ ] `npm run check:production` passed (`wdmnmkhtavqgfgcnxpdd`)
- [ ] `npm run typecheck:all` passed
- [ ] `npm test` passed
- [ ] `npm run build:owner && npm run build:admin` passed
- [ ] Staging APK verified on a real Android phone
- [ ] Backup taken on production (`wdmnmkhtavqgfgcnxpdd`)
- [ ] Production AAB built (`npm run build:customer:production`)
- [ ] Manual Play Store upload approved
