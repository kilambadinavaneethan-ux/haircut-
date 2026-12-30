# Trimmly Production Protection & Operations Guide (`wdmnmkhtavqgfgcnxpdd`)

**PROTECTED PRODUCTION PROJECT**: `wdmnmkhtavqgfgcnxpdd` (`https://wdmnmkhtavqgfgcnxpdd.supabase.co`)

> **Important Protection Rules**
>
> - `wdmnmkhtavqgfgcnxpdd` contains **existing Trimmly data** (accounts, salons, bookings, wallets, storage, RLS).
> - **NEVER** run `db reset`, `seed-staging`, `synthetic_reset.sql`, or test payment simulators against `wdmnmkhtavqgfgcnxpdd`.
> - **NEVER** connect Development or Staging builds to `wdmnmkhtavqgfgcnxpdd`.
> - Keep `EXPO_PUBLIC_PAYMENT_MODE=disabled` until live Razorpay keys & webhook secrets are explicitly enabled and verified server-side.
> - See [`../recovery/03_recovery_plan.md`](../recovery/03_recovery_plan.md) for the verified read-only migration history alignment plan (`20261115092953` vs `20261115000001`).
