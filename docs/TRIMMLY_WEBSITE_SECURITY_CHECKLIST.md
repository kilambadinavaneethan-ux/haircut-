# Website security checklist

## Implemented locally

- [x] No public database login or auth session on the marketing site. Offline demo state is held in React memory. No booking, wallet or checkout APIs are called.
- [x] Stage-specific allowed API origins. Development accepts only the local loopback backend. Staging is xqkpasezsdcjezwojpbc. Protected production is wdmnmkhtavqgfgcnxpdd.
- [x] Public config uses an allowlist. Public policy access accepts a publishable key only. Browser code must never receive privileged Supabase, payment, SMTP or Turnstile secrets.
- [x] Legal RPC projects only approved English fields. Client rechecks the publication type, status, review and dates. Text is rendered without interpreting HTML.
- [x] The public enquiry form requires server confirmation, explicit consent and one preferred reply address. It warns against passwords, codes and payment data. The optional API validates input, origin and Turnstile and enforces persistence limits. No public table read access or unrestricted insert.
- [x] Direct account deletion and authenticated privacy requests remain in the customer app. Refund, wallet and booking logic are not changed.
- [x] The static website build emits CSP, anti-framing, no-sniff, restrictive permissions and referrer headers. Only configure the challenge provider on enabled builds. A separate noindex policy applies to previews. Search exclusion is not access control.
- [x] No third-party fonts or tracking scripts. Browser preference storage is limited to the site theme. Challenge scripts are only needed for active forms.

## Before any remote change

- [ ] Require explicit deployment and migration approval. Compare the remote migration ledger with local history. Do not reset, re-seed, or blindly apply all local migrations.
- [ ] Review the two new migrations in supabase/migrations ending in website_enquiries.sql and website_published_policy.sql. Verify API roles, RLS and privileges on disposable data. Recheck access with anonymous, ordinary customer, restricted admin and authorized support sessions.
- [ ] Review the Edge Function README. Separate Turnstile site and secret keys, stage-specific origins, secret rotation, spam response and retention policy. Do not add wildcard origins. Use provider-side rate limits if abuse occurs.
- [ ] Keep all Pages preview credentials separate from production. Inspect emitted JavaScript, source maps and logs for accidental credentials. Disable public source maps. Protect restricted previews at the edge.
- [ ] Verify exact auth redirect allowlists, including existing native schemes. Test password resets, expired links, revoked access, cross-owner isolation, simultaneous sessions, logout, disabled admins, MFA and privileged account creation.
- [ ] Confirm no URLs log access tokens or enquiry fields. Restrict log access. Assign support intake and incident-response staff. Define documented retention and deletion periods for enquiries before accepting personal data.
- [ ] Verify HTTPS, DNSSEC transition, headers on actual deployed responses, CSP for legitimate Turnstile traffic, browser back/forward navigation and 404 responses. Test the hosting provider’s default subdomain as well as custom domains.
- [ ] Review provider terms, privacy, grievance contacts, policy versions, real store links and permitted photo use. Keep unapproved policies unpublished. No compliance certification is implied.

## Failure response

Disable public submission in the Edge environment first, then disable the website flag and rebuild. Preserve received records under the approved retention process. If credentials are exposed, revoke and rotate them at the provider. Restore a known-good deployment independently for each project. Do not roll back by deleting tables or rewriting consent or payment history.
