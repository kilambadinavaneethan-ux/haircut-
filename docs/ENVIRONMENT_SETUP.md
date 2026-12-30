# Trimmly Environment Setup Guide (Windows PowerShell)

**FINAL AUTHORITATIVE SUPABASE PROJECT MAPPING**

| Environment     | Supabase Project Ref                                          | URL                                                 | Customer App Name | Android Package                 | Badge        | Payment Mode |
| :-------------- | :------------------------------------------------------------ | :-------------------------------------------------- | :---------------- | :------------------------------ | :----------- | :----------- |
| **Development** | Local (`127.0.0.1:54321`) or Staging (`xqkpasezsdcjezwojpbc`) | Local or `https://xqkpasezsdcjezwojpbc.supabase.co` | `Trimmly Dev`     | `com.quickcut.customer.dev`     | Orange `DEV` | `test`       |
| **Staging**     | **`xqkpasezsdcjezwojpbc`**                                    | `https://xqkpasezsdcjezwojpbc.supabase.co`          | `Trimmly Beta`    | `com.quickcut.customer.staging` | Blue `BETA`  | `test`       |
| **Production**  | **`wdmnmkhtavqgfgcnxpdd`** _(PROTECTED)_                      | `https://wdmnmkhtavqgfgcnxpdd.supabase.co`          | `Trimmly`         | `com.quickcut.customer`         | None         | `disabled`   |

> **Critical**: Never reverse these assignments. Development and Staging are **hard-blocked** from connecting to Production (`wdmnmkhtavqgfgcnxpdd`).

## 1. Configure Staging Anon Key Locally (Required Before Running Dev/Staging)

1. Open **Supabase Dashboard → `xqkpasezsdcjezwojpbc` → Project Settings → API**.
2. Copy the **anon / publishable key**.
3. Replace `ENTER_STAGING_ANON_KEY_HERE` in `.env`, `.env.development`, `.env.staging`, and `apps/*/.env`.
4. Verify:
   ```powershell
   npm run check:development
   npm run check:staging
   npm run check:production
   npm run env:verify-db
   ```

## 2. Storage & Session Isolation

Every environment + app uses an independent storage namespace, auth session key, deep-link scheme, Android package ID, and EAS Update channel (`development`, `staging`, `production`):

- `trimly-dev-*` · `trimly-staging-*` · `trimly-production-*`
- All three Android variants (`Trimmly Dev`, `Trimmly Beta`, `Trimmly`) can be installed side-by-side on the same phone.
- When switching backend environments, fresh authentication is required.

## 3. Windows Build Options

- Native Windows does **not** support `eas build --local`.
- Use **EAS Cloud builds** (`npm run build:customer:staging` / `npm run build:customer:production`), or run `--local` inside **WSL2 Ubuntu** if you want zero cloud build credits.
