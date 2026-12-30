# Trimmly Customer introduction

[Five-screen overview](preview/intro-overview.png) · [Splash](preview/intro-splash.png) · [Discover](preview/intro-discover.png) · [Queue](preview/intro-live-queue.png) · [Appointment](preview/intro-appointment.png) · [Welcome](preview/intro-welcome.png)

These are Chrome renders of the actual Customer components using simulated native controls, safe areas and reduced motion. They illustrate the design. Native launch artwork, frame pacing, haptics and system UI still need phone testing.

## What customers see

On a new installation the native splash hands off to a chocolate gradient, warm glow and the supplied golden scissors. The reveal runs from 0 to 350 ms, a moving reflection follows through 750 ms, then the Trimmly wordmark rises into place by 1,100 ms. “Your style. Your time.” appears by 1,500 ms. The solid monogram has no separate blades, so the highlight travels over the intact artwork. The React view fades into the ready destination over 170 ms.

Restoration and the local completion check run in parallel. Returning users identified during the first 350 ms see a shorter 620 ms reveal. A late result can finish the full sequence. There is no extra hold timer. Reduced motion shows a static lockup. The splash stays mounted only during initial startup.

| Event                                              | Destination                                                                      |
| -------------------------------------------------- | -------------------------------------------------------------------------------- |
| No session and no completed introduction           | Four stories, starting with Discover                                             |
| Skip or Sign In                                    | Existing login form                                                              |
| Get Started                                        | Existing registration form                                                       |
| Restored session                                   | Existing Customer flow, including location setup where needed                    |
| Logout or completed introduction without a session | Existing login form                                                              |
| Settings → About Trimmly → Replay Introduction     | Full-screen tour with Close and Done, returning to About with the session intact |

The device stores `trimly_customer_onboarding_completed_v1` under `getStorageNamespace('customer')`. Development, staging and production keep separate completion states. Existing authenticated customers bypass the tour and receive the new flag. An installation upgraded from the older per-account system while signed out can see this introduction once. Read failure falls back to login. If local storage cannot save completion, the tour may return on another cold start.

Each story lasts 5.6 seconds while playing. Hold, use Pause, or background the app to pause. Swipe or tap the sides of the story to move. Previous and Next also work manually. The final story waits for an action. Screen readers, reduced motion, enlarged text over 125% and content requiring scrolling disable automatic navigation. The progress line, photography and demonstration cues use the same playback clock. Each transition uses a short gold scissor trail. The current image and one adjacent image are kept together. A local editorial photograph serves as fallback when decoding fails.

Tap the sample ticket to advance it, or choose any of the four sample appointment times. Both are labelled DEMO and use only local component state. They never submit data, access a customer queue or make a booking. Feedback uses the existing preference-aware haptic helper. No sound was added.

## Assets and code

All four 810 × 1440 WebP images were generated specifically for this introduction with OpenAI image generation. They are offline promotional photography and do not identify registered professionals. The four images total 401,940 bytes. All text and controls are rendered in the app.

| File under `assets/onboarding/` | Source                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `onboarding-discover.webp`      | Original generated portrait of a South Indian man with a textured fade                                                   |
| `onboarding-live-queue.webp`    | Original generated barber and customer portrait                                                                          |
| `onboarding-appointment.webp`   | Original generated stylist working on long waves                                                                         |
| `onboarding-welcome.webp`       | Original generated portrait of two happy customers                                                                       |
| `trimly-mark.png`               | Unchanged transparent Golden T scissors salon monogram-2.png supplied by the user                                        |
| `trimly-lockup.png`             | Verify the transparent lockup shows the supplied golden T scissors and both m letters in Trimmly during splash playback. |

The only new dependency is `expo-splash-screen` 58.0.16, matching Expo SDK 58. No changes were made to Home, authentication rules, production environment files, backend schemas, wallets, payments or other applications.

| Area                                 | Files relative to `apps/customer` unless specified                                                                                                                           |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Standalone startup and configuration | `index.js`, `app.json`, `package.json`, repository `package-lock.json`                                                                                                       |
| Splash and route selection           | `src/components/startup/TrimlySplashScreen.tsx`, `src/app/RootNavigator.tsx`, `src/screens/Auth/onboardingStorage.ts`                                                        |
| Existing account flow                | `src/screens/Auth/AuthScreen.tsx`, `src/hooks/useAuthSession.ts`. Notification permission prompting follows authenticated location setup.                                    |
| Tour and replay                      | `src/screens/Auth/CustomerOnboarding.tsx`, new `StoryDemo.tsx`, `storyTiming.ts`, `useStoryClock.ts` in that folder, and `src/screens/Profile/ProfileSettingsSections.tsx`   |
| Tests                                | New `startup.test.ts`, `stories.test.ts` and revised repository `packages/shared/tests/customerAuthExperience.test.ts`                                                       |
| Generated local Android project      | Customer MainActivity, splash theme, colour and resize resources and five splash PNG densities. The Expo plugin configuration is the source for regenerated native projects. |
| Evidence                             | This guide, the six linked PNGs and the six bundled assets listed above                                                                                                      |

## Validation and local PowerShell

The repository suite passed 418 tests. The Customer suite passed 19 tests including 6 startup and 3 story tests. Customer TypeScript and the offline Android and iOS Expo exports passed. Both bundles include all six assets. No app was deployed.

The Android SDK resource compiler (AAPT2 36.0.0) compiled the Customer resources, including the splash logo at all five Android densities. Gradle's `:app:processDebugResources` passed after downloading the missing React Native debug dependency. Gradle reported deprecations for Gradle 10. Targeted ESLint reported 0 errors and 75 warnings across the checked files. Of these, 30 flagged literal colours, 40 flagged styles as unused, 2 flagged unused variables and 3 concerned hook dependencies.

The Chrome harness exercised normal, returning, delayed and reduced-motion starts. Each completed once. Other simulated checks covered hold and release, manual pause, background/resume, progression, final stop, rapid taps, swipe callbacks, local demos, Skip, Sign In, Get Started, replay exit and failed-image fallback. Layout checks used widths of 320, 360, 390, 412 and 430 pixels with enlarged text and simulated insets. These checks use mocked native events and clocks.

Run the local checks from Windows PowerShell.

```powershell
Set-Location -LiteralPath 'D:\my-first-website\hair cut app'
npm.cmd run typecheck:customer
npm.cmd test
.\node_modules\.bin\tsx.cmd --test apps/customer/startup.test.ts apps/customer/stories.test.ts apps/customer/homeSurface.test.ts apps/customer/marketplace.test.ts
```

Launch the Customer app in Expo Go with the repository staging script.

```powershell
Set-Location -LiteralPath 'D:\my-first-website\hair cut app'
npm.cmd run staging:customer
```

Scan the Metro QR code. If a session is already restored, use **Profile → About Trimmly → Replay Introduction**. Restarting Metro or clearing its cache does not reset completion. Use an isolated fresh test install for the true first launch.

To reproduce the local bundle checks in a separate PowerShell window without backend access, use the following commands. The placeholder settings are only for this export process.

```powershell
Set-Location -LiteralPath 'D:\my-first-website\hair cut app\apps\customer'
$env:EXPO_OFFLINE = '1'
$env:EXPO_NO_DOTENV = '1'
$env:CI = '1'
$env:EXPO_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321'
$env:EXPO_PUBLIC_SUPABASE_ANON_KEY = 'local-export-placeholder'
..\..\node_modules\.bin\expo.cmd export --platform android --platform ios --max-workers 1 --output-dir ..\..\.system_generated\intro-export
```

For a native resource check, use the existing Customer Android project with the JDK and Android SDK installed. Gradle may download any missing Android build dependencies.

```powershell
Set-Location -LiteralPath 'D:\my-first-website\hair cut app\apps\customer\android'
$env:NODE_ENV = 'development'
.\gradlew.bat --no-daemon --max-workers=1 :app:processDebugResources
```

## Remaining device checks

- Use a release build to check cold launch, native-to-React handoff and the status-bar area. [Expo's splash documentation](https://docs.expo.dev/versions/latest/sdk/splash-screen/) explains the differences in Expo Go and development builds. A native rebuild is required to pick up plugin changes.
- Test a fresh staging installation, a restored session, logout and restart, and Settings replay on Android and iOS. Confirm the existing permission flow and that replay leaves the account untouched.
- Check offline launch from an installed build, slow session restoration, interrupted gestures, resuming mid-story and OS memory pressure. Verify the transition on budget hardware. No frame rate was measured.
- Check TalkBack and VoiceOver, system motion settings, large text, haptics, Android gesture navigation and display cutouts. Confirm the last button remains reachable when the page scrolls.
