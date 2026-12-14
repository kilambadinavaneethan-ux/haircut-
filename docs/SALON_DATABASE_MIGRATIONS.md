# QuickCut – Smart Salon Database Migrations Guide

**Primary Migration Files:** [20261214000001_salon_upgrade.sql](file:///d:/my-first-website/hair%20cut%20app/supabase/migrations/20261214000001_salon_upgrade.sql), [20261214000002_salon_checkout_and_notifications.sql](file:///d:/my-first-website/hair%20cut%20app/supabase/migrations/20261214000002_salon_checkout_and_notifications.sql)  
**Consolidated Schema Script:** [setup_all.sql](file:///d:/my-first-website/hair%20cut%20app/supabase/setup_all.sql) (Stages Z & AA)  
**Shared Types Generated:** [upgrade.ts](file:///d:/my-first-website/hair%20cut%20app/packages/shared/src/types/upgrade.ts), [database.ts](file:///d:/my-first-website/hair%20cut%20app/packages/shared/src/types/database.ts), [models.ts](file:///d:/my-first-website/hair%20cut%20app/packages/shared/src/types/models.ts)

---

## 1. Schema Extensions & New Tables

### A. `public.shops` Extensions

- `salon_type` (`TEXT CHECK (salon_type IN ('men', 'women', 'unisex'))`, nullable `NULL` for pre-existing unclassified shops)
- `pending_salon_type` (`TEXT CHECK (pending_salon_type IN ('men', 'women', 'unisex'))`)
- `salon_description`, `supports_live_queue`, `supports_appointments`, `supports_walkins`
- `number_of_chairs`, `number_of_stylists`, `private_room_available`
- `accepts_cash`, `accepts_upi`
- `salon_type_confirmed`, `salon_type_updated_at`
- `advance_booking_days`, `slot_interval_minutes`, `min_prep_minutes`, `cancellation_window_minutes`, `arrival_grace_minutes`, `max_daily_appointments`

### B. New & Extended Tables

1. **`public.service_categories`**: Platform-wide categories (`name`, `name_tamil`, `audience` in `'men' | 'women' | 'all'`, `icon`, `image_url`, `display_order`, `is_active`). Pre-seeded with Men's, Women's, and Common categories without publishing shop pricing.
2. **`public.services`**: Added `category_id`, `service_audience`, `service_description`, `supports_live_queue`, `supports_appointments`, `required_resource`, `display_order`, `package_service_ids`.
3. **`public.barbers`**: Added voluntary `gender` (`'male' | 'female' | 'other'`), `specialization`, `years_experience`, `display_name`, `bio`, `shift_start`, `shift_end`.
4. **`public.staff_services` & `public.staff_schedules`**: Stylist-to-service qualification map protected by trigger preventing cross-shop assignment.
5. **`public.salon_facilities` & `public.salon_resources`**: 16 shop amenity booleans (AC, Parking, Wi-Fi, Private Service Room, Bridal Room, etc.) and shared room/station capacities.
6. **`public.queue_entry_services` & `public.queue_entries` / `public.payment_orders`**: Historical service snapshots (`service_name_snapshot`, `service_audience_snapshot`, `price_snapshot_paise`, `duration_snapshot_minutes`), sequential stage tracking (`assigned_stylist_id`, `sequence_number`, `service_status`, `started_at`, `completed_at`).
7. **`public.appointments`, `public.appointment_services`, `public.appointment_reservations`**: Time-slot bookings with PostgreSQL `pg_advisory_xact_lock` overlap prevention trigger.
8. **`public.customer_salon_preferences` & `public.stylist_reviews`**: Persists optional customer browse tab preference without requiring personal gender disclosure.

---

## 2. Server-Side RPC Functions Added

- `join_multi_service_zero_fee_queue`: Validates server fee policy is `₹0`, shop open status, multiple service IDs, creates 1 `queue_entries` ticket + N `queue_entry_services` snapshot rows atomically.
- `book_salon_appointment`: Reserves slot inside transaction lock, verifies overlap & operating hours, creates 1 appointment + N `appointment_services` snapshots.
- `cancel_salon_appointment` & `reschedule_salon_appointment`: Respects shop cancellation windows cleanly.
- `update_booking_service_stage`: Updates `pending` -> `in_service` -> `completed` per stage and transfers stage to another qualified stylist without adding extra convenience fees.
- `owner_set_salon_profile_and_facilities`: Saves owner registration profile + 16 facility booleans + routes existing shop type changes through admin approval when modifying an already-confirmed salon type.
- `admin_approve_salon_type`: Super Admin approval/rejection for pending shop type transitions.
- `admin_manage_service_category`: Super Admin add/update/toggle on `service_categories`.
- `owner_assign_staff_services`: Safely updates qualified services for a stylist inside the owner's own shop.
- `add_walkin_multi_service_customer`: Staff/owner walk-in queue creation supporting 1..N services with 1 convenience fee.
- `reserve_checkout` & `capture_checkout` ([20261214000002_salon_checkout_and_notifications.sql](file:///d:/my-first-website/hair%20cut%20app/supabase/migrations/20261214000002_salon_checkout_and_notifications.sql)): Paid Razorpay checkout (`₹5` convenience fee only) supporting multi-service queue joins (`service_snapshots` locked at checkout) and paid appointments (`pending_payment` -> `confirmed`), alongside zero-fee test mode parity.
- `owner_update_appointment_status`, `owner_update_barber_profile`, `enqueue_salon_notification` & `trg_notify_appointment_events`: Shop owner/staff appointment check-in (auto-spawning linked queue pass if needed), completion/cancellation, voluntary stylist profile updates, and notification triggers across customer, owner, and assigned stylists.

---

## 3. Production Execution Instructions (Run Manually in Supabase SQL Editor)

Do **not** reset existing production data. Execute in order inside Supabase SQL Editor:

1. If running incrementally on an already-upgraded database: run [20261214000001_salon_upgrade.sql](file:///d:/my-first-website/hair%20cut%20app/supabase/migrations/20261214000001_salon_upgrade.sql), followed immediately by [20261214000002_salon_checkout_and_notifications.sql](file:///d:/my-first-website/hair%20cut%20app/supabase/migrations/20261214000002_salon_checkout_and_notifications.sql).
2. If provisioning a brand-new environment from scratch: run [setup_all.sql](file:///d:/my-first-website/hair%20cut%20app/supabase/setup_all.sql) (which includes **Stage Z** and **Stage AA**).
3. Verify zero errors in SQL Editor output, then reload schema cache if needed via `NOTIFY pgrst, 'reload schema';`.
