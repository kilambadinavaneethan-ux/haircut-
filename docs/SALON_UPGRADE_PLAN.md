# QuickCut – Men's, Women's & Unisex Smart Salon Upgrade Plan

## 1. Product Identity & Scope

Upgrade **QuickCut** into **QuickCut – Smart Salon Booking & Queue Management** supporting:

- **Men's Salons** (`men`)
- **Women's Salons / Beauty Parlours** (`women`)
- **Unisex Salons** (`unisex`)
- Preserving `null` (unclassified) cleanly for existing shops until owners confirm their salon type.

All existing features (Auth, QC ID, Privacy Settings, Zero Owner Commission, ₹5 Customer Convenience Fee / Zero-Fee Test Mode, Weekly Walk-in Settlements, Free OpenFreeMap Map, Admin Home/Accounts Map, QR Check-in, Multi-server `calculateEstimatedWaitTime`) are preserved without breaking changes.

---

## 2. Architecture & Phased Rollout

### Database & Migrations (`supabase/migrations/20261214000001_salon_upgrade.sql` + `supabase/setup_all.sql`)

- **`shops` extensions:** `salon_type` (`'men' | 'women' | 'unisex' | NULL`), `pending_salon_type`, `salon_description`, `supports_live_queue`, `supports_appointments`, `supports_walkins`, `number_of_chairs`, `number_of_stylists`, `private_room_available`, `accepts_cash`, `accepts_upi`, `salon_type_confirmed`, `salon_type_updated_at`, appointment policy settings (`advance_booking_days`, `slot_interval_minutes`, `min_prep_minutes`, `cancellation_window_minutes`, `arrival_grace_minutes`, `max_daily_appointments`).
- **`service_categories`:** Platform service taxonomy with `name`, `name_tamil`, `audience` (`'men' | 'women' | 'all'`), `icon`, `image_url`, `display_order`, `is_active`, managed by Super Admin.
- **`services` extensions:** `category_id`, `service_audience` (`'men' | 'women' | 'all'`), `service_description`, `supports_live_queue`, `supports_appointments`, `required_resource`, `display_order`, `package_service_ids`.
- **`barbers` (stylist profiles) & `staff_services`:** Voluntary stylist `gender`, `specialization`, `years_experience`, `display_name`, `bio`, `shift_start`, `shift_end`; `staff_services` linking `barber_id` ↔ `service_id` with custom duration and strict same-shop FK/trigger protection.
- **`salon_facilities` & `salon_resources`:** 16 shop facilities (`air_conditioning`, `parking`, `wifi`, `drinking_water`, `waiting_area`, `private_service_room`, `bridal_makeup_room`, `hair_wash_station`, `female_stylist_available`, `male_stylist_available`, `childrens_services`, `wheelchair_accessible`, `upi_payment`, `cash_payment`, `appointment_booking`, `walkin_service`) + shop resources.
- **`queue_entry_services` & `queue_entries` extensions:** Multi-service snapshots (`service_name_snapshot`, `service_audience_snapshot`, `price_snapshot_paise`, `duration_snapshot_minutes`, `assigned_stylist_id`, `sequence_number`, `service_status`, `started_at`, `completed_at`), `total_price_paise`, `total_duration_minutes`, `booking_type`, `preferred_stylist_gender`, `customer_notes`.
- **`appointments`, `appointment_services`, `appointment_reservations`, `staff_schedules`, `customer_salon_preferences`, `stylist_reviews`:** Server-validated appointment slot locking, overlap prevention, multi-service appointments, and optional stylist reviews.
- **RPC Functions:** `join_multi_service_zero_fee_queue`, `book_salon_appointment`, `cancel_salon_appointment`, `reschedule_salon_appointment`, `update_booking_service_stage`, `owner_set_salon_profile_and_facilities`, `admin_approve_salon_type`, `admin_manage_service_category`.

### Shared Packages (`packages/shared`, `packages/ui`)

- **Salon Catalog Templates & Filters (`utils/salon.ts`):**
  - Men's, Women's & Unisex service category/template catalog (draft templates without auto-publishing prices).
  - Salon-type filtering (`filterSalonsByCategory`: `all` | `men` -> `men|unisex` | `women` -> `women|unisex` | `unisex` -> `unisex`; keeping unclassified accessible under `all`).
  - Multi-service totals (`calculateMultiServiceSummary` — sum price & duration with **one** convenience fee per booking).
  - Qualified stylist matching (`isStylistQualifiedForService`, gender preference strictly from voluntary `barbers.gender` field — never inferred from name/photo).
  - Facility & Badge helpers (`SALON_FACILITY_DEFS`, `SALON_TYPE_BADGES`).
- **Wait Time & Appointments (`utils/waitTime.ts`, `utils/appointments.ts`):**
  - Specialization-aware queue wait calculation: only considers stylists qualified for the requested service(s), handles sequential multi-service durations, active appointments, breaks, and closing times.
  - Slot generation & conflict checking (`generateAppointmentSlots`, overlap checks respecting schedules & confirmed appointments).
- **Bilingual EN / Tamil i18n (`utils/language.ts`):**
  - Restore `'en' | 'ta'` bilingual dictionary with all required Phase 18 Tamil translations (`ஆண்கள் சலூன்`, `பெண்கள் அழகு நிலையம்`, `அனைவருக்குமான சலூன்`, `சேவைகளைத் தேர்வு செய்யவும்`, etc.).

### Applications

- **Customer Mobile (`apps/customer`):** All/Men/Women/Unisex category cards with persistence (`customer_salon_preferences`), salon-type colored pins (Men Blue, Women Purple, Unisex Gold, Closed Grey), no hardcoded beard/haircut fallbacks on service errors, multi-service selection + sticky summary footer, unisex audience filter tabs, Live Queue vs Appointment booking tab + slot calendar, stylist preference (`Any`, `Male`, `Female`, `Specific`), 5 tabs on Shop Details (`Services`, `Stylists`, `Queue`, `Reviews`, `Salon Info`), enabled facilities display, Tamil/English language toggle.
- **Staff Mobile (`apps/staff`):** Preserve 2 tabs (`Home`, `Profile`); show multi-service checklist, service stage actions (`Start Service`, `Complete Stage`, `Transfer to Qualified Stylist`), today's appointments, stylist specialization & schedule view on Profile.
- **Owner Mobile & Web (`apps/owner/mobile`, `apps/owner`):** Mandatory 3-card Salon Type selector (`Men's Salon`, `Women's Salon`, `Unisex Salon`) during registration, multi-step onboarding wizard, "Complete your salon profile" banner for existing unclassified owners, 16-facility toggles, template service builder with `service_audience` (`men`/`women`/`all`), staff skill & specialization assignment, booking preferences + Appointments management view, audience revenue breakdown (`Men's`, `Women's`, `Common`).
- **Admin Mobile & Web (`apps/admin/mobile`, `apps/admin`):** Dashboard metrics by salon type, independent Salon Type filter (`All`, `Men`, `Women`, `Unisex`, `Unclassified`) + Approval Status filter, Home Overview Map salon-type filter preserving view-only behaviour, Salon type change approvals, Service Category CRUD with Tamil names & display order.
