# Trimmly website launch checklist

**Public endpoints observed. Production readiness is unverified.** Use the [implementation guide](TRIMMLY_WEBSITE_IMPLEMENTATION_PLAN.md) for local test commands and the [security checklist](TRIMMLY_WEBSITE_SECURITY_CHECKLIST.md) before promotion.

## Public endpoint recheck

Use [Release settings](TRIMMLY_RELEASE_SETTINGS.md) for the current staging decision and the future production gates. The changes below are local until deployed.

- The apex, help, contact, about, partner and delete-account routes returned 200. An unknown path returned 404. The www host redirected with 302 and preserved the tested /help path.
- Both dashboard sign-in screens rendered in Chrome. Both public bundles referenced the staging API origin. Keep test accounts separate from real accounts. Restrict staging access before sharing with customers. No login, registration or recovery flow was submitted.
- The public site still has noindex and disallows crawling. Its Owner Login link resolves to /partner#login. Privacy and terms returned unavailable text in initial HTML. Verify the approved rendered documents and intake before enabling indexing. Leave dashboard indexing disabled.
- Before promoting either dashboard, recheck its build environment, authentication and role isolation. Update packages/shared/src/config/website.ts and its tests in the same release. Stop or retire older staging clients before repointing a shared hostname. Only enable the public Owner Login destination after approving the production dashboard. Keep Admin out of website navigation.

| Status                             | Scope                                                                                                                                   | Release requirement                                                                                                                                                          |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Completed                          | Website, demo, browser routes, metadata, standalone preview, server-side enquiry controls and dashboard build preparation               | Keep local builds reproducible and review the diff before committing.                                                                                                        |
| Partially completed                | Browser accessibility and responsiveness, dashboard authentication and form integration                                                 | Repeat on real phones, with screen readers, hosted headers, approved staging accounts, actual challenge and recovery flows.                                                  |
| Pending configuration              | DNS, certificates, mailboxes, aliases, verified business fields, Owner URL and store listings                                           | Follow the four deployment guides. Leave unverified fields blank, store buttons in Coming Soon and production indexing off.                                                  |
| Requires my approval               | Any GitHub push, Pages connection or deployment, DNS or provider changes, purchases, hosted migrations, Edge deployment and email tests | Obtain explicit authorization for each target and release. No remote work has been performed.                                                                                |
| Requires professional legal review | Policies, data retention, contact consent, grievance process, artwork rights, wallet and refund language                                | Record approvals and effective versions through the existing workflow. Do not enable wallet-only refunds.                                                                    |
| Blocked                            | Public intake, final photography clearance and production Admin assurance                                                               | Enquiries require a current reviewed privacy policy, configured backend and staffed inbox. Clear or replace artwork. Resolve and test the Admin second factor before launch. |

## Original local verification evidence before the public endpoint recheck

- The website build rendered 12 HTML documents including the custom error page. Default indexing is off. Vite preview returned HTTP 200 for home, contact and privacy and 404 for an unknown path.
- Browser checks exercised 12 routes in light and dark at 320, 375, 390, 430, 768, 1024, 1366, 1440 and 1920 CSS pixels. All 216 layout cases passed. The test checked 41 internal destinations, image decoding, menu and download interactions, ticket progression, appointment preview, FAQ, theme persistence and unavailable submissions. Automated axe checks ran at desktop size in both themes. This is not a WCAG certification.
- The separate offline form test exercised a simulated draft, a reviewed publication, a rate-limited submission and a retry with an accepted reference. Five mocked handler tests and seven website tests passed. No email, payment or booking was created.
- Local PGlite applied 77 migrations with simulated Supabase roles and extension support. The website SQL fixture checked the missing-policy block, draft and future publication handling, access restrictions, replay prevention and contact and global limits. Deno, hosted RLS, real Turnstile and live submissions still require staging checks.
- The existing suite passed 427 tests. Shared, Owner and Admin built successfully. Dashboard checks included two new environment tests and offline Chrome at 320, 390, 768 and 1366 pixels. Recovery redirects were intercepted locally. Real sign-in, isolation across tenants and MFA remain unverified.
- Development, staging, production configuration checks and the database guard passed locally. The production checker warned about outdated STAGING_PROJECT_REF metadata. Resolve through authorized configuration management before release. No production file was edited. Vite also warns about its future native config loader. Recheck shared TypeScript imports before upgrading Vite.

## Before accepting public traffic

1. Confirm the Trimmly display name, legal entity, registered address, support mailbox, phone, grievance officer name, email and phone, and applicable GSTIN, CIN or registrations. Check the About and Contact pages with verified inputs. Do not publish placeholders.
2. Confirm rights for the supplied AI hero and all existing image assets or replace them with licensed photos. Keep the artwork gate closed until this review is complete.
3. Verify approved English policy text, dates, contact handling, deletion instructions and support triage. Ensure withdrawal of a policy stops new intake. Test account deletion in the existing app using authorized synthetic data.
4. The hosted Admin form still has no active second factor. The local web client now verifies TOTP and session assurance. Confirm enrollment, recovery, provider enforcement and server-side permissions before granting production access. Warn web users that per-tab session storage can require a fresh sign-in.
5. Validate custom host redirects, reset emails, external links, security headers and crawler exclusions on an approved staging deployment. Check low bandwidth and keyboard navigation, Android Chrome and iOS Safari. Review the rollback plan before enabling public indexing.

## Guides

- [Domain and DNS](TRIMMLY_DOMAIN_SETUP.md)
- [Cloudflare Pages](TRIMMLY_CLOUDFLARE_DEPLOYMENT.md)
- [Owner and Admin](TRIMMLY_DASHBOARD_DEPLOYMENT.md)
- [Business email](TRIMMLY_BUSINESS_EMAIL_SETUP.md)
- [Enquiry operations](../supabase/functions/website-enquiry/README.md)
