# Trimly Environment Setup Guide (Windows PowerShell)

Trimly uses **one codebase** with **three isolated environments**:

| Environment | Purpose | Supabase Backend | App Name (Customer) | Android Package | Badge |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Development** | Daily coding & Expo Go | Local Supabase (`127.0.0.1:54321`) or dedicated Dev project | `Trimly Dev` | `com.quickcut.customer.dev` | Orange `DEV` |
| **Staging** | Beta QA, migrations, dummy data | Separate `trimly-staging` Supabase project | `Trimly Beta` | `com.quickcut.customer.staging` | Blue `BETA · STAGING` |
| **Production** | Live salons & Google Play Store | Separate `trimly-production` Supabase project | `Trimly` | `com.quickcut.customer` | None |

> **Current Existing Project Status**
> All existing `.env` files in this workspace currently reference **`wdmnmkhtavqgfgcnxpdd`**.
> This guide does **not** reset, overwrite, or delete `wdmnmkhtavqgfgcnxpdd`. Decide explicitly whether `wdmnmkhtavqgfgcnxpdd` will become **trimly-staging** or **trimly-production**, then create the second Supabase project manually.

## 1. Create Environment Files Locally

Copy the templates (never commit real `.env.*` files):

```powershell
Copy-Item .env.development.example .env.development
Copy-Item .env.staging.example .env.staging
Copy-Item .env.production.example .env.production
```

## 2. Create Separate Supabase Projects (Manual Step)

1. Go to Supabase Dashboard and create **Project 1**: `trimly-staging` (Free tier) and **Project 2**: `trimly-production`.
2. Record each project's **Project Ref**, **API URL**, and **Anon/Publishable Key**.
3. Put **only public anon keys** in `.env.staging` / `.env.production`.
4. Store `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, and webhook secrets **only** inside Supabase Edge Function secrets or protected CI secrets.
5. Fill in `PRODUCTION_PROJECT_REF` and `STAGING_PROJECT_REF` inside **all** `.env.*` files so cross-environment guards fail closed automatically.

## 3. Start Local Development

```powershell
# Optional: start local Supabase (requires Docker Desktop)
npm run db:start

# Start unified Expo launcher in Development mode
npm run dev

# Validate environment configuration
npm run check:environment
```

## 4. Storage & Session Isolation

Each app + environment automatically gets its own local storage namespace:
- `trimly-dev-customer`, `trimly-staging-customer`, `trimly-production-customer`
- `trimly-dev-owner`, `trimly-staging-owner`, `trimly-production-owner`
- `trimly-dev-staff`, `trimly-staging-staff`, `trimly-production-staff`
- `trimly-dev-admin`, `trimly-staging-admin`, `trimly-production-admin`

## 5. Free-Tier Cost Awareness

- **Local Development**: \$0 (local Supabase + Expo Go).
- **Supabase**: Free tier allows up to **2 active free projects** across an organization (`trimly-staging` + `trimly-production`). Note free projects pause after inactivity and have 500 MB DB / 1 GB Storage limits — monitor usage before public launch. Upgrade only when real traffic justifies Pro (\$25/mo per project).
- **EAS Builds**: Prefer `--local` Gradle builds (`build:customer:staging` / `build:customer:production`) to avoid paid cloud build credits.
