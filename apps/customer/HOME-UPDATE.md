# Trimmly Customer Home

The previous rounded header stopped above a cream page. A separate developer strip interrupted the top edge in Expo Go. A tall appointment card pushed the full-width promotion and service grid further down the page. The carousel gave little indication that there was another card to swipe to.

## What changed

- A single measured gradient runs behind the status area, greeting, search, categories, activity and promotions. It ends in the Customer theme's page colour. Each promotion has a light and dark palette. The transition blends two layers for 460 ms and coalesces rapid changes. Reduced motion keeps the initial palette and disables autoplay.
- The location row and greeting scroll away while the same search input stays pinned. The Home tab remains mounted. The existing floating navigation and safe area determine the list's bottom padding. In the development launcher, Home moves the return control into the greeting area.
- The photo strip puts For You and service filters directly under search. More opens the full local catalogue. It uses active service names already supplied by discovery. English and Tamil text can wrap on compact screens.
- The activity card hides when empty. A live ticket takes priority, and the customer can switch to an upcoming appointment. An appointment opens the My Queue appointment card when it is the only activity. When both are present the appointment action opens History.
- The carousel uses local photos and a branded wallet illustration. It shows up to six destinations based on available data. With multiple banners, cards use 84% of phone width and snap with a preview of the next card. Rotation runs every 5.6 seconds and pauses on interaction, when obscured, offscreen or backgrounded.
- Wallet, rewards, rebooking and favourite shortcuts use existing data. The discovery lists suppress empty and repeated groups. Available now requires a current zero wait, an empty queue and an active barber. Shortest wait excludes missing or stale estimates. Top-rated requires a valid score and positive review count. Approved salon media and logos stay separate from promotional photography.

## Preview evidence

[Light mode](preview/immersive-light.png) · [Dark mode](preview/immersive-dark.png) · [320 px Tamil, 130% text](preview/immersive-tamil.png) · [Six promotional themes](preview/immersive-themes.png)

These Chrome captures use the actual Home components with simulated native controls, a sample location, customer, appointment and wallet, and a 28 px top inset. They cover the upper page. System icons, floating navigation, lower discovery lists and the Expo Go developer control are outside the captures.

The browser harness checked 320, 360, 390, 412 and 430 px widths. The sample location now wraps at 320 px with enlarged Tamil text. All six banner selections produced distinct gradients in both themes and dispatched the expected action identifiers. The harness simulates scroll and animation callbacks. It cannot establish device frame rates or confirm that real accounts complete each flow.

## Files

Paths are relative to the repository root.

| Area                                                      | Files                                                                                                                                                             |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Customer Home integration                                 | `App.js` (Customer developer branch), `apps/customer/App.tsx`, `apps/customer/src/app/RootNavigator.tsx`, `apps/customer/src/screens/Discover/DiscoverScreen.tsx` |
| New components under `apps/customer/src/components/home/` | `HomeChrome.tsx`, `HomeSurface.tsx`, `HomeQuickActions.tsx`                                                                                                       |
| Revised components in the same folder                     | `CustomerHomeHeader.tsx`, `ServiceCategoryGrid.tsx`, `ActiveQueueHomeCard.tsx`, `PromoBannerCarousel.tsx`, `HomeSalonHorizontalCard.tsx`                          |
| Copy, palettes and data selection                         | `apps/customer/src/constants/homeRedesign.ts`, `apps/customer/src/theme/homeSurface.ts`, `apps/customer/src/utils/homeShelves.ts`                                 |
| Regression tests and evidence                             | `apps/customer/homeSurface.test.ts`, this report and the four linked previews                                                                                     |

No app dependencies or remote assets were added. The implementation reuses React Native gradients, Animated, local WebP images, the original Trimmly mark and the app's theme, navigation and INR helpers. The work stayed local. It required no database, authentication, payment, wallet calculation or booking rule changes.

## Local validation

| Check                                                                               | Result                                                                                                                                                                      |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository suite via `npm test`                                                     | 418 passed, 0 failed                                                                                                                                                        |
| `tsx --test apps/customer/homeSurface.test.ts apps/customer/marketplace.test.ts`    | 10 passed, including 5 new tests for gradients, live queues, invalid ratings, repeated groups and service terms                                                             |
| `npm run typecheck:customer`                                                        | Passed                                                                                                                                                                      |
| Prettier on the changed TypeScript files, launcher JSX parse and `git diff --check` | Passed                                                                                                                                                                      |
| ESLint on the changed Customer TypeScript files                                     | 0 errors, 146 warnings. The colour rule flagged 138 literals including the requested gradient palettes. The other 8 concern hook dependencies, unused variables and styles. |
| Offline Expo export                                                                 | Android and iOS bundles and assets exported successfully with local placeholder settings. Each Hermes bundle was 4.4 MB.                                                    |

## Data limits and device checks

The existing discovery response provides stylist names without a reliable popularity ranking. Explore Stylists opens salons with named stylists. A popularity leaderboard is omitted. Rebooking, recent salons and service-based recommendations appear after the customer's completed visits enter the existing History cache. No new background fetch or database subscription was added. With insufficient data, some promotions or lists will be absent.

ADB listed no attached device. The remaining checks require an Android phone or iPhone with the Customer app and appropriate test data.

1. Verify the status bar and safe areas, keyboard, sticky search, category swipes and final card clearance with gesture and button navigation. Switch tabs and return to the same scroll position.
2. Switch System, Light and Dark modes, increase text size and enable reduced motion. Check the transition and scroll frame rate on a budget device.
3. Exercise search, filters, map, notifications, profile, favourites, wallet, appointment and live ticket destinations. Verify foreground resume, manual swipes and auto-rotation.
4. Check slow connections, offline recovery, image failures and stale queue updates. Local tests cover image fallback and unknown waits. Live network recovery remains unverified.
