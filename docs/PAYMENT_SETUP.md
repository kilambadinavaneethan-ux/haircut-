# QuickCut Payment & Expo Build Setup

## 1. Razorpay Architecture & Expo Go Compatibility

- **Integration method:** QuickCut uses **Razorpay Standard Payment Links** (`https://api.razorpay.com/v1/payment_links`) created server-side by the Supabase Edge Function [checkout/index.ts](file:///d:/my-first-website/hair%20cut%20app/supabase/functions/checkout/index.ts) and opened via `Linking.openURL(...)` (`https://rzp.io/...`).
- **Online fee rule:** QuickCut collects **only the ₹5 (`500 paise`) online convenience fee** via Razorpay. The haircut amount (e.g. ₹200 / `20000 paise`) is paid directly to the shop owner at the shop (`owner_settlement_due = ₹0`).
- **Expo Go compatibility:** Because `apps/customer` does **not** link the `react-native-razorpay` native SDK, this Razorpay Payment Link flow **works inside Expo Go** once `checkout` is deployed and `rzp_test_*` secrets are configured in Supabase Edge Function secrets.

## 2. Server-Side Configuration (Edge Function Secrets)

1. Use a dedicated Razorpay test account (`RAZORPAY_KEY_ID` starting with `rzp_test_`). Live keys are rejected by `checkout/index.ts`.
2. Never place `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, or `SUPABASE_SERVICE_ROLE_KEY` in client `.env` files (`EXPO_PUBLIC_*` / `VITE_*`).
3. Deploy `checkout` and `dispatch` and configure webhook events (`payment_link.paid`, `payment_link.cancelled`, `payment_link.expired`) as described in [DATABASE_UPDATE_GUIDE.md](file:///d:/my-first-website/hair%20cut%20app/docs/DATABASE_UPDATE_GUIDE.md).
4. Optional scheduled reconciliation job: POST `{}` to `/functions/v1/checkout` with header `x-quickcut-job: <QUICKCUT_JOB_SECRET>` every minute to reconcile delayed webhooks, expired links, and `refund_pending` orders (using `X-Refund-Idempotency`).

## 3. Customer App: Expo Go vs Local Android Development Build

### Running with Expo Go

```powershell
Set-Location -LiteralPath "D:\my-first-website\hair cut app"
npm run customer
```

### Running a Standalone Android Development Build (`com.quickcut.customer`)

Requires Android SDK (`ANDROID_HOME`) and JDK 17 on PATH, with a physical Android device (`adb devices`) or Android emulator connected:

```powershell
Set-Location -LiteralPath "D:\my-first-website\hair cut app\apps\customer"
npx expo run:android --port 8081
```

Or build an APK sequentially with Gradle:

```powershell
Set-Location -LiteralPath "D:\my-first-website\hair cut app\apps\customer\android"
.\gradlew.bat assembleDebug
```

`AndroidManifest.xml` includes the `quickcut-customer://` deep link intent filter for custom app return handling in development builds.

## 4. Isolated Zero-Fee Test Mode

For testing the queue before Razorpay credentials are configured:

- Only a server administrator / SQL update on `platform_settings` (`fees_enabled = false`) enables Zero-Fee Test Mode.
- Customer clients cannot alter or override fee requirements (`guard_transaction` and `join_zero_fee_queue` both verify `platform_settings` inside PostgreSQL).
- When `fees_enabled = false`, Customer App shows a **"TEST MODE · Zero-fee policy active"** indicator and allows queue join, QR arrival pass, Staff check-in, completion, cancellation, and walk-in settlement testing cleanly.

> No live Razorpay credentials exist in this repository; external Razorpay sandbox HTTP round-trips require setting `RAZORPAY_KEY_ID` (`rzp_test_*`), `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` on your Supabase project.
