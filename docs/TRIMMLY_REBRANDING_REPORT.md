# Trimmly rebranding report

**Trimmly** · **Your style. Your time.** · **https://trimmly.in**

The local branch remains `feat/quickcut-production-upgrade`. Prior uncommitted edits were included in the starting snapshot. No commit, push, remote database write, deployment, payment, customer message, policy publication or change of project identity was performed. No new project dependency was added.

## Scope and counts

274 files changed including this report. 269 existing files were edited and five added. Four edited files are binary artwork. The inventory below compares content hashes with the working tree immediately before this task, including untracked source files. It excludes ignored dependencies, caches, generated bundles and local environment secrets.

The initial scan found 3,663 case-insensitive occurrences of Trimly or QuickCut, including variants with a space and matches inside technical names. **766 legacy references were removed or corrected** by summing decreases per file. This conservative count includes documentation, comments and tests. It excludes new SQL substitutions that leave the original migration files untouched. The final scan before writing this report counted 2,929 occurrences including 32 net additions in files with increased counts, such as compatibility tests, migration match strings and package imports. Net decrease was 734. These are source occurrences, not a count of distinct screens.

| Area                | Before → after                                                         | Files and evidence                                                                                                                                                                                                    | Status and follow-up                                                                                         |
| ------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Customer mobile     | Trimly → Trimmly                                                       | 75 files under apps/customer including app.json, App.tsx, auth, discovery, booking, settings and account flows. Expo config and customer tests passed.                                                                | 🟡 Updated, requires device testing. Check English copy, large text, drawer and returning sessions.          |
| Staff mobile        | Trimly Staff → Trimmly Staff                                           | 13 files under apps/staff. Config, TypeScript and worker tests passed.                                                                                                                                                | 🟡 Updated, requires device testing. Check ID labels, QR and attendance prompts.                             |
| Owner mobile        | Trimly Partner / Trimly Owner → Trimmly Owner                          | 22 files under apps/owner/mobile. Config, TypeScript and owner wallet tests passed.                                                                                                                                   | 🟡 Updated, requires device testing. Check auth, reports and settlements.                                    |
| Owner dashboard     | Trimly Partner → Trimmly Owner                                         | 17 web files under apps/owner including OwnerWebShell.tsx and OwnerAuthScreen.tsx. Build passed. Offline sign-in fixture displayed correctly.                                                                         | 🔴 Unresolved issue. The normal local build showed the error boundary. See browser details below.            |
| Admin mobile        | Trimly Admin → Trimmly Admin                                           | 18 files under apps/admin/mobile. Expo config, TypeScript, roles and account tests passed.                                                                                                                            | 🟡 Updated, requires device testing. Check restricted screens and report headers.                            |
| Admin dashboard     | Trimly Admin → Trimmly Admin                                           | 18 web files under apps/admin including AdminWebShell.tsx and AdminAuthScreen.tsx. Build and offline sign-in checks passed.                                                                                           | ✅ Updated and verified for sign-in. Authenticated views need staging review.                                |
| Shared components   | Trimly → Trimmly                                                       | 21 shared source files and 15 UI files. constants/brand.ts, config/environment.ts, language.ts, dialogs, reports, errors and accessibility labels. Shared build passed.                                               | ✅ Updated and verified                                                                                      |
| Logo assets         | Trimly lettering → Trimmly                                             | Four customer images listed below. Reused the original m glyph. Verified matching glyph pixels in three PNGs and inspected all four.                                                                                  | ✅ Updated and verified at asset level                                                                       |
| Splash screens      | Trimly → Trimmly                                                       | TrimlySplashScreen.tsx now crops the 2036 × 887 lockup with a 1144-unit lettering window. Native monograms preserved.                                                                                                 | 🟡 Updated, requires device testing on cold and warm launch                                                  |
| Onboarding          | Trimly → Trimmly                                                       | Brand.tsx renders the new 1006 × 320 wordmark with contain sizing. authTheme.ts and splash use shared tagline.                                                                                                        | 🟡 Updated, requires device testing in both themes                                                           |
| Wallet and payments | Trimly Wallet, Cash, Credits and Business Wallet → Trimmly equivalents | language.ts, wallet screens, checkout, payment and receipt components. Razorpay display name uses BRAND_NAME. Wallet and payment tests passed.                                                                        | 🟡 Updated, requires device testing with sandbox payments. Existing ledger entries and references unchanged. |
| Notifications       | Trimly and older generic QuickCut titles → Trimmly                     | notificationCenter.ts, notifications.ts, LiveQueueTracker.tsx and dispatch. Historical wallet formatting requires the exact old title, type and top-up event pattern. Generic titles retain event-specific fallbacks. | ✅ Updated and verified locally. Check remote delivery after approved rollout.                               |
| Edge Functions      | Trimly → Trimmly                                                       | supabase/functions/checkout/index.ts and dispatch/index.ts. Display copy only. Existing job headers, payment identifiers and channel IDs preserved.                                                                   | ⚪ External configuration required. Review and deploy separately.                                            |
| Database            | Old generated copy → Trimmly                                           | New migration and SQL test below. Verified against local PGlite.                                                                                                                                                      | ⚪ External configuration required. No remote migration applied.                                             |
| Email templates     | Legacy provider copy → proposed Trimmly subjects and bodies            | [Unpublished drafts](TRIMMLY_DRAFTS.md) cover nine events. No live mail templates were found in source.                                                                                                               | ⚪ External configuration required. Verify provider templates, mailbox and links.                            |
| Legal policies      | Trimly → Trimmly in editable drafts                                    | shared/src/utils/compliance.ts and TRIMMLY_DRAFTS.md. Compliance tests passed.                                                                                                                                        | ⚪ External configuration required. Obtain review and publish new versions separately.                       |
| Web metadata        | Trimly Partner / Admin → Trimmly Owner / Admin                         | Both index.html files, manifests and runtime titles. Existing favicon, noindex, theme color and deployment URLs retained.                                                                                             | ✅ Updated and verified. Refresh installed PWA metadata during rollout.                                      |
| Documentation       | Trimly / QuickCut → Trimmly                                            | README, active guides, operational and release instructions. Historical evidence retained.                                                                                                                            | ✅ Updated and verified by source scan                                                                       |
| Environment         | Previous displayed names → Trimmly Dev, Beta and production names      | Example-file headings only. No live environment file changes. Config tests cover 12 variants.                                                                                                                         | 🔵 Internal identifier intentionally preserved. Production check reports stale staging metadata.             |

## Identities and compatibility

| Role     | Production    | Staging            | Development       | Android base ID       |
| -------- | ------------- | ------------------ | ----------------- | --------------------- |
| Customer | Trimmly       | Trimmly Beta       | Trimmly Dev       | com.quickcut.customer |
| Staff    | Trimmly Staff | Trimmly Staff Beta | Trimmly Staff Dev | com.quickcut.staff    |
| Owner    | Trimmly Owner | Trimmly Owner Beta | Trimmly Owner Dev | com.quickcut.owner    |
| Admin    | Trimmly Admin | Trimmly Admin Beta | Trimmly Admin Dev | com.quickcut.admin    |

Root launcher display name is Trimmly Dev. Expo still reads each app.json base name before app.config.js adds its existing environment suffix. Static manifests must work before shared TypeScript is built. The consistency test compares their actual evaluated values with the shared configuration.

The retained matches fall into these scan groups. Counts include all references within the indicated file groups.

- **1,808 app and package matches** include @quickcut imports, TrimlyLogo and theme identifiers, filenames, schemes, storage keys, animation IDs, legacy notification detection, delivery routes and staging credentials by reference.
- **84 configuration matches** include workspace metadata, the CI workflow label, lockfile and project configuration. Changing an existing required CI check name can affect repository configuration.
- **202 migration matches** retain original SQL history and exact old strings needed by the forward patch.
- **216 test matches** include historical fixtures, QR compatibility, staging guards and regression assertions.
- **172 documentation and archive matches** include prior reports, literal commands and original evidence.
- **447 other matches** include setup snapshots, recovery SQL, tooling, retained filenames and synthetic test identifiers. Use the numbered migration chain for current schema setup. Do not reapply historical setup snapshots or old corrective scripts over it.

The QR platform value QuickCut, existing QR tokens, QC and TR-ST codes, login identifiers, staging tags, notification channels, auth and settings namespaces, internal export formats, RPCs, permissions, package and bundle identifiers, Expo slugs, EAS IDs, runtime policies, version codes and signing configuration were deliberately retained. No user content, legal record, existing notification, financial entry or audit log was rewritten. The old support mailbox remains the active fallback until verified replacement. Historical text outside recognized system templates can still contain earlier names.

## Verification

| Local command                 | Result                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| npm.cmd test                  | 427 passed, 0 failed, 0 skipped, including the four new brand tests                                                 |
| npm.cmd run typecheck:all     | Passed across shared, UI and all applications. Customer typecheck also rerun after final layout edits.              |
| npm.cmd run build:shared      | Passed                                                                                                              |
| npm.cmd run build:owner       | Passed compilation and Vite build                                                                                   |
| npm.cmd run build:admin       | Passed compilation and Vite build                                                                                   |
| npm.cmd run check:development | Passed                                                                                                              |
| npm.cmd run check:staging     | Passed                                                                                                              |
| npm.cmd run check:production  | Passed with warning about outdated STAGING_PROJECT_REF metadata. The protected environment file was left unchanged. |
| npm.cmd run env:verify-db     | Read-only guard passed. Development target and linked CLI were staging. This does not validate remote data.         |
| git diff --check              | Passed                                                                                                              |

**Browser evidence.** Headless Chrome loaded local bundles with all nonlocal requests blocked. At 320, 390, 768 and 1366 CSS pixels the Admin sign-in and isolated Owner sign-in displayed the correct name with zero document-level horizontal overflow. At 320 px both headings fit. No accounts were used. The ordinary Owner build reported a missing Supabase URL even with Vite fixture variables because the existing client checks for a browser process global. Only the test page received a temporary process.env shim and synthetic loopback configuration. No application auth code changed. Verify the deployed Owner environment separately before release. Device, authenticated dashboard, large-text, payment and push tests remain outstanding.

**Database evidence.** [20261229000001_trimmly_display_copy.sql](../supabase/migrations/20261229000001_trimmly_display_copy.sql) changes 18 display literals across 12 installed functions, seven exact keyed defaults and the future legal brand default. It fails if an expected routine or literal is absent. All 75 migrations ran locally in PGlite and the new migration was rerun. Function identity, owners, grants, security mode, settings and display-only body differences were checked. The [SQL regression](../supabase/tests/trimmly_display_copy.sql) passed. The unrelated finance.sql fixture hit “Amounts locked” in guard_transaction with and without the new migration. Resolve that baseline failure before treating the complete finance fixture as green.

## PowerShell verification and rollout

Run each server in its own PowerShell tab at the repository root. The wrapper loads the chosen environment and checks the target. Use staging accounts only. The commands clear the Metro cache without clearing installed app data.

```powershell
Set-Location -LiteralPath 'D:\my-first-website\hair cut app'
npm.cmd run check:staging
npm.cmd run env:verify-db
npm.cmd run build:shared
npm.cmd test
npm.cmd run typecheck:all
npm.cmd run build:owner
npm.cmd run build:admin
npm.cmd run check:development
npm.cmd run check:production

node scripts/run-with-env.mjs staging npx expo start apps/customer --clear --lan --port 8081
node scripts/run-with-env.mjs staging npx expo start apps/staff --clear --lan --port 8082
node scripts/run-with-env.mjs staging npx expo start apps/admin/mobile --clear --lan --port 8083
node scripts/run-with-env.mjs staging npx expo start apps/owner/mobile --clear --lan --port 8084
node scripts/run-with-env.mjs staging npm run dev:owner:web
node scripts/run-with-env.mjs staging npm run dev:admin:web
node scripts/run-with-env.mjs development npx expo start --clear --lan --port 8085
```

**Native rebuilds.** JS strings and bundled in-app artwork can be checked in Metro. Installed launcher labels, native permission descriptions and embedded native resources require new binaries. Use each established app project and its existing signing credentials. Confirm the resolved identity before requesting a build. The repository has a root eas.json for the launcher. Do not use its identity for the four role apps. Confirm each project’s existing EAS profile mapping and iOS bundle assignment with the release owner first. The following is a manual staging example for an already configured project. Repeat for the other three app directories. Do not create a new EAS project to bypass missing configuration.

```powershell
Set-Location -LiteralPath 'D:\my-first-website\hair cut app\apps\customer'
$env:APP_ENV = 'staging'
$env:EXPO_PUBLIC_APP_ENV = 'staging'
npx expo config --type public | Select-String 'name:|slug:|package:|bundleIdentifier:|scheme:'
# Only after release approval and verification of this app's EAS mapping
npx eas-cli build --profile staging --platform android
npx eas-cli build --profile staging --platform ios
```

Install as an update over the matching prior build. Check logged-in session continuity, saved settings, wallet masking, historical balances, bookings, both light and dark themes, notifications, QR scans, existing links, 320–430 dp layouts and accessibility font scaling. Verify golden monogram alignment on cold boot and the full double-m lockup during onboarding.

## External checklist

1. Confirm DNS ownership, hosting, TLS and redirect behavior for trimmly.in and app, owner, admin, book, join, help, partner and beta subdomains. Verify all eight proposed legal and information paths in PLANNED_URLS before linking them. Keep existing OAuth callbacks and QR routes live.
2. Verify the six PLANNED_EMAILS mailboxes, MX, SPF, DKIM, DMARC, sender approval and reply routing. Preview auth and transactional templates in an isolated mail sink. Only then switch ACTIVE_SUPPORT_EMAIL and separately review stored admin overrides.
3. Review Razorpay merchant display branding and logo through the merchant dashboard. Preserve the registered entity, keys, settlement accounts and webhooks. Keep live payments disabled.
4. Review Supabase Auth sender, OAuth consent screens, push dashboards and external messaging templates. Confirm staging xqkpasezsdcjezwojpbc and protected production wdmnmkhtavqgfgcnxpdd. Resolve the metadata warning through the authorized configuration process. Review the forward SQL and both Edge Functions on staging before separate release approval.
5. Review draft policies, publisher contacts and grievance information. Preserve prior publications and consents. Update store listings, screenshots, website branding and installed PWA metadata only after review.

## Changed file inventory

Paths are relative to the repository. Files include pre-existing local work where applicable.

### Root (8)

```text
.env.development.example
.env.example
.env.production.example
.env.staging.example
App.js
README.md
app.json
package.json
```

### animation-review (7)

```text
animation-review/Gallery.html
animation-review/Play-All.html
animation-review/Trimly.html
animation-review/adapter.jsx
animation-review/gallery.cjs
animation-review/player.jsx
animation-review/shell.html
```

### apps/admin (18)

```text
apps/admin/.env.example
apps/admin/index.html
apps/admin/public/manifest.webmanifest
apps/admin/src/app/AdminWebShell.tsx
apps/admin/src/components/Accounts/AccountManagement.tsx
apps/admin/src/components/Accounts/AccountModals.tsx
apps/admin/src/components/Activity/CustomerDemographicsPanel.tsx
apps/admin/src/components/Audit/AuditLogViewer.tsx
apps/admin/src/components/Settings/Finance.tsx
apps/admin/src/components/Settings/PlatformSettings.tsx
apps/admin/src/components/WebErrorBoundary.tsx
apps/admin/src/components/WebStorageConsentBanner.tsx
apps/admin/src/main.tsx
apps/admin/src/screens/Auth/AdminAuthForm.tsx
apps/admin/src/screens/Auth/AdminAuthScreen.tsx
apps/admin/src/screens/Dashboard/AdminSidebar.tsx
apps/admin/src/screens/Dashboard/Overview.tsx
apps/admin/src/services/adminWebAuthService.ts
```

### apps/admin/mobile (18)

```text
apps/admin/mobile/.env.example
apps/admin/mobile/App.tsx
apps/admin/mobile/app.json
apps/admin/mobile/src/app/RootNavigator.tsx
apps/admin/mobile/src/screens/Accounts/AccountOverviewDetailModal.tsx
apps/admin/mobile/src/screens/Accounts/ProvisionAccountModal.tsx
apps/admin/mobile/src/screens/Accounts/ProvisionReceiptModal.tsx
apps/admin/mobile/src/screens/Auth/AuthScreen.tsx
apps/admin/mobile/src/screens/Dashboard/DashboardScreen.tsx
apps/admin/mobile/src/screens/Fees/FeesOverviewTab.tsx
apps/admin/mobile/src/screens/Fees/FeesPaymentControlsTab.tsx
apps/admin/mobile/src/screens/Fees/FeesSettingsTab.tsx
apps/admin/mobile/src/screens/Fees/FeesSettlementsTab.tsx
apps/admin/mobile/src/screens/Fees/feesUtils.ts
apps/admin/mobile/src/screens/More/CustomerAnalyticsScreen.tsx
apps/admin/mobile/src/screens/More/MoreScreen.tsx
apps/admin/mobile/src/screens/More/SystemHealthScreen.tsx
apps/admin/mobile/src/screens/More/WorkforceControlScreen.tsx
```

### apps/customer (75)

```text
apps/customer/.env.example
apps/customer/App.tsx
apps/customer/HOME-UPDATE.md
apps/customer/INTRODUCTION.md
apps/customer/MARKETPLACE-PREVIEW.html
apps/customer/MY-QUEUE-UPDATE.md
apps/customer/app.json
apps/customer/assets/branding/lockup-dark.webp
apps/customer/assets/branding/wordmark-light.png
apps/customer/assets/branding/wordmark.png
apps/customer/assets/onboarding/trimly-lockup.png
apps/customer/preview/index.html
apps/customer/src/app/AppProviders.tsx
apps/customer/src/app/RootNavigator.tsx
apps/customer/src/components/Brand.tsx
apps/customer/src/components/RazorpayCheckoutModal.tsx
apps/customer/src/components/ShopsMap.tsx
apps/customer/src/components/animations/LiveQueueTracker.tsx
apps/customer/src/components/animations/QueueTicketAnimation.tsx
apps/customer/src/components/animations/ReceiptPrinterAnimation.tsx
apps/customer/src/components/animations/ScissorCutAnimation.tsx
apps/customer/src/components/animations/TrimlyAnimatedLogo.tsx
apps/customer/src/components/animations/WalletCoinAnimation.tsx
apps/customer/src/components/home/HomeQuickActions.tsx
apps/customer/src/components/loading/LoadingAnimationGallery.tsx
apps/customer/src/components/loading/LoadingAnimationManager.ts
apps/customer/src/components/loading/LoadingAnimationRegistry.ts
apps/customer/src/components/loading/LoadingMessages.ts
apps/customer/src/components/loading/TrimlyFullScreenLoader.tsx
apps/customer/src/components/loading/animations/MoreAnimations.tsx
apps/customer/src/components/loading/animations/TrimlyBrandAnimations.tsx
apps/customer/src/components/navigation/AnimatedBottomTabBar.tsx
apps/customer/src/components/navigation/FloatingDrawerExtras.tsx
apps/customer/src/components/navigation/FloatingMenuHeader.tsx
apps/customer/src/components/navigation/FloatingSideMenu.tsx
apps/customer/src/components/navigation/customerMenuConfig.ts
apps/customer/src/components/navigation/customerTabConfig.ts
apps/customer/src/components/refunds/RefundSuccessModal.tsx
apps/customer/src/components/startup/LocationDetectionScreen.tsx
apps/customer/src/components/startup/TrimlySplashScreen.tsx
apps/customer/src/constants/homeRedesign.ts
apps/customer/src/hooks/useCustomerWallet.ts
apps/customer/src/hooks/useShopDetail.ts
apps/customer/src/screens/Auth/AuthFormCard.tsx
apps/customer/src/screens/Auth/AuthMotionPrimitives.tsx
apps/customer/src/screens/Auth/AuthScreen.tsx
apps/customer/src/screens/Auth/authTheme.ts
apps/customer/src/screens/Favourites/FavouritesScreen.tsx
apps/customer/src/screens/History/Payments.tsx
apps/customer/src/screens/History/RatingBottomSheet.tsx
apps/customer/src/screens/LiveQueue/LiveQueueScreen.tsx
apps/customer/src/screens/LiveQueue/LiveTicketHero.tsx
apps/customer/src/screens/LiveQueue/QrCheckinModal.tsx
apps/customer/src/screens/LiveQueue/QueueAppointments.tsx
apps/customer/src/screens/LiveQueue/QueueCompletion.tsx
apps/customer/src/screens/LiveQueue/QueueDetails.tsx
apps/customer/src/screens/Notifications/NotificationCard.tsx
apps/customer/src/screens/Profile/PrivacyLegalView.tsx
apps/customer/src/screens/Profile/ProfileScreen.tsx
apps/customer/src/screens/Profile/ProfileSettingsSections.tsx
apps/customer/src/screens/Profile/SettingsInfoModals.tsx
apps/customer/src/screens/ShopDetail/CheckoutPriceBreakdown.tsx
apps/customer/src/screens/ShopDetail/ShopAnalysisSection.tsx
apps/customer/src/screens/ShopDetail/ShopBarbersQueueSection.tsx
apps/customer/src/screens/ShopDetail/WalletCheckoutCard.tsx
apps/customer/src/screens/Wallet/AddMoneyModal.tsx
apps/customer/src/screens/Wallet/GiftCardsModal.tsx
apps/customer/src/screens/Wallet/TransactionDetailModal.tsx
apps/customer/src/screens/Wallet/WalletScreen.tsx
apps/customer/src/services/notifications.ts
apps/customer/src/services/walletService.ts
apps/customer/src/utils/historyUi.ts
apps/customer/src/utils/notificationCenter.ts
apps/customer/src/utils/settingsUi.ts
apps/customer/startup.test.ts
```

### apps/owner (17)

```text
apps/owner/.env.example
apps/owner/index.html
apps/owner/public/manifest.webmanifest
apps/owner/src/app/OwnerWebShell.tsx
apps/owner/src/components/Staff/StaffInviteCard.tsx
apps/owner/src/components/Staff/StaffModals.tsx
apps/owner/src/components/WebErrorBoundary.tsx
apps/owner/src/components/WebStorageConsentBanner.tsx
apps/owner/src/main.tsx
apps/owner/src/screens/Auth/ForgotPasswordModal.tsx
apps/owner/src/screens/Auth/OwnerAuthFormFields.tsx
apps/owner/src/screens/Auth/OwnerAuthScreen.tsx
apps/owner/src/screens/Dashboard/OwnerWalletWebTab.tsx
apps/owner/src/screens/Dashboard/ShopSettingsTab.tsx
apps/owner/src/screens/Dashboard/SidebarNav.tsx
apps/owner/src/screens/Dashboard/TopHeaderBar.tsx
apps/owner/src/utils/finance.ts
```

### apps/owner/mobile (22)

```text
apps/owner/mobile/.env.example
apps/owner/mobile/App.tsx
apps/owner/mobile/app.json
apps/owner/mobile/src/app/RootNavigator.tsx
apps/owner/mobile/src/components/AddStaffOptionsSheet.tsx
apps/owner/mobile/src/components/GenerateJoiningCodeSheet.tsx
apps/owner/mobile/src/components/LocationAttendanceModal.tsx
apps/owner/mobile/src/components/RemoveStaffModal.tsx
apps/owner/mobile/src/components/SalonLogoManager.tsx
apps/owner/mobile/src/components/StaffAccountModal.tsx
apps/owner/mobile/src/components/StaffCredentialsReceiptModal.tsx
apps/owner/mobile/src/components/SwitchCodesCard.tsx
apps/owner/mobile/src/hooks/useOwnerApp.ts
apps/owner/mobile/src/screens/Auth/AuthScreen.tsx
apps/owner/mobile/src/screens/Onboarding/FirstShopScreen.tsx
apps/owner/mobile/src/screens/Profile/ProfileScreen.tsx
apps/owner/mobile/src/screens/Reports/SalonPerformanceModal.tsx
apps/owner/mobile/src/screens/Staff/HireProfessionalModal.tsx
apps/owner/mobile/src/screens/Staff/StaffScreen.tsx
apps/owner/mobile/src/screens/Staff/WorkerProfileTabs.tsx
apps/owner/mobile/src/screens/Wallet/OwnerWalletScreen.tsx
apps/owner/mobile/src/services/workerProfileService.ts
```

### apps/staff (13)

```text
apps/staff/.env.example
apps/staff/App.tsx
apps/staff/app.json
apps/staff/src/app/RootNavigator.tsx
apps/staff/src/components/StaffJoiningRequestsSheet.tsx
apps/staff/src/components/StaffQRScannerModal.tsx
apps/staff/src/components/WorkplaceVerificationCard.tsx
apps/staff/src/hooks/useStaffQueue.ts
apps/staff/src/screens/Auth/StaffAuthScreen.tsx
apps/staff/src/screens/Performance/MyPerformanceScreen.tsx
apps/staff/src/screens/Profile/ProfilePersonalSection.tsx
apps/staff/src/screens/Profile/ProfileScreen.tsx
apps/staff/src/screens/Unassigned/JoinShopEmptyScreen.tsx
```

### docs (24)

```text
docs/APPOINTMENT_SYSTEM.md
docs/ARCHITECTURE.md
docs/BUSINESS_RULES.md
docs/DATABASE.md
docs/DATABASE_MIGRATION_GUIDE.md
docs/DATABASE_UPDATE_GUIDE.md
docs/DEVELOPMENT_PLAN.md
docs/ENVIRONMENT_SETUP.md
docs/MAP_SETUP.md
docs/MULTI_SERVICE_BOOKING.md
docs/PAYMENT_SETUP.md
docs/PRIVACY_LOCATION_ATTENDANCE.md
docs/PRODUCTION_GUIDE.md
docs/RELEASE_CHECKLIST.md
docs/ROLLBACK_GUIDE.md
docs/SALON_DATABASE_MIGRATIONS.md
docs/SALON_UPGRADE_PLAN.md
docs/SERVICE_CATEGORIES.md
docs/STAGING_GUIDE.md
docs/STYLIST_ASSIGNMENT.md
docs/TESTING_CHECKLIST.md
docs/TRIMLY_MANUAL_TESTING_GUIDE.md
docs/TRIMMLY_DRAFTS.md
docs/TRIMMLY_REBRANDING_REPORT.md
```

### packages/shared (42)

```text
packages/shared/src/config/environment.ts
packages/shared/src/constants/brand.ts
packages/shared/src/constants/config.ts
packages/shared/src/supabase/client.ts
packages/shared/src/theme/index.ts
packages/shared/src/utils/adminGenderAnalytics.ts
packages/shared/src/utils/billable.ts
packages/shared/src/utils/compliance.ts
packages/shared/src/utils/convenienceFee.ts
packages/shared/src/utils/dualPayments.ts
packages/shared/src/utils/errors.ts
packages/shared/src/utils/language.ts
packages/shared/src/utils/refundPolicy.ts
packages/shared/src/utils/systemHealth.ts
packages/shared/src/utils/testingAndRelease.ts
packages/shared/src/utils/trustAndRewards.ts
packages/shared/src/utils/uxFormatting.ts
packages/shared/src/utils/validation.ts
packages/shared/src/utils/wallet.ts
packages/shared/src/utils/workerProfiles.ts
packages/shared/src/utils/workforceAttendance.ts
packages/shared/tests/brandConsistency.test.ts
packages/shared/tests/currencyFormatting.test.ts
packages/shared/tests/customerAnimations.test.ts
packages/shared/tests/customerAuthExperience.test.ts
packages/shared/tests/customerDynamicLoading.test.ts
packages/shared/tests/customerNotifications.test.ts
packages/shared/tests/customerSalonDetail.test.ts
packages/shared/tests/customerSettingsRedesign.test.ts
packages/shared/tests/dualPayments.test.ts
packages/shared/tests/environments.test.ts
packages/shared/tests/floatingSideMenu.test.ts
packages/shared/tests/ownerWallet.test.ts
packages/shared/tests/popupSystem.test.ts
packages/shared/tests/profilePhoto.test.ts
packages/shared/tests/salonLogo.test.ts
packages/shared/tests/systemHealth.test.ts
packages/shared/tests/trustAndRewards.test.ts
packages/shared/tests/wallet.test.ts
packages/shared/tests/walletBookingCheckout.test.ts
packages/shared/tests/walletRefunds.test.ts
packages/shared/tests/workerProfiles.test.ts
```

### packages/ui (15)

```text
packages/ui/docs/THEME.md
packages/ui/src/components/EnvironmentBadge.tsx
packages/ui/src/components/RevenueCard.tsx
packages/ui/src/components/SalonCoverPhoto.tsx
packages/ui/src/components/TrimlyLogo.tsx
packages/ui/src/components/popups/PopupPreviewGallery.tsx
packages/ui/src/components/popups/TrimlyDialog.tsx
packages/ui/src/components/popups/TrimlyPopupProvider.tsx
packages/ui/src/components/popups/TrimlySheets.tsx
packages/ui/src/components/ux/PasswordRequirements.tsx
packages/ui/src/dev/ThemeGallery.tsx
packages/ui/src/motion/MicroInteractionPlayground.tsx
packages/ui/src/motion/motionConfig.ts
packages/ui/src/utils/supabaseStorage.ts
packages/ui/src/utils/systemHealthClient.ts
```

### scripts (9)

```text
scripts/check-env.mjs
scripts/create-metro-config.js
scripts/dev-all.js
scripts/generate-trimly-brand-assets.ps1
scripts/generate_assets.js
scripts/lib/staging-seed-core.mjs
scripts/razorpay-tools.mjs
scripts/seed-staging.mjs
scripts/setup-razorpay-staging.ps1
```

### supabase (6)

```text
supabase/functions/checkout/index.ts
supabase/functions/dispatch/index.ts
supabase/migrations/20261229000001_trimmly_display_copy.sql
supabase/production/README.md
supabase/staging/README.md
supabase/tests/trimmly_display_copy.sql
```
