# Trimly 30-Point UI/UX Audit Checklist

**Allowed Status Labels:** `PASS`, `FIXED AND VERIFIED`, `FIXED — MANUAL TEST REQUIRED`, `PARTIALLY FIXED`, `FAILED`, `NOT APPLICABLE`, `NOT TESTED`
- `FIXED AND VERIFIED` is used only where automated compilation/build/unit checks prove the fix end-to-end without requiring visual judgment.
- `FIXED — MANUAL TEST REQUIRED` is used where code is fixed and compiles/passes tests, but visual/device confirmation is still required.

| No. | Audit Item | Customer | Staff | Owner Mobile | Admin Mobile | Owner Web | Admin Web | Status |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 01 | Remove unwanted horizontal scrolling | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` | `FIXED — MANUAL TEST REQUIRED` | `FIXED — MANUAL TEST REQUIRED` | `FIXED — MANUAL TEST REQUIRED` |
| 02 | Responsive widths (320px–1920px) & image viewer | `FIXED — MANUAL TEST REQUIRED` | `FIXED — MANUAL TEST REQUIRED` | `FIXED — MANUAL TEST REQUIRED` | `FIXED — MANUAL TEST REQUIRED` | `FIXED — MANUAL TEST REQUIRED` | `FIXED — MANUAL TEST REQUIRED` | `FIXED — MANUAL TEST REQUIRED` |
| 03 | Safe area / notch / status bar spacing | `NOT TESTED` (42 refs) | `NOT TESTED` (7 refs) | `NOT TESTED` (26 refs) | `NOT TESTED` (11 refs) | `NOT APPLICABLE` | `NOT APPLICABLE` | `NOT TESTED` |
| 04 | Keyboard avoidance & form usability | `NOT TESTED` (9 refs) | `NOT TESTED` (6 refs) | `NOT TESTED` (12 refs) | `NOT TESTED` (3 refs) | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` |
| 05 | Proper page titles & dynamic tab titles | `NOT APPLICABLE` | `NOT APPLICABLE` | `NOT APPLICABLE` | `NOT APPLICABLE` | `FIXED AND VERIFIED` | `FIXED AND VERIFIED` | `FIXED AND VERIFIED` |
| 06 | Search indexing protection (`noindex, nofollow`) | `NOT APPLICABLE` | `NOT APPLICABLE` | `NOT APPLICABLE` | `NOT APPLICABLE` | `FIXED AND VERIFIED` | `FIXED AND VERIFIED` | `FIXED AND VERIFIED` |
| 07 | Theme-color & Trimly brand palette alignment | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` | `FIXED AND VERIFIED` | `FIXED AND VERIFIED` | `FIXED AND VERIFIED` |
| 08 | Favicon, PWA manifest & app icons | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` | `PASS` | `PASS` | `PASS` |
| 09 | Dynamic copyright year (`© YYYY`) | `FIXED — MANUAL TEST REQUIRED` | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` | `FIXED — MANUAL TEST REQUIRED` | `FIXED — MANUAL TEST REQUIRED` | `PARTIALLY FIXED` |
| 10 | Remove dead links (`href="#"`, empty links) | `PASS` | `PASS` | `PASS` | `PASS` | `PASS` | `PASS` | `PASS` |
| 11 | Remove empty/no-op click handlers | `PASS` | `PASS` | `FIXED AND VERIFIED` | `PASS` | `PASS` | `PASS` | `FIXED AND VERIFIED` |
| 12 | Eliminate raw browser `alert`/`confirm`/`prompt` | `NOT APPLICABLE` | `NOT APPLICABLE` | `NOT APPLICABLE` | `NOT APPLICABLE` | `PASS` | `PASS` | `PASS` |
| 13 | Branded Trimly pop-ups & confirm dialogs | `PASS` | `PASS` | `PASS` | `PASS` | `PASS` | `PASS` | `PASS` |
| 14 | Clickable logo returning to home/dashboard | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` | `FIXED — MANUAL TEST REQUIRED` | `FIXED — MANUAL TEST REQUIRED` | `FIXED — MANUAL TEST REQUIRED` |
| 15 | Offline state indicator banner | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` | `FIXED — MANUAL TEST REQUIRED` | `FIXED — MANUAL TEST REQUIRED` | `FIXED — MANUAL TEST REQUIRED` |
| 16 | Root error boundary & crash recovery UI | `PASS` (`TrimlyErrorBoundary`) | `PASS` (`TrimlyErrorBoundary`) | `PASS` (`TrimlyErrorBoundary`) | `PASS` (`TrimlyErrorBoundary`) | `FIXED AND VERIFIED` (`WebErrorBoundary`) | `FIXED AND VERIFIED` (`WebErrorBoundary`) | `FIXED AND VERIFIED` |
| 17 | Accessibility labels (`accessibilityLabel` / `aria-label`) | `PASS` (129 refs) | `PARTIALLY FIXED` (12 refs) | `PARTIALLY FIXED` (30 refs) | `PASS` (66 refs) | `FIXED AND VERIFIED` (toast close, logo) | `FIXED AND VERIFIED` (bell, close, logo) | `PARTIALLY FIXED` |
| 18 | Consistent icons (no raw `●` dot icon) | `PASS` | `PASS` | `PASS` | `PASS` | `PASS` | `FIXED AND VERIFIED` (SVG bell) | `FIXED AND VERIFIED` |
| 19 | Remove fake/placeholder fallback data | `FIXED AND VERIFIED` (`customer@quickcut.com`) | `PARTIALLY FIXED` (`@quickcut.com` placeholder) | `PARTIALLY FIXED` (`@quickcut.com` placeholder) | `PARTIALLY FIXED` (`@quickcut.com` placeholder) | `PARTIALLY FIXED` (`@quickcut.com` placeholder) | `PARTIALLY FIXED` (`@quickcut.com` placeholder) | `PARTIALLY FIXED` |
| 20 | Responsive data tables & modal wrapping | `NOT APPLICABLE` | `NOT APPLICABLE` | `NOT APPLICABLE` | `NOT APPLICABLE` | `PASS` (`.record-table` CSS) | `PASS` (`.record-table` CSS) | `PASS` |
| 21 | Loading states & skeletons (no raw flashes) | `PASS` (34 refs) | `PASS` (12 refs) | `PASS` (26 refs) | `PASS` (61 refs) | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` |
| 22 | Empty states with clear messaging | `PASS` (33 refs) | `PASS` (12 refs) | `PASS` (31 refs) | `PASS` (65 refs) | `PASS` (6 refs) | `PASS` (4 refs) | `PASS` |
| 23 | Inline error banners & retry paths | `PASS` (35 refs) | `PASS` (22 refs) | `PASS` (47 refs) | `PASS` (44 refs) | `PASS` (10 refs) | `PASS` (16 refs) | `PASS` |
| 24 | Pull-to-refresh (`RefreshControl`) on mobile lists | `PASS` (19 refs) | `FAILED` (0 refs) | `FAILED` (0 refs) | `PASS` (6 refs) | `NOT APPLICABLE` | `NOT APPLICABLE` | `PARTIALLY FIXED` |
| 25 | Dark Mode / Light Mode visual parity | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` | `NOT APPLICABLE` | `NOT APPLICABLE` | `NOT TESTED` |
| 26 | Original Trimly golden T-scissors logo integrity | `PASS` (code ref) | `PASS` (code ref) | `PASS` (code ref) | `PASS` (code ref) | `PASS` (`/trimly-logo-transparent.png`) | `PASS` (`/trimly-logo-transparent.png`) | `PASS` |
| 27 | Reduced motion support (`prefers-reduced-motion` / RN) | `PASS` (unit tested) | `NOT TESTED` | `NOT TESTED` | `NOT TESTED` | `PASS` (CSS media query) | `PASS` (CSS media query) | `PARTIALLY FIXED` |
| 28 | Clean production code (no `console.log`, `TODO`, `lorem`) | `PASS` | `PASS` | `PASS` | `PASS` | `PASS` | `PASS` | `PASS` |
| 29 | Image aspect integrity (no `resizeMode="stretch"`) | `PASS` | `PASS` | `PASS` | `PASS` | `PASS` | `PASS` | `PASS` |
| 30 | Environment isolation & test/build integrity | `PASS` (typecheck) | `PASS` (typecheck) | `PASS` (typecheck) | `PASS` (typecheck) | `PASS` (build) | `PASS` (build) | `PASS` |

---

## Notes on Open Items

- **Item 09 (Dynamic Copyright Year):** Added to Customer `AboutQuickCutView`, Owner Web footer, and Admin Web footer. Staff, Owner Mobile, and Admin Mobile About/footer views remain to be checked on a future pass.
- **Item 19 (`@quickcut.com` placeholders):** Removed fabricated `'customer@quickcut.com'` user fallback in `ProfileScreen.tsx`. Remaining `support@quickcut.com` / `owner@quickcut.com` / `staff@quickcut.com` / `admin@quickcut.com` strings await an official Trimly email domain from the business owner.
- **Item 24 (`RefreshControl`):** Static check found `0` usages in `apps/staff/src` and `apps/owner/mobile/src`; add pull-to-refresh on queue/list views in a follow-up PR.
- **Items 01–04, 15, 25:** Require physical device / Expo Go / browser viewport verification using [TRIMLY_MANUAL_TESTING_GUIDE.md](./TRIMLY_MANUAL_TESTING_GUIDE.md).
