# Trimly Release Readiness & Promotion Checklist

## Git Branch Workflow
- `feat/quickcut-production-upgrade` → Daily feature development
- `main` → Stable production release only

## Pre-Release Gates
- [ ] `npm run check:environment` passed
- [ ] `npm run check:production` passed
- [ ] `npm run typecheck:all` passed
- [ ] `npm test` passed
- [ ] `npm run build:owner && npm run build:admin` passed
- [ ] Migrations verified on development (`wdmnmkhtavqgfgcnxpdd`)
- [ ] Backup taken on production (`hoalmucoxcnvoplhfdcr`)
- [ ] Production AAB built (`npm run build:customer:production`)
- [ ] Manual Play Store upload reviewed
