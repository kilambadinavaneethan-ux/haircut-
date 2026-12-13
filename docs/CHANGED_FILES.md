# Changed Files Since Commit e1ce551

Branch: `feat/quickcut-production-upgrade` (base commit `e73c025`, prior branch checkpoint `e1ce551`).

## Added Files

- `apps/customer/src/screens/Home/HomeScreen.tsx`
- `apps/owner/src/components/Shop/ShopHolidaysPanel.tsx`
- `docs/BASELINE_REPORT.md`
- `docs/MAP_SETUP.md`
- `docs/NOTIFICATION_SETUP.md`
- `packages/shared/src/utils/convenienceFee.ts`
- `packages/shared/src/utils/reports.ts`
- `packages/shared/tests/financial.test.ts`
- `packages/ui/src/components/LoadingSkeleton.tsx`
- `packages/ui/src/components/RevenueCard.tsx`
- `packages/ui/src/components/SettlementCard.tsx`
- `supabase/migrations/20261213000001_queue_enum_states.sql`
- `supabase/migrations/20261213000002_complete_platform_upgrade.sql`
- `supabase/migrations/20261213000003_qa_fixes_and_moderation.sql`
- `supabase/migrations/20261213000004_remove_tamil_flag_and_parity.sql`

## Removed Orphaned Legacy Commission Files

- `apps/admin/mobile/src/hooks/useAdminFees.ts`
- `apps/admin/mobile/src/screens/Fees/AdjustFeeModal.tsx`
- `apps/admin/mobile/src/screens/Fees/CommissionEditorCard.tsx`
- `apps/admin/mobile/src/screens/Fees/StatementsSectionCard.tsx`
- `apps/admin/mobile/src/services/adminFeesService.ts`

## Modified Files

- `.github/workflows/ci.yml`
- `package.json`
- `scripts/check-database.mjs`
- `docs/BUSINESS_RULES.md`, `docs/CHANGED_FILES.md`, `docs/CHANGELOG.md`, `docs/DATABASE_MIGRATIONS.md`, `docs/DEVELOPMENT_PLAN.md`, `docs/IMPLEMENTATION_STATUS.md`, `docs/LOCAL_ANDROID_BUILD.md`, `docs/TESTING.md`
- `packages/shared/src/index.ts`, `packages/shared/src/constants/config.ts`, `packages/shared/src/types/database.ts`, `packages/shared/src/types/upgrade.ts`, `packages/shared/src/utils/language.ts`, `packages/shared/src/utils/waitTime.ts`, `packages/shared/tests/payment.test.ts`, `packages/shared/tests/quickcut.test.ts`
- `packages/ui/src/components/Chip.tsx`, `packages/ui/src/components/DisplaySettings.tsx`, `packages/ui/src/components/EmptyState.tsx`, `packages/ui/src/components/ErrorBanner.tsx`, `packages/ui/src/components/SectionCard.tsx`, `packages/ui/src/components/StatusPill.tsx`, `packages/ui/src/components/WalkinCustomerModal.tsx`, `packages/ui/src/components/index.ts`, `packages/ui/src/theme/ThemeProvider.tsx`
- `supabase/functions/checkout/index.ts`, `supabase/functions/dispatch/index.ts`, `supabase/setup_all.sql`, `supabase/tests/finance.sql`
- `apps/customer/`: `app.json`, `src/app/RootNavigator.tsx`, `src/components/ShopCard.tsx`, `src/constants/customer.ts`, `src/hooks/useLiveQueue.ts`, `src/hooks/useShopDetail.ts`, `src/hooks/useShopsDiscovery.ts`, `src/screens/Auth/AuthFormCard.tsx`, `src/screens/Auth/AuthScreen.tsx`, `src/screens/History/Payments.tsx`, `src/screens/History/Review.tsx`, `src/screens/LiveQueue/LiveQueueScreen.tsx`, `src/screens/LiveQueue/LiveTicketHero.tsx`, `src/screens/Profile/ProfileScreen.tsx`, `src/screens/Profile/SettingsInfoModals.tsx`, `src/screens/ShopDetail/ShopReviews.tsx`, `src/services/notifications.ts`, `src/services/queueService.ts`, `src/services/shopsService.ts`, `src/utils/geo.ts`
- `apps/staff/`: `app.json`, `src/app/RootNavigator.tsx`, `src/components/QueueItemCard.tsx`, `src/components/StaffQRScannerModal.tsx`, `src/constants/staff.ts`, `src/hooks/useStaffQueue.ts`, `src/screens/Home/HomeScreen.tsx`, `src/screens/Profile/ProfileScreen.tsx`, `src/services/staffQueueService.ts`
- `apps/owner/`: `vite.config.ts`, `src/index.css`, `src/app/OwnerWebShell.tsx`, `src/hooks/useOwnerWebDashboard.ts`, `src/screens/Dashboard/FinancePanel.tsx`, `src/screens/Dashboard/OverviewTab.tsx`, `src/screens/Dashboard/QueueMonitorTab.tsx`, `src/screens/Dashboard/ShopSettingsTab.tsx`, `src/services/ownerWebDataService.ts`, `src/services/ownerWebShopService.ts`, `src/utils/finance.ts`, `src/utils/report.ts`
- `apps/owner/mobile/`: `app.json`, `src/components/EditShopModal.tsx`, `src/hooks/useOwnerApp.ts`, `src/screens/Home/FinanceCard.tsx`, `src/screens/Home/HomeRevenueCard.tsx`, `src/services/ownerDataService.ts`, `src/services/ownerShopService.ts`
- `apps/admin/`: `governance.ts`, `vite.config.ts`, `src/components/Accounts/AccountAccess.tsx`, `src/components/Settings/Finance.tsx`, `src/components/Settings/PlatformSettings.tsx`, `src/components/Shops/ShopManagement.tsx`, `src/components/Tickets/TicketsAndDisputes.tsx`, `src/hooks/useAdminWebDashboard.ts`, `src/screens/Dashboard/AdminSidebar.tsx`, `src/screens/Dashboard/Overview.tsx`, `src/utils/anomalyDetector.ts`
- `apps/admin/mobile/`: `app.json`, `src/screens/Accounts/AccountAccess.tsx`, `src/screens/Fees/FeesScreen.tsx`, `src/screens/Shops/ShopCard.tsx`, `src/screens/Shops/ShopsScreen.tsx`
