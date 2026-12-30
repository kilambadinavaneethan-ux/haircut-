# Customer marketplace upgrade

Baseline 39e03a3. The existing customer app has five state-driven tab destinations and modal routes. RootNavigator owns routing, active visits and preference state. AppProviders supplies the customer palettes, animation queue, safe areas and smart navigation. Supabase session storage is namespaced. The app has approved salon media, optional shop services, local profile images and sparse stylist records. The initial asset set is dominated by duplicate brand PNGs. The existing loading registry, appointment rules, auth consent, server checks and notification gestures are reusable.

## Screen audit and implementation plan

1. Inventory customer screens, overlays, service hooks, approved images and shared UI. Keep all business actions in place.
2. Replace customer-only brand outputs, palette and fixed surfaces. Preserve the shared themes for other applications. Keep native system fonts for Tamil fallback.
3. Package editorial photography as local assets. Separate decorative photos from server identities. Use a brand fallback on unavailable records.
4. Discover has a tall fixed header, text panels and icons. Add greeting collapse, search prompts, service photography, targeted campaigns and nonempty shelves.
5. Results, favourites, map and shop details repeat plain media areas. Use approved covers with fallback, gallery, service thumbnails, sharing and consistent hearts. Keep current map and booking hooks.
6. Startup, login, registration and onboarding have repeated brown surfaces. Reuse consent and form behavior, introduce a photography-led opening and paged first-use tour. Keep location permissions native.
7. Live queue, check-in, appointment selection, history and visit details need clearer hierarchy, actual visit context, status and actions. Preserve attendance and cancellation constraints.
8. Wallet and checkout need private amounts, receipt legibility and consistent confirmation feedback. Keep verified-payment gating.
9. Profile, privacy, settings, drawer and notification center need cohesive identity, wallet access, activity shortcuts and swipe clarity.
10. Add a bilingual editorial lookbook with local device saves, sharing and service matching. No schema changes.
11. Review success transitions, motion settings, tab and press feedback.
12. Verify brand assets, screen integrations, tests, types and offline Android bundling. Native OS and physical performance require separate checks.

## Implementation record

[Sign-in and Home design mockups](MARKETPLACE-PREVIEW.html) · [Before and after Home](preview/index.html) · [Hairstyle preview](preview/gallery.png) · [Modified files](MARKETPLACE-FILES.txt)

| Area                                 | Working copy                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Launch and identity                  | Customer-specific icon, adaptive foreground, notification silhouette, splash, loading and confirmation marks. Local Android generated launch resources updated at five densities. Existing native resources backed up under .system_generated/android-res-original. Expo app IDs and environment routing unchanged.                |
| Appearance                           | Light, system and dark palettes, warmer surface and text colors, high contrast success text and native English/Tamil font fallback.                                                                                                                                                                                                |
| Authentication                       | Photo hero, lockup, rounded form, existing authentication and consent. Intro runs while the session resolves. Three photographic pages use the per-customer onboarding completion flag.                                                                                                                                            |
| Home                                 | Collapsing local-time greeting, search suggestions, notification badge, current booking, five conditional campaigns, photo grid, real category catalog, nearby and fastest listings, favourites, offers and lookbook. Completed visits already loaded by History feed recent and matching-service sections without a second query. |
| Salons and map                       | Search, gallery, directions, service tiles, favourites, branded fallback, conditional professional avatars and actual shop details. Existing map provider, tile fallback and booking checks retained. Legacy gallery entries are scoped to the salon cover storage path and exclude the pending cover.                             |
| Ticket and history                   | Branded ticket and visit media, queue information, progress cues, visit detail and responsive appointment choices. Existing service completion, QR check-in and cancellations remain server controlled.                                                                                                                            |
| Money                                | Hide and show amounts, activity layout, checkout formatting, customer watermark and stricter verification of top-up IDs, replay status and integer balances. No pricing or settlement changes.                                                                                                                                     |
| Profile, drawer, settings and alerts | Profile shortcuts, wallet context, updated identity, notifications and empty state. Retained existing themed popup provider, native permission dialogs, display preferences and legal flows.                                                                                                                                       |
| Lookbook                             | 11 editorial looks, English/Tamil labels, masonry gallery, modal detail, tap to zoom, pan, saved filter and share through Expo. A salon action appears only for matching active service names and opens normal service selection. Device saves use separate customer keys.                                                         |

## Asset sources and use

The supplied Golden T scissors salon monogram-2.png and Refined Trimly Golden Scissors Logo-1.png are customer-provided branding. The app icon and dark reference lockup use resized source artwork. Image generation produced the transparent foreground and lockup derivatives from those two references. Minor contour and color differences are possible. Compare them to the supplied artwork before final brand approval. The app-local outputs sit in assets and assets/branding. A future repository-wide brand generation run should exclude these customer overrides.

The 18 campaign photos in assets/editorial were generated for this project using OpenAI image generation. Two contact sheets yielded 408 × 408 WebP files totaling 499,788 bytes. No third-party stock downloads, models presented as real registered providers, or new font licenses. These are promotional references only. Keep imagery out of venue records, real profiles, reviews and identity badges. Supplied logo rights remain with their respective owner. High magnification is limited by source resolution.

- Hair and beauty campaigns use crop, facial, colour, layer, bridal, beard and spa.
- Welcome and first-use screens reuse barber, crop and stylist.
- Lookbook also uses low, mid, high, classic, french, curly and braid.
- Tools and salon are general editorial art. Reuse is intentional to limit download size.

## Verification

- 418 repository tests passed. Customer typecheck passed. Five more checks passed with the command below. They exercise saved state, service matching, completed visit recommendations, photo size and failed image recovery.
- ESLint across changed TypeScript files reported zero errors and 660 warnings, including color literals. Git whitespace checks passed.
- Offline Android Expo export succeeded with synthetic loopback configuration, 1,126 modules, 28 assets and a 4.4 MB Hermes bundle. Metro reported 51.3 seconds for bundling on the final run. This is a build measurement. No APK, store release, runtime FPS or memory claim.
- Chrome simulations of the Home carousel and categories reported zero document overflow at 320 and 390 pixels in English and 360 and 390 in Tamil, the latter with doubled text. All five actions reached their callback. The lookbook browser harness checked all 11 photos, zoom toggles, save, mock share callback, salon matching, navigation and account isolation. Browser adapters approximate native layout and gesture behavior. Auth and full Home theme previews are design mockups.

```powershell
npm.cmd test
npm.cmd run typecheck:customer
node_modules\.bin\tsx.cmd --test apps/customer/marketplace.test.ts
```

## Before release

1. Rebuild the customer native binary for expo-sharing. Check Android cold start, adaptive masks and notification silhouette. Test the OS share sheet with WebP on Android and iOS.
2. Run real-device QA with narrow and tall displays, gesture and button navigation, large Tamil text, keyboard, screen reader, reduced motion and system theme changes. Verify offline image fallback, map tiles and map permissions, interrupted uploads and notification gestures.
3. Confirm session restore, live estimate changes, appointment expiry and payment callbacks using isolated test accounts. No remote migrations, real payments or production verification were performed. Profile UI, favourite syncing and notifications still rely on their existing backend contracts.
4. Profile release builds on a budget handset for launch, frames, decoded-image memory, battery and tab switches. Test high magnification and request higher-resolution editorial originals if needed.

## Deferred data integrations

No popularity, booking or discount data was invented. A professional leaderboard needs an approved aggregate, minimum sample size and a privacy-reviewed projection of public avatar URLs. Additional photos require an approved gallery contract. For cross-device saved looks, define a versioned style catalog and customer-owned save records with explicit access controls and deletion behavior. For exact service matching across languages, map catalog IDs to salon service IDs and revalidate availability in the existing booking flow. Keep those remote additions separate until authorized and tested. The current release uses name matching, existing fields and local saves.
