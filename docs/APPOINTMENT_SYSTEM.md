# QuickCut – Appointment Scheduling & Slot Locking System

**Slot Generator & Conflict Detector:** [appointments.ts](file:///d:/my-first-website/hair cut app/packages/shared/src/utils/appointments.ts)  
**Wait Time Integration:** [waitTime.ts](file:///d:/my-first-website/hair cut app/packages/shared/src/utils/waitTime.ts) (`calculateSalonServiceWait`)  
**Database Engine:** [20261214000001_salon_upgrade.sql](file:///d:/my-first-website/hair cut app/supabase/migrations/20261214000001_salon_upgrade.sql) (`book_salon_appointment`, `cancel_salon_appointment`, `reschedule_salon_appointment`)

---

## 1. Timezone & Operating Hours Validation

- Slots are calculated in the shop's configured timezone (`Asia/Kolkata` default) using `getShopLocalClock` and `parseShopTimeToMinutes`.
- `generateAppointmentSlots` excludes:
  - Shop weekly holidays (`weekly_holidays`) and specific holiday dates (`shop_holidays`)
  - Past timestamps and slots starting earlier than `now + min_prep_minutes`
  - Slots whose `start + totalDurationMinutes` extends past `closing_time`
  - Slots overlapping any active appointment (`pending_payment`, `confirmed`, `checked_in`, `in_service`) for the chosen stylist.

---

## 2. Concurrency & Overlap Locking

- On the backend, `book_salon_appointment` and the overlap trigger on `public.appointments` acquire a deterministic `pg_advisory_xact_lock` on the salon + stylist key inside the transaction, ensuring two customers cannot double-book the exact same stylist/time window simultaneously.
- Upcoming confirmed appointments also automatically reserve time in `calculateSalonServiceWait`, so live-queue customers receive realistic wait estimates before choosing a nearly-booked stylist.
