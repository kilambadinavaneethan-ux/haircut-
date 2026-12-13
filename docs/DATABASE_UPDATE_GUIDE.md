# QuickCut Ordered Supabase Update Guide

This single ordered guide brings an existing QuickCut Supabase project (`wdmnmkhtavqgfgcnxpdd`) into full sync with the Customer, Staff, Owner, and Admin applications **without dropping data or deleting existing records**.

> **Warning:** Run these commands only when authorized to update your target Supabase project. Do **not** run `supabase db reset` on a live/staging database that already holds shop or transaction data.

---

## Step 1 — Run the SQL Corrective Migrations (`20261213000005` – `20261213000007`)

In your Supabase Dashboard -> **SQL Editor** (or via linked CLI `npx supabase db push`), apply these migrations **in order** (without dropping data):

1. First run `supabase/migrations/20261213000005_checkout_hours_capacity_and_free_join.sql`:
   - Idempotently adds `'called'` and `'skipped'` to `public.queue_status`.
   - Enforces shop-local operating hours (`Asia/Kolkata`) inside `fn_assign_queue_number()` and `reserve_checkout(...)`, pre-checks `queue_capacity`, and adds `join_zero_fee_queue(...)`.
2. Next run `supabase/migrations/20261213000006_per_channel_fee_toggles_and_readiness.sql`:
   - Adds per-channel fee toggles (`online_fee_enabled`, `walkin_fee_enabled`) to `public.platform_settings` with safe ₹0 zero-fee test defaults.
   - Adds `set_payment_fee_settings(...)` (Super Admin only + Razorpay backend-readiness check before enabling >₹0 online fees) and `get_fee_settings_history()`.
3. Next run `supabase/migrations/20261213000007_customer_location_preferences.sql`:
   - Adds opt-in `public.customer_location_preferences` (`location_sharing_enabled` default `false`), triggers server-side ~1.1 km coordinate coarsening and auto-clear on disable, configures strict owner/admin RLS policies, and adds `customer_location_preferences` & `shop_staff` to `supabase_realtime`.

4. Verify the database configuration:

```sql
-- Confirm queue_status contains all 7 values:
SELECT enumlabel FROM pg_enum
WHERE enumtypid = 'public.queue_status'::regtype
ORDER BY enumsortorder;

-- Check current convenience fee policy:
SELECT public.get_fee_policy();
```

---

## Step 2 — Choose Fee Mode (Live ₹5 Test Razorpay vs Zero-Fee Queue Test Mode)

- **Zero-Fee Development Test Mode (default after Step 1):**
  `online_paise = 0`, `walkin_paise = 0`, `online_fee_enabled = false`, `walkin_fee_enabled = false`.
  - Customer App displays `Service Amount`, `Convenience Fee: FREE`, `Total Payable at Shop`, and `"Join Queue"` without Razorpay or Edge Functions.
  - Staff Walk-in displays `Convenience Fee: FREE`, collects service amount only, and generates ₹0 settlement due.
- **To enable ₹5 Online / Walk-in Convenience Fees later via Super Admin:**
  Complete Step 3 (Edge Function deployment + `rzp_test_*` secrets) first, then toggle **Enable Online Convenience Fee** and/or **Enable Walk-in Convenience Fee** inside **Super Admin -> Settings > Payment and Convenience Fee Settings** (both Web and Mobile enforce backend readiness before enabling >₹0 online fees).

---

## Step 3 — Set Edge Function Secrets & Deploy `checkout` and `dispatch`

From PowerShell in `D:\my-first-website\hair cut app`:

```powershell
Set-Location -LiteralPath "D:\my-first-website\hair cut app"

# 1. Link CLI to your Supabase project (one-time)
npx supabase link --project-ref wdmnmkhtavqgfgcnxpdd

# 2. Set server-only Razorpay Test Mode & job secrets (never put secrets in client .env files)
npx supabase secrets set `
  RAZORPAY_KEY_ID="rzp_test_your_key_id" `
  RAZORPAY_KEY_SECRET="your_razorpay_test_secret" `
  RAZORPAY_WEBHOOK_SECRET="your_razorpay_webhook_secret" `
  QUICKCUT_JOB_SECRET="generate_a_random_32_char_secret"

# 3. Deploy Edge Functions (--no-verify-jwt allows Razorpay webhooks & scheduled jobs while the functions enforce their own Auth / HMAC / job-secret validation)
npx supabase functions deploy checkout --no-verify-jwt
npx supabase functions deploy dispatch --no-verify-jwt
```

---

## Step 4 — Configure Razorpay Test Webhook

In **Razorpay Dashboard (Test Mode)** -> **Account & Settings** -> **Webhooks**:

- Webhook URL: `https://wdmnmkhtavqgfgcnxpdd.supabase.co/functions/v1/checkout`
- Secret: exact value set in `RAZORPAY_WEBHOOK_SECRET`
- Events: `payment_link.paid`, `payment_link.cancelled`, `payment_link.expired`

Also test active recovery anytime: returning to the Customer App or pressing **"Check Payment Status"** invokes `checkout` (`{ action: "verify_order", order_id }`) to re-check Razorpay server-side cleanly.
