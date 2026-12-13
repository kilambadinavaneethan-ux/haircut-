# Push Notification Setup

## Architecture

- **Database Queue & Triggers** (`20261212000009_notifications.sql`, `20261213000002_complete_platform_upgrade.sql`):
  - `device_push_tokens`: stores Expo push tokens per user/platform (`android` | `ios` | `web`) with upsert and invalid-token deactivation (`disabled_at`).
  - `notification_logs`: audit and idempotent delivery queue populated by `notify_transaction()` triggers for customer queue milestones (`3_ahead`, `2_ahead`, `1_ahead`, `called`, `in_service`, `completed`, `cancelled`), checkout/refund updates, walk-in confirmations, shop pause/closure broadcasts, staff requests, and owner settlements.
- **Supabase Edge Function Dispatch** (`supabase/functions/dispatch/index.ts`):
  - Reads unsent `notification_logs`, applies user preferences (`profiles.notification_prefs` / `device_push_tokens`), includes `screen` deep-link metadata (`queue`, `payments`, etc.), and submits batches to Expo Push API with retry tracking.
- **Mobile Registration**:
  - `apps/customer/src/services/notifications.ts`, `apps/staff`, `apps/owner/mobile`, and `apps/admin/mobile` request Android runtime permission (`android.permission.POST_NOTIFICATIONS` configured in all four `app.json` files), register Expo push tokens on sign-in, and refresh tokens automatically.

## Required Credentials & Setup

1. Configure Firebase Cloud Messaging (`google-services.json` + FCM V1 service account in Expo) for Android background/terminated delivery.
2. Configure APNs key for iOS physical-device delivery.
3. Deploy `supabase/functions/dispatch` and set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and optional `DISPATCH_WEBHOOK_SECRET` secrets.

## Verification Status

- SQL trigger creation and privacy-safe payloads verified in isolated PGlite Postgres (`npm run test:embedded`).
- Customer local proximity alerts (`3/2/1 ahead`, `called`) wired cleanly.
- Physical Android/iOS foreground, background, and killed-state push delivery remains **IMPLEMENTED BUT NOT VERIFIED** pending physical devices and FCM/APNs credentials.
