# Trimmly on Cloudflare Pages

**Release runbook.** Local builds can be tested immediately. Linking GitHub, triggering hosted builds, changing DNS or deploying the backend requires explicit approval. A Pages build can create a public URL even before a custom domain is attached. Review the exact commit and obtain release approval before clicking Save and Deploy.

## 1. Check locally

Run from the repository root in PowerShell. Use a clean checkout with the approved lockfile for release verification. On a new checkout, install with `npm.cmd ci` at the root. Do not run a clean install over someone else's active workspace.

```powershell
Set-Location -LiteralPath 'D:\my-first-website\hair cut app'
git status --short --branch
node --version
npm.cmd run build:shared
npm.cmd run typecheck:website
npm.cmd run test:website
npm.cmd run build:website
Get-ChildItem apps/website/dist
npm.cmd run preview:website
```

Open `http://localhost:4174`. Use `npm.cmd run dev:website` for interactive development on port 3004. The local preview deliberately requests no indexing. Inspect `dist` for pre-rendered HTML, assets, `404.html`, `sitemap.xml`, `robots.txt` and `_headers`. Only deploy `dist`. The sibling `build` folder contains intermediate server rendering code.

## 2. Create separate Pages projects

1. Keep the current branch intact. Agree on a protected production branch with the owner. Confirm the approved commit is on GitHub through a separately authorized release. Pages cannot pick up uncommitted local files.
2. In Cloudflare open **Workers & Pages → Create application → Continue to Pages → Import an existing Git repository**. Connect GitHub and grant access only to `kilambadinavaneethan-ux/haircut-`. Use [Cloudflare's Git integration guide](https://developers.cloudflare.com/pages/get-started/git-integration/).
3. Repeat the setup once per project using the same repository and an independent production branch setting, variables and build output. Select the manual framework preset. Leave Root directory empty to build at the repository root, where npm workspaces, lockfile and .npmrc live. Do not enter the website folder as root.
4. Use the current build image with monorepo support. Set `NODE_VERSION` to a tested Node release supported by that image. Local development uses Node 24.22.3. Retain dev dependencies for TypeScript and Vite. See [build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/) and [tool version controls](https://developers.cloudflare.com/pages/configuration/build-image/).

| Proposed project | Root            | Build command                                   | Output directory    | Final host       |
| ---------------- | --------------- | ----------------------------------------------- | ------------------- | ---------------- |
| trimmly-website  | Repository root | `npm run build:shared && npm run build:website` | `apps/website/dist` | trimmly.in       |
| trimmly-owner    | Repository root | `npm run build:shared && npm run build:owner`   | `apps/owner/dist`   | owner.trimmly.in |
| trimmly-admin    | Repository root | `npm run build:shared && npm run build:admin`   | `apps/admin/dist`   | admin.trimmly.in |

Record assigned project URLs from Cloudflare. Names above are suggestions. Configure the two dashboards using the [dashboard guide](TRIMMLY_DASHBOARD_DEPLOYMENT.md). Keep production branch auto-deployment off until an approved release process is established. Limit preview branches to trusted contributors. See [branch controls](https://developers.cloudflare.com/pages/configuration/branch-build-controls/).

## 3. Website variables

Use **Settings → Variables and Secrets** for the website project. Keep Production and Preview separate. Values are embedded at build time, so redeploy after approved changes. Start with all optional integrations off. See [website example](../apps/website/.env.example), [settings](../apps/website/src/settings.ts) and [build checks](../apps/website/vite.config.ts).

| Variable                                    | Preview                                             | Production after approval                                                                                           |
| ------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `VITE_APP_ENV`                              | `staging`                                           | `production`                                                                                                        |
| `WEBSITE_PRODUCTION_BRANCH`                 | Approved production branch name                     | Same literal name as Cloudflare's production branch                                                                 |
| `WEBSITE_ARTWORK_APPROVED`                  | `false`                                             | Set `true` only after commercial rights and all public images have been approved. Production build otherwise stops. |
| `VITE_ENABLE_PUBLIC_INDEXING`               | `false`                                             | `false` until apex HTTPS and content review pass. Then `true` and rebuild.                                          |
| `VITE_SUPABASE_URL`                         | Empty or `https://xqkpasezsdcjezwojpbc.supabase.co` | Empty or approved `https://wdmnmkhtavqgfgcnxpdd.supabase.co`                                                        |
| `VITE_SUPABASE_PUBLISHABLE_KEY`             | Empty or matching staging publishable key           | Empty or matching production publishable key                                                                        |
| `VITE_ENABLE_ENQUIRIES`                     | `false` until staged backend is tested              | `false` until approved and verified                                                                                 |
| `VITE_TURNSTILE_SITE_KEY`                   | Empty or separate staging site key                  | Approved public key for the exact live host                                                                         |
| `VITE_OWNER_LOGIN_VERIFIED`                 | `false`                                             | Set `true` only after owner login and recovery work                                                                 |
| `VITE_PLAY_STORE_URL`, `VITE_APP_STORE_URL` | Empty                                               | Verified individual listing URLs only                                                                               |

- Leave `VITE_BUSINESS_VERIFIED=false` until the public contact fields are reviewed. Set only verified public values for `VITE_LEGAL_NAME`, `VITE_REGISTERED_ADDRESS`, `VITE_SUPPORT_EMAIL`, `VITE_BUSINESS_PHONE`, `VITE_GRIEVANCE_OFFICER`, `VITE_GRIEVANCE_EMAIL`, `VITE_GRIEVANCE_PHONE` and `VITE_REGISTRATION`. Omit unknown information. No private details belong in browser variables, even with a flag off.
- Origin comes from shared brand configuration. Cloudflare injects `CF_PAGES` and `CF_PAGES_BRANCH`. Never spoof them. A production configuration on an unmatched branch fails closed. Keep the default Pages hostname out of the index. Check the response header on that exact host after each release.
- The marketing site and simulations work with no Supabase variables. Configure URL and publishable key together to read reviewed, published and effective policies through `website_published_policy`. Verify the RPC is available before launch. Empty, draft or future policies must not appear.
- Before enabling enquiries, obtain independent approval for the migration and Edge Function. Configure trusted origins, server-side rate limiting, the Turnstile secret and the exact widget hostnames. Verify the published privacy policy and assign a monitored support workflow. Check [Turnstile server validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/). Never put backend credentials or a Turnstile secret on Pages.

## 4. Control cost and protect previews

Cloudflare supports [multiple projects in one repository](https://developers.cloudflare.com/pages/configuration/monorepos/). Each push can build all three. Configure [build watch paths](https://developers.cloudflare.com/pages/configuration/build-watch-paths/) for each app's tree plus `packages/**`, relevant root configs, `package.json`, `package-lock.json`, `.npmrc`, build scripts and shared assets. Validate that shared changes rebuild all dependents. Review [Free plan limits](https://developers.cloudflare.com/pages/platform/limits/) before launch, particularly monthly builds and concurrency.

[Preview URLs](https://developers.cloudflare.com/pages/configuration/preview-deployments/) are public by default. Enable Access for preview deployments and verify both the branch alias and immutable URL in a private browser. Check the production Pages hostname independently. Noindex does not restrict access. Do not deploy confidential drafts to a public preview. Use synthetic data and staging credentials only.

## 5. Validate and connect

1. Check that the build logs show the approved commit, expected Node version and correct output folder. Inspect the deployed headers. Cloudflare [applies static headers](https://developers.cloudflare.com/pages/configuration/headers/) differently from Functions responses.
2. Test home, help, about, contact, partner, privacy, terms, wallet, cookie, refund and account deletion by pasting each URL into a new tab. Unknown public paths must return HTTP 404. The website deliberately uses a top-level [404 file](https://developers.cloudflare.com/pages/configuration/serving-pages/). Keep SPA fallback only in dashboard builds.
3. Test keyboard navigation, reduced motion, both themes, small phones, images, demo isolation and form errors. Verify successful submission only with a controlled staging backend and an accepted record. Never use real customers.
4. Follow the [domain guide](TRIMMLY_DOMAIN_SETUP.md) for apex, www redirect, both subdomains and TLS. Follow the [business email guide](TRIMMLY_BUSINESS_EMAIL_SETUP.md) for mailbox configuration and Auth delivery.
5. After release approval use these read-only checks. Expect a canonical apex, an actual 404, dashboard noindex headers, no redirect loops and no draft policy in the sitemap.

```powershell
curl.exe -sSI https://trimmly.in/
curl.exe -sSI https://trimmly.in/does-not-exist
curl.exe -sS https://trimmly.in/robots.txt
curl.exe -sS https://trimmly.in/sitemap.xml
curl.exe -sSI https://owner.trimmly.in/reset-password
curl.exe -sSI https://admin.trimmly.in/auth/callback
```

## 6. Roll back a failed release

Record the last known-good production deployment ID for each project before switching. Pause automated releases. In the affected project's **Deployments → All deployments**, open the prior successful production deployment's actions and choose **Rollback to this deployment**. Preview deployments are ineligible. See [Cloudflare rollback guidance](https://developers.cloudflare.com/pages/configuration/rollbacks/).

Verify the restored version, headers, auth links, asset availability and form state. If this is the first deployment, stop the launch and restore the approved prior host or maintenance site. A Pages rollback cannot restore DNS changes, SMTP credentials, Supabase functions or database migrations. Treat each separately and use a reviewed forward fix for database issues.
