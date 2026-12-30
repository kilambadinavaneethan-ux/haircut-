# Trimmly website implementation and operations

## Architecture

The public site is a separate npm workspace in apps/website. The existing React 19, Vite 8, TypeScript and npm toolchain builds three independently served websites. No application sign-in is needed to load the public site. Owner and Admin remain separate sites with separate origin storage, role checks and their own environment validation. There is no Admin link on the marketing site.

| Browser path                                                            | Source and behaviour                                                                                                |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| /                                                                       | pages/Home, components/Chrome and Demo. Hash anchors lead to the five steps, demos, customers, salons and FAQ.      |
| /about                                                                  | Mission, vision and reviewed business information when available                                                    |
| /partner                                                                | Owner features, login availability and partnership intake                                                           |
| /contact                                                                | Enquiries by topic and reply preference                                                                             |
| /help                                                                   | Seven expandable answers                                                                                            |
| /delete-account                                                         | Verified request steps through the customer app                                                                     |
| /privacy-policy, /terms, /refund-policy, /wallet-policy, /cookie-policy | Live, read-only English publication projection from the existing legal workflow when configured. No draft fallback. |
| Unknown                                                                 | Dedicated 404.html with a link home                                                                                 |

The original launch kit has one HTML page with embedded images and four hash redirects. The implementation uses its customer journey, salon.webp and simulated ticket 24. No supplied scripts are run at deployment. The current monorepo wordmark and favicon replace the kit's small logo. In-app photos illustrate the customer and stylist sections. The kit labels the hero AI artwork. Confirm provenance and commercial releases, or replace it with cleared photography before production. No depicted person is presented as a verified partner or reviewer.

## Local commands

Use Node 24 and the repository lockfile. From PowerShell in the repository root on an already installed working tree run the following. A fresh checkout first needs npm.cmd ci.

```powershell
Set-Location -LiteralPath 'D:\my-first-website\hair cut app'
npm.cmd run build:shared
npm.cmd run dev:website
```

The development server uses http://127.0.0.1:3004. Run these checks in another tab.

```powershell
npm.cmd run typecheck:website
npm.cmd run test:website
npm.cmd run build:website
npm.cmd run preview:website
```

Preview uses http://127.0.0.1:4174 unless occupied. The build runs TypeScript, compiles browser assets, generates a separate server renderer in the ignored build directory, then renders HTML into dist. Publish only dist. No long-running Node process or browser service key is required. URL paths map to individual HTML files on Pages. Do not add an all-routes SPA rewrite to this project. The dashboards have their own SPA fallbacks.

## Verification

The browser audit uses local Chrome. Install its isolated QA dependencies once if missing. It serves the real built files from memory with the generated CSP and forbids outbound requests. It does not need a running server or customer accounts.

```powershell
npm.cmd install --prefix .system_generated --no-audit --no-fund --ignore-scripts playwright-core@1.56.1 axe-core@4.10.3 @electric-sql/pglite@0.3.14
node apps/website/tests/browser.cjs
node apps/website/tests/intake.mjs
node scripts/check-database.mjs --website
node_modules/.bin/tsx.cmd --test supabase/tests/website_enquiry.test.ts apps/dashboard-shared/environment.test.ts
npm.cmd test
npm.cmd run typecheck:all
npm.cmd run build:owner
npm.cmd run build:admin
npm.cmd run check:development
npm.cmd run check:staging
npm.cmd run check:production
npm.cmd run env:verify-db
```

The audit checks internal paths and anchors, image decoding, page widths and headings in both themes, title/robots presence, navigation, keyboard escape, theme persistence, demo choices and disabled form validation. Axe scans at desktop width in both themes. Browser screenshots go to .system_generated/website. Device, screen-reader, authenticated and external service checks remain distinct.

## Configuration and lifecycle

The default build needs no Supabase credentials. See [example variables](../apps/website/.env.example) and [public configuration](../apps/website/src/settings.ts). For optional local development copy only the website example into an ignored website .env.local. Never copy a root environment file into the public website. Leave all integrations off until separately tested. Browser keys must start with sb_publishable_. Stage and project URL are matched exactly. No real store URL is bundled by default. Confirm the exact app identity and listing before setting a store URL. The owner URL is only enabled for verified production.

Shared brand constants supply the website name, planned destinations and email addresses. The site's public business fields use the existing LegalBusinessDetails type. VITE_BUSINESS_VERIFIED controls whether filled fields are displayed. Keep it false until review. All VITE fields should be treated as public. Never put private information in the build environment.

The existing Super Admin legal editor controls publication. Only reviewed, published, effective versions returned by the website RPC are rendered as text, with version and date. The refund route maps to the existing combined cancellation/refund policy. Drafts stay in the internal review workflow. Legal route shells remain noindex and outside the sitemap until a publication-aware indexing process is approved. A production branch and explicit indexing approval are needed for the other public routes. An empty sitemap and noindex are expected before launch.

With the enquiry endpoint disabled, Submit on /contact opens a Gmail compose window after validation and consent. The recipient is visible publicly. The message and contact details travel in the compose URL and may appear in browser history. Visitors must send the draft themselves. The separate /partner form remains validation-only in this mode.

Enabling the endpoint replaces Gmail with server intake. A missing published privacy policy blocks intake without switching to email. The customer app remains the verified channel for data and deletion requests. Check [backend operations](../supabase/functions/website-enquiry/README.md) before enabling.

## Deployment sequence

1. Check the [security checklist](TRIMMLY_WEBSITE_SECURITY_CHECKLIST.md) and [launch checklist](TRIMMLY_WEBSITE_LAUNCH_CHECKLIST.md).
2. After approval, set up [domain records](TRIMMLY_DOMAIN_SETUP.md), [Pages builds](TRIMMLY_CLOUDFLARE_DEPLOYMENT.md) and [dashboard settings](TRIMMLY_DASHBOARD_DEPLOYMENT.md).
3. Configure [business email](TRIMMLY_BUSINESS_EMAIL_SETUP.md) separately.
4. Validate staging with authorized synthetic accounts before requesting production release. A local build is never an instruction to publish.
