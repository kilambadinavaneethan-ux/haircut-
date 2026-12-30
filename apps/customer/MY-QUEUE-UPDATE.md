# Trimmly Customer · My Queue

## Audit and design

The original screen placed ticket number, people ahead and wait in a single compact row. It showed only the first appointment, used a full-screen pass and depended on a global completion overlay. The active ticket and shop hooks both refreshed the customer record on an interval. Channel state was unavailable to the header.

The updated layout takes the time-first hierarchy, eight-point spacing and type scale from the reference around 6–12 seconds. From the final composition around 18–24 seconds it uses a full-width photograph with a dark veil, translucent surfaces and a change in ambient colour. The visual language is Trimmly’s. The hero uses 52–64 point tabular figures, a 26 point unit and a time anchored to the successful estimate. The scene transitions over 640 ms. A system font and tinted surfaces keep the screen independent of external font and blur packages.

- The source model does not identify which photographs are interiors. The backdrop uses an eligible salon gallery image when available, then an approved cover, then the existing Trimmly campaign image with attribution. A gradient remains if images fail. Salon and stylist avatars use real URLs or a fallback.
- The app keeps the last successful snapshot on refresh errors, displays the sync state and offers retry. A healthy customer channel and active shop channel are required for Live on a ticket. The wait RPC still provides the estimate. Customer records refresh on notification, reconnect, foreground and manual refresh, with fallback polling for errors, disconnected channels or pending payments. A waiting ticket retains its existing 30-second wait refresh when enabled. Standalone payment changes depend on a subsequent record refresh where the backend does not publish payment events.
- QR generation, validation, cancellation and payment rules remain in place. Appointment passes use the existing window cutoff. Queue passes have no separate minute-based lifetime in the supplied model. Cancellation shows the available payment breakdown and policy terms. No predicted refund amount is invented.
- The completion cut uses the persisted event key shared by the existing global animation. History is the entry point for eligible reviews and receipts. Book Again opens the salon. The empty appointment action opens discovery filtered for salons that take appointments.
- No new app assets or dependencies. The page uses the existing monogram, editorial salon photo, Ionicons, React Native Animated and existing gradient support. The preview PNGs below are review artifacts only.

## Files

Under `apps/customer/src/screens/LiveQueue`

| File                     | Responsibility                                                                   |
| ------------------------ | -------------------------------------------------------------------------------- |
| LiveQueueScreen.tsx      | Screen states, safe areas, scrolling, pass eligibility, navigation and actions   |
| LiveTicketHero.tsx       | Estimate, ticket, salon identity and distance                                    |
| QueueKit.tsx             | Background, glass surfaces, buttons, header, initial skeleton                    |
| queuePresentation.ts     | Ambient palette, wait labels, photo selection, sync and appointment presentation |
| QueueProgressTracker.tsx | Five stages with accessible progress and compact layout                          |
| QueueDetails.tsx         | ServiceCard, payment details and LeaveSheet                                      |
| QrCheckinModal.tsx       | Branded pass sheet and expiry checks                                             |
| QueueAppointments.tsx    | Upcoming appointment carousel and selected appointment details                   |
| QueueCompletion.tsx      | One-time scissors animation and separate exceptional status displays             |

Supporting changes under `apps/customer/src` are in `app/RootNavigator.tsx`, `hooks/useActiveTicket.ts`, `hooks/useLiveQueue.ts` and `services/queueService.ts`. These connect My Queue to existing navigation, booking records and subscriptions. Other tabs retain the nearest appointment and global completion path. Tests are in `packages/shared/tests/customerMyQueueRedesign.test.ts` and `packages/shared/tests/customerAnimatedTabBar.test.ts`.

## Preview evidence

[Light](preview/queue-light.png) · [Dark](preview/queue-dark.png) · [320 wide with 140% text](preview/queue-compact.png) · [Completion animation](preview/queue-completion.png)

The previews are browser renders of the queue components using sample data and a React Native layout adapter. They omit the native tab shell. The animated PNG samples the cut timeline at 50 ms intervals and loops for review. On the phone it plays once for a newly confirmed completion. These renders do not establish native timing, QR scan quality or device performance.

## Validation

All 423 repository tests and 19 additional customer tests passed. Customer TypeScript and the offline Expo Android export passed. The Android Hermes bundle was 4.5 MB. ESLint reported 0 errors and 93 warnings across the inspected customer files, including 84 colour literal warnings. No migrations, remote deployments, production data access or Git pushes were performed.

The automated checks cover server wait labels and unavailable estimates, progress states, terminal outcomes, QR eligibility, appointment windows, time zones, gallery filtering, channel precedence and completion guard wiring. Browser fixtures covered waiting, next, called, checked in, in service, offline, completion, empty and multiple appointments.

## PowerShell

From the repository root, use the existing staging target for device checks.

```powershell
Set-Location -LiteralPath 'D:\my-first-website\hair cut app'
npm.cmd run typecheck:customer
npm.cmd test
node_modules\.bin\tsx.cmd --test apps/customer/homeSurface.test.ts apps/customer/marketplace.test.ts apps/customer/startup.test.ts apps/customer/stories.test.ts
npm.cmd run staging:customer
```

To reproduce the Android bundle in a separate PowerShell session

```powershell
Set-Location -LiteralPath 'D:\my-first-website\hair cut app\apps\customer'
$env:EXPO_OFFLINE='1'
..\..\node_modules\.bin\expo.cmd export --platform android --output-dir ../../.system_generated/queue-review-android --max-workers 2
```

## Remaining device checks

ADB listed no connected device. On a staging Android phone and iPhone, verify safe areas, short screens, large type, both themes, reduced motion and scrolling above the floating tabs. Use staging records to check no queue, one and multiple appointments, salon and stylist image failures, a long name and a large amount. Confirm stage changes from a second client, QR scanning and expiry, payment refresh, cancellation and no-show. Test loss and recovery of connectivity, rapid tab changes, background restoration, one-time completion after reopening, and the review and receipt paths. Measure dropped frames and memory on a budget Android release build before making a frame-rate claim.
