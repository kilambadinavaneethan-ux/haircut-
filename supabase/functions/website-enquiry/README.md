# Trimmly website enquiries

This is an anonymous contact inbox. It cannot authenticate a visitor, create bookings, initiate refunds, delete accounts or submit formal privacy requests. Verify identity through the existing authenticated app before taking any account action. Treat all incoming fields as untrusted plain text, including when responding to enquiries.

## Before enabling

1. Have the team approve the consent copy, privacy notice, allowed origins, support ownership and retention/deletion process. There is no automatic mail delivery or background data purge. Keep intake off until a support team can monitor it.
2. Review the SQL in `20261229000002_website_enquiries.sql` and the separate read-only website policy RPC in `20261229000003_website_published_policy.sql`. Obtain approval before any remote action. Apply the schema before enabling the handler.
3. Register a Turnstile widget for the exact approved host. The website receives the **site key only**. Use action `website_enquiry` and reset the widget after each attempt. The handler checks the response, expected action and hostname using [Cloudflare Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/).
4. Set the following **server-side** values separately for each deployment. Never use frontend prefixes on these secrets.

| Variable                                | Value                                                                                                                                         |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| APP_ENV                                 | Existing project environment, exactly development, staging or production. Check all other Edge Functions before changing this shared setting. |
| WEBSITE_ALLOWED_ORIGINS                 | Comma-separated exact origins including scheme and port, without trailing slash. No wildcards.                                                |
| WEBSITE_TURNSTILE_SECRET                | Private Turnstile verification key for that widget                                                                                            |
| WEBSITE_RATE_LIMIT_SECRET               | Independent high-entropy random secret of at least 32 characters for challenge fingerprints                                                   |
| WEBSITE_ENQUIRIES_ENABLED               | Defaults off. Only the string `true` enables intake.                                                                                          |
| SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY | Supabase-provided server values. Never expose the service credential to clients or commit it.                                                 |

Development accepts only local HTTP Supabase (loopback or Kong) with loopback browser origins. Staging requires project `xqkpasezsdcjezwojpbc` and an approved HTTPS origin other than the production apex. Production requires `wdmnmkhtavqgfgcnxpdd` and `https://trimmly.in`. Redirect www before serving the form. Do not use a custom API hostname in SUPABASE_URL.

## Operation and checks

The public POST route has JWT verification disabled only for this function in config.toml. It rejects unknown origins, malformed or oversized payloads, honeypots and invalid challenges. Origin validation alone is not authentication. The service-only RPC serializes submissions, accepts three per contact and 120 total in a rolling hour, suppresses exact duplicates for ten minutes and rejects a reused challenge fingerprint. These limits constrain stored enquiries. Review gateway request-volume limits separately before launch. The table retains no raw token or IP.

Use the existing active `support.manage` permission to read only `id, created_at, category, name, contact_method, contact, message, salon_name, consent_to_contact, status` on `public.website_enquiries`. Only status may be edited. Use explicit columns rather than a wildcard. Review this inbox manually until a dedicated support interface is approved. Only HTTP 201 with an accepted UUID confirms insertion. Errors must not imply success. Turn intake off on both website and server if triage or verification fails.

From the repository root run `node_modules/.bin/tsx.cmd --test supabase/tests/website_enquiry.test.ts` for mocked HTTP tests. Run `supabase/tests/website.sql` only on a disposable local PostgreSQL instance after the full migration chain. The suite rolls back its own synthetic fixtures and expects an empty inbox and no published policies. Confirm preflight, challenge reset and successful insertion separately in approved staging before production use.
