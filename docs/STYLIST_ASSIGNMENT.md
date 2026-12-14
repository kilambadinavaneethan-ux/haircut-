# QuickCut – Stylist Specialization & Qualification Rules

**Shared Matching Helpers:** [salon.ts](file:///d:/my-first-website/hair cut app/packages/shared/src/utils/salon.ts) (`isStylistQualifiedForServices`, `getQualifiedStylistsForServices`)  
**Database Link Table:** `public.staff_services` + trigger guard (`trg_staff_services_same_shop`) in [20261214000001_salon_upgrade.sql](file:///d:/my-first-website/hair%20cut%20app/supabase/migrations/20261214000001_salon_upgrade.sql)

---

## 1. Matching Behaviour

1. **Skill Mapping (`staff_services`):** Once a salon configures active `staff_services` mappings, `isStylistQualifiedForServices` requires a stylist to have an active skill link for **every** service in the customer's booking (or falls back cleanly to all active stylists in legacy salons that haven't mapped `staff_services` yet).
2. **Same-Shop Enforcement:** PostgreSQL trigger `trg_staff_services_same_shop` verifies that `barbers.shop_id` and `services.shop_id` both match `staff_services.shop_id`, preventing cross-salon assignments.
3. **Voluntary Gender Filter Only:** Optional customer preference (`Any`, `Male Stylist`, `Female Stylist`) filters strictly against the voluntary `barbers.gender` field. QuickCut never infers gender from stylist names or profile photos.
4. **Live Queue Dispatch Safety:** `calculateSalonServiceWait` excludes stylists on break and never assigns specialized services to unqualified stylists just because they happen to be free earlier.
