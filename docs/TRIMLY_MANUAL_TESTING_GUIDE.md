# Trimly Manual Testing Guide (UI/UX Audit Verification)

Run these checks on a real Android/iOS phone (via Expo Go or dev build) and desktop/mobile browsers against **staging (`xqkpasezsdcjezwojpbc`) only**. Never test against production (`wdmnmkhtavqgfgcnxpdd`).

---

## 1. Windows PowerShell Launch Commands

```powershell
# 1. Start the common Expo launcher (Customer, Staff, Owner Mobile, Admin Mobile)
cd "D:\my-first-website\hair cut app"
npm run check:staging
npx expo start

# 2. Preview Owner Web Dashboard (in a second terminal)
npm run build:owner
npm run preview --workspace=@quickcut/owner

# 3. Preview Admin Web Dashboard (in a third terminal)
npm run build:admin
npm run preview --workspace=@quickcut/admin
```

---

## 2. Web Dashboards (Owner & Admin) — Viewport & Behavior Matrix

Test at **320px, 375px, 414px, 768px, 1024px, 1440px, and 1920px** in Chrome DevTools responsive mode:

- [ ] **No Horizontal Scroll:** Scroll vertically on every tab; verify `document.documentElement.scrollWidth <= window.innerWidth` at every breakpoint.
- [ ] **Compact Padding (<640px):** Verify `.owner-main` and `.admin-main` use `16px` padding (not cramped 24–32px).
- [ ] **Dynamic Tab Titles:** Switch across Dashboard/Overview, Live Queue/Activity, Wallet/Accounts, Staff/Shops, Settings, Audit Logs — verify browser tab reads `<Page> | Trimly Owner` or `<Page> | Trimly Admin`.
- [ ] **SEO Protection:** Inspect `<head>` in DevTools Elements tab — confirm `<meta name="robots" content="noindex, nofollow">` and `<meta name="theme-color" content="#3B2118">`.
- [ ] **Clickable Logo:** From a deep tab (e.g., Settings or Audit Logs), click the Trimly logo in the sidebar — confirm it returns to Dashboard/Overview and closes the mobile drawer.
- [ ] **Offline Banner:** Toggle DevTools Network → **Offline** — verify the warning banner immediately appears at the top (`You are offline...`). Restore **Online** — verify it disappears automatically.
- [ ] **Admin Notification Bell:** Verify the SVG bell icon renders cleanly, announces `Notifications` (with pending count if >0) to screen readers, and opens the dropdown cleanly within `calc(100vw - 24px)` on 320px–375px widths.
- [ ] **Footer Copyright:** Scroll to the bottom — verify `© 2026 Trimly Partner. All rights reserved.` / `© 2026 Trimly Admin. All rights reserved.` displays dynamically.
- [ ] **Toast / Notice Dismiss:** Trigger a toast (Owner) or notice banner (Admin) and dismiss via keyboard (`Tab` + `Enter`) confirming focus and `aria-label`.
- [ ] **Error Boundary Recovery:** Temporarily throw an error in a non-production dev session and confirm `WebErrorBoundary` displays the branded Trimly recovery card with **Try Again** and **Reload Page**.

---

## 3. Mobile Apps (Expo Go — Physical Device)

Test on both **small phone (≤360dp width)** and **standard phone (≥411dp width)**:

- [ ] **FullscreenImageViewer (All mobile apps):** Open a salon cover photo full-screen on a narrow device — confirm the image fits inside the screen with no horizontal clipping, and double-tap zoom pans smoothly.
- [ ] **Customer Profile Without Email:** Sign in with a test account lacking an email (or inspect code fallback) — confirm `customer@quickcut.com` never appears; subtitle shows `Personal profile • <CODE>` or `Personal profile`.
- [ ] **Customer About Copyright:** Go to Profile → About Trimly — verify `© 2026 Trimly. All rights reserved.` renders cleanly in both **Light Mode** and **Dark Mode** and **English / Tamil**.
- [ ] **Owner Mobile `HireProfessionalModal`:** Search an already-joined staff member and a pending-invite staff member — confirm `Already Joined` and `Invitation Pending` buttons appear disabled with no tap ripple or crash.
- [ ] **Light / Dark / System Default (Customer):** Switch themes from Settings — confirm circular reveal animation starts from the tapped card, no vertical jump occurs, and Bottom Nav / Map / My Queue Ticket / Profile remain legible.
- [ ] **Safe Area & Keyboard Avoidance:** Test login, signup, search, walk-in form, and modals with keyboard open and gesture navigation bar enabled — confirm primary buttons stay reachable.
- [ ] **Android Hardware Back Button:** Verify back presses unwind modals, sheets, and nested settings routes before exiting.
- [ ] **Slow / Offline Internet:** Enable Airplane Mode or slow 3G — verify error banners and retry buttons appear cleanly with no raw SQL/technical errors.
- [ ] **Reduced Motion:** Turn on Android/iOS *Remove Animations* / *Reduce Motion* and confirm animations degrade gracefully.

---

## 4. Follow-Up Items (Separate Future Tasks)

1. Replace remaining legacy `@quickcut.com` placeholders once the official Trimly support email domain is confirmed.
2. Add `RefreshControl` pull-to-refresh to primary list views in Staff Mobile and Owner Mobile.
3. Review and update `STAGING_PROJECT_REF` metadata warning in `.env.production` manually when convenient.
4. Push unpushed local SQL migrations (`20261227000003`, `20261227000004`) to staging (`xqkpasezsdcjezwojpbc`) when ready to test wallet booking checkout & refunds end-to-end.
