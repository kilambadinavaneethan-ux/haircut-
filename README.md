# QuickCut - Barber Shop Queue Management Platform

QuickCut is an npm-workspaces monorepo for real-time barbershop queue management, built with Expo SDK 58 / React Native 0.88, React + Vite web dashboards, TypeScript, and Supabase (PostgreSQL + Auth + RLS + Realtime).

---

## Applications & Packages

| Workspace                              | Target                                 | Port                           | Description                                                                                                                                                                                |
| :------------------------------------- | :------------------------------------- | :----------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/customer` (`@quickcut/customer`) | Expo Mobile                            | `8081`                         | Barbershop discovery, map pins, live wait-time estimation, personal QR arrival pass, referral codes                                                                                        |
| `apps/staff` (`@quickcut/staff`)       | Expo Mobile                            | `8082`                         | Barber queue station, QR check-in verification, walk-in registration, shop-switch join codes                                                                                               |
| `apps/owner` (`@quickcut/owner`)       | Web (`src/`) + Expo Mobile (`mobile/`) | `3001` (web) / `8084` (mobile) | Barbershop onboarding, map location picker, live queue controls, staff & service management, join codes                                                                                    |
| `apps/admin` (`@quickcut/admin`)       | Web (`src/`) + Expo Mobile (`mobile/`) | `3002` (web) / `8083` (mobile) | Server-verified admin console: shop moderation, account provisioning, editable commission & monthly fee statements, audit trail, support desk                                              |
| `packages/shared` (`@quickcut/shared`) | Shared TS library                      | —                              | Supabase client, generated DB/domain types, commission & wait-time calculators, QR/referral/join-code helpers, theme tokens (`COLORS`, `TYPOGRAPHY`, `SPACING`, `RADIUS`, `LIGHT_SHADOWS`) |
| `packages/ui` (`@quickcut/ui`)         | Shared RN UI kit                       | —                              | White-mixed theme (`ThemeProvider`, `useTheme`) and accessible mobile UI primitives built from `COLORS.light` (`ThemeGallery` in dev via root `App.js`)                                    |

For detailed system architecture, conventions, and schema documentation, see:

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- [`docs/DATABASE.md`](docs/DATABASE.md)
- [`packages/ui/docs/THEME.md`](packages/ui/docs/THEME.md)

---

## Platform Commission Model (Admin-Editable, Default Rs 0)

- Commission configuration is stored in `public.platform_settings` (`id = 1`), defaulting to `flat` `0.00` (Rs 0).
- Platform administrators can update the global rule in Admin Mobile (**Fees** tab -> `update_platform_settings` RPC) within server-enforced caps:
  - **Flat Rs per service:** `Rs 0 – Rs 100`
  - **Percentage of service price:** `0% – 25%`
- Commission applies **only** to app-booked customers who checked in via QR and were marked `completed` (`complete_service_atomic` / trigger snapshots `platform_fee_inr` at completion time). Walk-ins, cancelled tickets, no-shows, past services, and existing statements are never retroactively altered.
- Customer-to-shop payments (cash, UPI, card) are tracked in `public.payments`.

---

## Environment Setup (`.env`)

`packages/shared/src/supabase/client.ts` requires explicit environment variables and fails loudly if they are missing. **Never commit real `.env` files or place any `service_role` key in client apps.**

1. Root Expo launcher (`App.js`): copy `.env.example` -> `.env` (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`).
2. Customer mobile (`apps/customer`): copy `apps/customer/.env.example` -> `apps/customer/.env` (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`).
3. Staff mobile (`apps/staff`): copy `apps/staff/.env.example` -> `apps/staff/.env` (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`).
4. Owner web & mobile (`apps/owner`):
   - Copy `apps/owner/.env.example` -> `apps/owner/.env` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`).
   - Optionally mirror `EXPO_PUBLIC_*` into `apps/owner/mobile/.env` from `apps/owner/mobile/.env.example`.
5. Admin web & mobile (`apps/admin`):
   - Copy `apps/admin/.env.example` -> `apps/admin/.env` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`).
   - Optionally mirror `EXPO_PUBLIC_*` into `apps/admin/mobile/.env` from `apps/admin/mobile/.env.example`.

---

## Running the Applications

```bash
# Install workspace dependencies
npm install

# Unified Expo launcher (includes Customer, Staff, Owner, Admin + dev-only UI Gallery)
npx expo start --lan

# Mobile apps (Expo SDK 58)
npm run customer         # Port 8081
npm run staff            # Port 8082
npm run admin:mobile     # Port 8083
npm run owner:mobile     # Port 8084

# Web dashboards (Vite)
npm run owner            # Port 3001 (or npm run owner:web)
npm run admin            # Port 3002 (or npm run admin:web)
```

---

## Build, Typecheck, Lint & Test Scripts

```bash
# Build shared & web bundles
npm run build:shared
npm run build:all

# Typechecking
npm run typecheck:all         # build:shared + ui + admin + owner + customer + staff
npm run typecheck:ui
npm run typecheck:customer
npm run typecheck:staff
npm run typecheck:owner       # web + mobile
npm run typecheck:owner-mobile
npm run typecheck:admin       # web + mobile
npm run typecheck:admin-mobile

# Linting & formatting
npm run lint                  # ESLint flat config + quickcut/no-color-literals
npm run lint:fix
npm run format:check

# Unit & concurrency tests
npm run test                  # Core business rules, security & commission suite (72 tests)
npm run test:integration      # PostgreSQL concurrency integration suite

# Full workspace validation
npm run validate:all
```

---

## Admin Account & Local Seed Notes

- **First admin in Supabase SQL Editor:** Sign up/create the user in Auth first, then promote inside a transaction (`trg_prevent_profile_role_escalation` blocks plain `UPDATE` calls when `auth.uid()` is null). See [`docs/DATABASE.md`](docs/DATABASE.md) for the exact SQL.
- **Subsequent admins:** Sign in as an existing admin and update roles in Admin Mobile **Accounts** (`admin_set_user_role` RPC).
- **Local dev seed (`supabase/seed.sql`):** Strictly for local/disposable dev databases (default dev password `Password123!`). Never run `seed.sql` on staging or production.
