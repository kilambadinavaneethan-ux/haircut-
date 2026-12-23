# Trimly Environment Setup Guide (Windows PowerShell)

Trimly uses **one codebase** with **two isolated environments**:

| Environment | Purpose | Supabase Project | App Name (Customer) | Android Package | Badge |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Development** | Daily coding, Expo Go & testing | `wdmnmkhtavqgfgcnxpdd` (existing working DB) or local Supabase | `Trimly Dev` | `com.quickcut.customer.dev` | Orange `DEV` |
| **Production** | Live salons & Google Play Store | `hoalmucoxcnvoplhfdcr` (dedicated clean DB) | `Trimly` | `com.quickcut.customer` | None |

## 1. Normal Startup (Development)

```powershell
# Unified Expo launcher (Customer, Staff, Owner, Admin)
npx expo start

# Or clear Metro cache
npx expo start -c

# Or launch via env-validated scripts
npm run dev
npm run customer
npm run owner:mobile
npm run staff
npm run admin:mobile
```

## 2. Environment Validation

```powershell
npm run check:environment   # Validates .env (development -> wdmnmkhtavqgfgcnxpdd)
npm run check:production    # Validates .env.production (blocks until real prod anon key is entered)
npm run env:verify-db       # Verifies DB guard protects both remote projects
```

## 3. Production Credentials

Paste the real anon/publishable key for `hoalmucoxcnvoplhfdcr` into local `.env.production` (gitignored). Never commit `.env*` files or place `service_role` keys in client variables.
