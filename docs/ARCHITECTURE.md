# QuickCut Monorepo Architecture

---

## Folder Structure

```text
/
├── App.js                        # Unified Expo launcher (4 mobile apps + dev-only UI Gallery)
├── metro.config.js               # Root Metro bundler resolution (@quickcut/shared, @quickcut/ui)
├── eslint.config.mjs             # Root ESLint flat config (TS, React, RN, quickcut/no-color-literals)
├── .editorconfig                 # Editor indentation and newline rules
├── .prettierrc                   # Shared Prettier configuration
├── .github/workflows/ci.yml      # CI pipeline (build, typechecks, lint, format:check, test)
├── docs/
│   ├── ARCHITECTURE.md           # System structure, data flow, mobile app template
│   └── DATABASE.md               # Tables, RLS overview, ordered migrations
├── packages/
│   ├── shared/                   # Domain types, Supabase client, business logic, theme tokens
│   └── ui/                       # Shared white-mixed React Native UI kit (@quickcut/ui)
│       ├── docs/THEME.md         # Token table and UI design rules
│       └── src/
│           ├── theme/            # ThemeProvider + useTheme() mapped from COLORS.light
│           ├── components/       # Accessible primitives (Screen, Button, Card, FloatingTabBar, ...)
│           └── dev/              # Dev-only ThemeGallery (never imported in production)
├── apps/
│   ├── customer/                 # Customer Mobile App (Expo SDK 58)
│   ├── staff/                    # Staff Barber Mobile App (Expo SDK 58)
│   ├── owner/                    # Shop Owner Web (src/) + Mobile (mobile/)
│   └── admin/                    # Admin Web (src/) + Mobile (mobile/)
└── supabase/
    ├── migrations/               # Ordered idempotent SQL migrations
    ├── seed.sql                  # Local development fixtures only
    └── setup_all.sql             # Historical snapshot only
```

---

## Data Flow

```text
+-----------------------+
|   UI Screens & Views  |   Pure presentation via @quickcut/ui & local UI state
+-----------+-----------+
            |
            v
+-----------------------+
|   Feature Hooks       |   State orchestration, loading/error banners, realtime subscriptions
+-----------+-----------+
            |
            v
+-----------------------+
|   Domain Services     |   Typed Supabase queries, RPCs, audit logging (@quickcut/shared + src/services)
+-----------+-----------+
            |
            v
+-----------------------+
|   Supabase Backend    |   Postgres + RLS + SECURITY DEFINER RPCs + Realtime + Storage
+-----------------------+
```

### Architectural Rules

1. **UI components never call Supabase directly:** Screens and reusable components receive callbacks and typed data from hooks; all `supabase.from(...)` and `supabase.rpc(...)` calls live in `src/services/` or shared helpers.
2. **Keep files focused (under ~400 lines):** Split large screen flows into feature folders, small components, hooks, and services.
3. **No raw color literals in UI:** All colors come from `@quickcut/ui` (`useTheme().colors`) or `packages/shared/src/theme`.

---

## Standard Mobile App Template

When migrating or refactoring each mobile app (`customer`, `staff`, `owner/mobile`, `admin/mobile`), organize code into:

```text
apps/<app>/ (or apps/<app>/mobile/)
├── App.tsx                   # <= 80 lines: SafeAreaProvider, ThemeProvider, RootNavigator only
└── src/
    ├── app/                  # AppProviders, RootNavigator (local tab/auth state)
    ├── screens/
    │   └── <Feature>/        # Feature screens & feature-local subcomponents
    ├── components/           # App-specific reusable components composed from @quickcut/ui
    ├── hooks/                # Stateful hooks connecting screens to services & realtime
    ├── services/             # Domain-grouped Supabase calls (auth, queue, shops, billing, audit)
    ├── utils/                # Pure formatting and validation helpers
    └── constants/            # Feature constants and static options
```

## Payment and queue boundary

Mobile and web clients present prices and request checkout. The checkout function verifies Auth, reserves pricing, and calls the gateway. A signed webhook or a scheduled reconciliation request obtains captured status directly from the gateway. PostgreSQL serializes fulfillment and emits a ledger entry or schedules a refund. Shop staff separately record service payments. Customer and owner reads use scoped policies and RPCs. See [business rules](BUSINESS_RULES.md).
