# Owner and Admin dashboard deployment

The existing dashboards are independent React/Vite apps. Keep both separate from the marketing website and each other. Never grant access based on the hostname, navigation visibility or an email address alone. Obtain approval for hosted builds, authentication URL changes and all production activity. No deployment is performed by this guide.

## 1. Projects and builds

Follow the [Cloudflare Pages setup](TRIMMLY_CLOUDFLARE_DEPLOYMENT.md) for both projects. Select the existing repository, leave root directory empty and build at repository root. Never point Pages to the nested mobile folders.

| Project | Custom domain      | Build command                                 | Output            |
| ------- | ------------------ | --------------------------------------------- | ----------------- |
| Owner   | `owner.trimmly.in` | `npm run build:shared && npm run build:owner` | `apps/owner/dist` |
| Admin   | `admin.trimmly.in` | `npm run build:shared && npm run build:admin` | `apps/admin/dist` |

In each dashboard output, verify `index.html`, `_headers` and assets. Do not add a `_redirects` rewrite to `/index.html` (Cloudflare Pages turns it into a 308 redirect to `/`, stripping callback paths) and do not copy the website's top-level `404.html` into either dashboard — without `404.html`, [Pages SPA fallback](https://developers.cloudflare.com/pages/configuration/serving-pages/) automatically serves `index.html` with HTTP 200 while preserving `/reset-password` and `/auth/callback`. Verify the HTML robots directive and [static headers](https://developers.cloudflare.com/pages/configuration/headers/) include noindex. Keep Admin out of public navigation and the sitemap. Enforce real permissions at the server.

## 2. Configure each project separately

Use **Pages → project → Settings → Variables and Secrets**. Repeat independently in Owner and Admin. All `VITE_*` values reach browsers. Use an approved project [publishable key](https://supabase.com/docs/guides/api/api-keys) and retain RLS. Never put service-role, database, SMTP, Turnstile secret or payment credentials into Pages. Never copy a complete .env file.

| Variable                        | Preview                                            | Production                                     |
| ------------------------------- | -------------------------------------------------- | ---------------------------------------------- |
| `VITE_APP_ENV`                  | `staging`                                          | `production`                                   |
| `VITE_SUPABASE_URL`             | `https://xqkpasezsdcjezwojpbc.supabase.co`         | `https://wdmnmkhtavqgfgcnxpdd.supabase.co`     |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | From staging                                       | From protected production, only after approval |
| `VITE_PAYMENT_MODE`             | `disabled` unless conducting approved test-mode QA | `disabled`                                     |
| `VITE_STAGING_PROJECT_REF`      | `xqkpasezsdcjezwojpbc`                             | `xqkpasezsdcjezwojpbc`                         |
| `VITE_PRODUCTION_PROJECT_REF`   | `wdmnmkhtavqgfgcnxpdd`                             | `wdmnmkhtavqgfgcnxpdd`                         |

Leave `VITE_SUPABASE_ANON_KEY` unset when using the publishable key. Old keys can take precedence. Only use `VITE_API_BASE_URL` for a verified, matching API endpoint. Avoid conflicting APP_ENV and EXPO_PUBLIC values. An environment check passing at repository root does not validate a separate Cloudflare project's settings. Confirm the resolved API hostname in the browser before sign-in. Rebuild after any configuration change. Never point previews at production.

## 3. Redirect and recovery configuration

**Operator handoff.** The dashboards use Supabase's implicit token fragment for recovery and confirmation. Keep the URL fragment intact until the client consumes it. Never paste the fragment into a ticket. Existing web users whose earlier session used default local storage may need to sign in again when moving to per-environment, per-tab storage. Do not copy tokens across namespaces. This does not require creating a new user or resetting their password.

In each approved Supabase project, review **Authentication → URL Configuration**. Save the current Site URL and redirect allowlist privately. The Site URL is shared by clients. Preserve verified existing defaults, OAuth callbacks, mobile schemes and deep links. Add only the exact approved HTTPS return URLs. A Supabase Auth return path differs from the callback configured at an external OAuth provider. Follow [Supabase redirect guidance](https://supabase.com/docs/guides/auth/redirect-urls).

| Environment                   | Allowed destination                                                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Production Owner              | `https://owner.trimmly.in/auth/callback` and `https://owner.trimmly.in/reset-password`                                                                       |
| Production Admin              | `https://admin.trimmly.in/auth/callback` and `https://admin.trimmly.in/reset-password`                                                                       |
| Isolated staging preview      | Approved stable HTTPS origin for each dashboard, with each of the same two paths. Do not use a wildcard for all Pages tenants.                               |
| Local testing in staging only | `http://localhost:3001/auth/callback`, `http://localhost:3001/reset-password`, `http://localhost:3002/auth/callback`, `http://localhost:3002/reset-password` |

Use the actual origin and port of each test. Do not send real account recovery links to random preview branches, localhost on production, or the marketing site. Check [password reset requirements](https://supabase.com/docs/guides/auth/passwords) and [mail delivery](TRIMMLY_BUSINESS_EMAIL_SETUP.md). Do not share recovery URLs or capture their token parameters in analytics, screenshots or access logs.

## 4. Local smoke test

Run the following after authorized staging configuration exists. The repository environment wrapper reads the staging environment. Inspect the project reference first. Each browser server runs in a separate shell at repository root. Use a trusted private network and controlled test accounts only.

```powershell
Set-Location -LiteralPath 'D:\my-first-website\hair cut app'
npm.cmd run check:staging
npm.cmd run env:verify-db
npm.cmd run build:shared
node scripts/run-with-env.mjs staging npm run build:owner
node scripts/run-with-env.mjs staging npm run build:admin
```

To exercise the built sites at the local redirect ports, start these in separate terminals with development servers stopped.

```powershell
npm.cmd run preview --workspace=@quickcut/owner -- --host localhost --port 3001 --strictPort
npm.cmd run preview --workspace=@quickcut/admin -- --host localhost --port 3002 --strictPort
```

Local Vite preview does not enforce Cloudflare's edge rules. Verify the final Pages headers and callback rewrites on an authorized protected preview too.

## 5. Release checks

Offline sign-in rendering was checked using local fixtures without a browser process shim. This does not verify an authenticated session or mail delivery. A bare local build can compile without credentials. Cloudflare builds require the environment settings above. To provision an administrator, sign in as a Super Admin and use **Accounts → Provision an administrator**.

- **Unauthenticated.** Each dashboard should load its own sign-in UI on a clean profile without a process shim or missing-URL error. No development autofill in the distribution build. Public Admin sign-in must expose no registration. Owner registration remains available where intended.
- **Owner separation.** With two controlled shops, verify each Owner can access only their own salon, staff, records and settlements. Existing server-side policies must deny unauthorized data. Ensure an owner account cannot enter Admin.
- **Admin permissions.** Verify authorized and restricted roles against existing scope rules. Only permitted operators should see provisioning. Authorizer validation, blocked accounts, session timeout, audit records and RLS remain required. Do not disable protections to make a test pass.
- **Sessions.** Sign in to both origins in the same browser with distinct test accounts. Check refresh, second-tab access and sign-out isolation. Retain per-app storage namespaces and tab-specific keys. Never introduce a shared parent-domain bearer cookie.
- **Recovery.** Use controlled inboxes to test Owner verification and both reset flows. Confirm the email returns to the requesting origin, valid recovery opens the password form, expired or reused links cannot update credentials and refresh does not leak a token. A plain visit to a reset path must not authorize a change. Recheck mobile deep links.
- **Network and discovery.** Check TLS, security headers, noindex, direct navigation, refresh, CSP failures and the API project host. Ensure no private key appears in browser assets. Never send a production payment or create a production test account.
- **Go live.** Attach the domains through [Pages custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/) only after approval. Verify both domains directly. Enable the public website's owner login flag and rebuild only after Owner sign-in and recovery are confirmed. Never add a public Admin link.

If verification fails, keep the Owner link disabled. Restore the previous successful Pages release for the affected app, review redirect edits separately and retest. See [rollback instructions](TRIMMLY_CLOUDFLARE_DEPLOYMENT.md). A static site rollback cannot restore the Auth allowlist.
