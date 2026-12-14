# QuickCut – Service Categories & Templates Reference

**Implementation Source:** [salon.ts](file:///d:/my-first-website/hair%20cut%20app/packages/shared/src/utils/salon.ts), [PlatformSettings.tsx](file:///d:/my-first-website/hair%20cut%20app/apps/admin/src/components/Settings/PlatformSettings.tsx), [ServiceCategoriesScreen.tsx](file:///d:/my-first-website/hair%20cut%20app/apps/admin/mobile/src/screens/More/ServiceCategoriesScreen.tsx)

---

## 1. Platform Pricing Integrity Rule

- Platform category templates (`SALON_SERVICE_TEMPLATES`) provide suggested service names, categories, target audience (`'men' | 'women' | 'all'`), default duration estimates, and resource flags (`private_room` / `bridal_room`).
- Templates **never** contain auto-published prices (`price` is omitted by design). Shop owners explicitly confirm and save their own rupee pricing inside Owner Mobile ([ServiceModal.tsx](file:///d:/my-first-website/hair%20cut%20app/apps/owner/mobile/src/components/ServiceModal.tsx)) or Owner Web ([ServiceModal.tsx](file:///d:/my-first-website/hair%20cut%20app/apps/owner/src/components/Services/ServiceModal.tsx)).
- Customer apps **never** fall back to hardcoded barbershop services when database catalog fetches fail.

---

## 2. Audience Filtering Model

- Every service carries `service_audience`: `'men' | 'women' | 'all'`.
- **Men's Salons:** Configured primarily with `men` and `all` services.
- **Women's Salons:** Configured primarily with `women` and `all` services (threading, waxing, bridal, keratin, nail care, makeup, styling).
- **Unisex Salons:** Explicitly support separate `men`, `women`, and `all` (Common Services) tabs on Salon Details ([ShopServicesSection.tsx](file:///d:/my-first-website/hair%20cut%20app/apps/customer/src/components/ShopDetail/ShopServicesSection.tsx)), using the selected service's explicit price rather than inferring price from customer identity.

---

## 3. Super Admin Category Management

- **Admin Web:** `Settings > Service Categories Catalog` allows adding/toggling English & Tamil categories by audience (`men`, `women`, `all`).
- **Admin Mobile:** `More > Service Categories` mirrors the exact same RPC (`admin_manage_service_category`) with audience filter chips.
