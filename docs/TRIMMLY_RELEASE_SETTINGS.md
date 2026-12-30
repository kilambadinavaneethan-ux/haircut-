# Trimmly release settings

**Current target** · Both dashboards stay on staging. The business website is publicly reachable with indexing disabled. These settings are for review. No Cloudflare or Supabase settings were changed.

## Owner and Admin Pages projects

Use separate variables in each project and in each preview environment. Never reuse a key from another project. Obtain a fresh publishable key from the matching Supabase project through approved configuration. Keep it out of this file.

| Variable                      | Current staging and previews             | Future production only                   |
| ----------------------------- | ---------------------------------------- | ---------------------------------------- |
| VITE_APP_ENV                  | staging                                  | production                               |
| VITE_SUPABASE_URL             | https://xqkpasezsdcjezwojpbc.supabase.co | https://wdmnmkhtavqgfgcnxpdd.supabase.co |
| VITE_SUPABASE_PUBLISHABLE_KEY | Matching staging publishable key         | Matching production publishable key      |
| VITE_PAYMENT_MODE             | test                                     | disabled                                 |
| DASHBOARD_PRODUCTION_BRANCH   | Leave unset                              | Exact approved Pages production branch   |

Remove conflicting legacy key overrides from future deployment configuration before release. Preserve existing project references. Verify the project URL and any API base URL agree. Production dashboard builds on Pages now fail if the branch is missing or mismatched. Keep the two dashboard hosts noindex. Restrict hosted staging to authorized testers. No real personal or payment details in staging.

## Business website Pages project

Keep staging previews on VITE_APP_ENV=staging without production credentials. For production use the three steps below, with separate approvals. Directory, build and rollback details are in [Cloudflare deployment](TRIMMLY_CLOUDFLARE_DEPLOYMENT.md).

1. **Prepare public content.** Set VITE_APP_ENV=production and WEBSITE_PRODUCTION_BRANCH to the exact approved branch only in the production environment. Set WEBSITE_ARTWORK_APPROVED=true only after actual rights review. Keep VITE_ENABLE_PUBLIC_INDEXING=false, VITE_ENABLE_ENQUIRIES=false and VITE_OWNER_LOGIN_VERIFIED=false. The disabled intake mode still offers customer-initiated Gmail compose on /contact. Review the recipient and privacy implications. Keep unverified business fields and store links unset.
2. **Verify legal content.** With separate authorization verify that the website_published_policy RPC exists and exposes only reviewed, published and effective English documents. Configure the website project with the matching VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY as a pair. Use the existing Admin legal workflow for professional review and explicit publication. In a fresh browser verify /privacy-policy and /terms show approved body, version and effective date. Verify unavailable, withdrawn, draft and future versions are withheld. Public checks found no configured project origin in the current website bundle. The status of documents inside the database remains unknown.
3. **Enable discovery independently.** After public review set VITE_ENABLE_PUBLIC_INDEXING=true on the production website only and rebuild. Verify no blocking HTTP header, an indexable home meta tag, an allowed robots.txt and a nonempty https://trimmly.in/sitemap.xml. Keep legal shells, error pages and previews excluded. Submit the sitemap via the verified Search Console property. Indexing is not guaranteed. [Google indexing controls](https://developers.google.com/search/docs/crawling-indexing/block-indexing).

Keep VITE_OWNER_LOGIN_VERIFIED=false until the Owner dashboard has an approved production deployment and sign-in, recovery, shop isolation and redirects pass. Only then switch it to true on the production site. While disabled, Owner access points to the existing app and support instructions. Do not link a public visitor to a test account or expose Admin in navigation.

## Admin verification gate

The local Admin web client checks Supabase identity and assurance on login and restore. Verified TOTP accounts must supply a current code unless the session already has aal2. Only unenrolled staging accounts may continue using a password alone. No factor is enrolled by this change. The first verified TOTP factor is used when multiple authenticators exist.

Before promotion, confirm TOTP is enabled and complete supervised enrollment and recovery testing for every administrator. Use an approved enrollment flow before switching to strict production access to avoid lockout. Check valid, expired, wrong and reused codes, sign-out, session revocation, account suspension and access restoration. Review recovery and elevated operations separately. Require aal2 on protected operations through database policies, privileged functions and Edge authorization as appropriate. Check mobile compatibility before applying backend changes. A client check cannot enforce access for other API consumers. See [Supabase TOTP](https://supabase.com/docs/guides/auth/auth-mfa/totp).

## Repeat local checks

```powershell
Set-Location 'D:\my-first-website\hair cut app'
node_modules/.bin/tsx.cmd --test apps/admin/adminVerification.test.ts apps/dashboard-shared/environment.test.ts apps/website/tests/website.test.ts
npm.cmd run build:website
npm.cmd run build:owner
npm.cmd run build:admin
node apps/website/tests/browser.cjs
```

For rollback, restore the previous approved Pages artifact for the affected project, keep staging access restricted, and disable the corresponding public link or indexing switch. Never relax second-factor requirements to recover a locked account. Use the approved recovery process.
