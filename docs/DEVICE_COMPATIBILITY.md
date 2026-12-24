# Device compatibility checks

Use these checks when changing navigation, forms, grids or screen spacing. Record the build, device, OS or browser, window size, text setting, language and outcome for each manual run. Leave untested cases open.

## Automated checks

From the repository root with project dependencies installed, run the layout tests in PowerShell.

```powershell
npx.cmd tsx --test packages/shared/tests/responsive.test.ts
```

The tests exercise usable width boundaries, grid capacity, tab spacing and QR guide size. The calculations cover font scales of 100%, 130%, 150% and 200%. Native rendering and keyboard behavior require separate checks.

For the dashboard fixture, install the isolated browser driver once and use an installed Chrome browser.

```powershell
npm.cmd install --prefix .system_generated --no-audit --no-fund --ignore-scripts playwright-core@1.56.1
node scripts/check-responsive.mjs
```

Set `$env:LAYOUT_BROWSER = 'msedge'` before running to use installed Edge. Set `$env:LAYOUT_CAPTURE = '1'` to save narrow screenshots in `.system_generated`. The script builds in memory, supplies synthetic dashboard data and blocks external page requests. It checks owner sign-in, overview, queue and services plus admin sign-in, overview and accounts. It detects blank views, overflow, selected off-screen controls, unusually tall badges or header buttons and the drawer breakpoint. It also exercises opening the drawer and pressing Escape on narrow overview screens.

| Window group   | Width × height                                        |
| -------------- | ----------------------------------------------------- |
| Short phones   | 320 × 568, 360 × 640                                  |
| Other phones   | 360 × 800, 375 × 812, 390 × 844, 412 × 915, 430 × 932 |
| Larger windows | 600 × 960, 768 × 1024, 1024 × 1366, 1366 × 768        |

## Manual release checklist

Use test accounts and sandbox payment data. Run native checks on Android and iOS. Include real devices for camera, cutout and keyboard behavior.

- [ ] Check a small Android phone with three-button navigation and a taller Android phone with gestures. Check a short iPhone and one with a cutout and home indicator. Confirm the first and last actions remain reachable.
- [ ] On a tablet and foldable, resize or enter split screen while a form contains unsaved text. Confirm the grid adapts and the field values remain. Check rotation where supported.
- [ ] Repeat critical flows at default and largest available text sizes, targeting 130%, 150% and 200% where available. Check English and Tamil, light and dark themes, long names, large amounts and empty lists.
- [ ] On each mobile app, select the last tab and return to the first. Scroll to the last list item and check that it clears the bar. Verify controls are easy to tap independently.
- [ ] Focus the lowest field in a form. Trigger a validation error with the keyboard open. Scroll to submit and dismiss the sheet using its handle. Verify no field or error is obscured.
- [ ] **Customer** Switch between map and list, select a shop, check the carousel against map controls, open favourites and history, and cancel a sandbox checkout.
- [ ] **Staff** Check attendance, a walk-in, queue actions and the serving card. Allow the camera and scan a test QR code. Deny access and complete manual entry.
- [ ] **Owner and admin mobile** Review summary tiles, filters, record details and editing sheets. Verify each action remains visible with long labels.
- [ ] **Both web dashboards** Test Safari on iOS and Chrome on Android. Resize through 639/640 and 1023/1024 CSS pixels. Check card labels, drawer dismissal, keyboard focus, scrolling, zoom and desktop navigation.
