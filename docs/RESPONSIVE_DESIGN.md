# Responsive layout guide

Customer, staff, owner mobile and admin mobile share [layout metrics](../packages/ui/src/layout/metrics.ts). The owner and admin web dashboards use CSS viewport queries. Design for portrait first and resize the available window during development to catch split-screen and foldable issues.

## Native screens

Call `useResponsiveLayout()` from `@quickcut/ui` inside the safe area provider. The hook updates when the window, system font scale or insets change. It subtracts the left and right insets before choosing a size. All dimensions here are React Native layout units.

| Usable width     | Size       | Gutter per side |
| ---------------- | ---------- | --------------- |
| Below 360        | extraSmall | 12              |
| 360 to below 390 | small      | 16              |
| 390 to below 430 | standard   | 20              |
| 430 to below 600 | large      | 20              |
| 600 to below 900 | tablet     | 24              |
| 900 and above    | expanded   | 24              |

`Screen` centers the content within 1120 units and applies the default gutter. It handles the bottom inset even when the default safe area edges exclude the bottom. Pass only extra clearance to `bottomPadding`. A scrolling screen also adds the theme's extra-large spacing.

For example, a screen behind the floating tabs can use the same spacing as staff Home.

```tsx
import { Screen, useResponsiveLayout, useTabBarHeight } from '@quickcut/ui';
import { View } from 'react-native';

export function Summary({ children }: { children: React.ReactNode }) {
  const layout = useResponsiveLayout();
  const tabHeight = useTabBarHeight();
  return (
    <Screen scroll bottomPadding={tabHeight + 24}>
      <View style={{ flexDirection: layout.stack ? 'column' : 'row', gap: 10 }}>{children}</View>
    </Screen>
  );
}
```

- `short` means less than 620 usable height. Keep forms scrollable and let secondary content move below the fold.
- `stack` becomes true below 320 units of content width multiplied by the font scale, with a minimum scale of 1. Let names, amounts, errors and Tamil labels wrap. Give text in a row room to shrink.
- For a wrapping row with a gap of 10, apply `layout.tileStyle(4)` to each child. For custom grids, `layout.columns(minWidth, gap, max)` estimates capacity using the screen content width and text scale. Measure the parent separately for narrower nested panels.
- `ThemeProvider` shares the measured `FloatingTabBar` height with its screens. The initial estimate is 68. The tab track scrolls horizontally if necessary. Keep controls at least 48 units high and wide where possible.
- Use `ModalSheet` for forms. Its title, content and footer scroll together under keyboard avoidance. Keep the drag gesture on the handle so it does not compete with scrolling. Size QR guides from the measured camera area with `scannerSize` in the metrics module.

## Web dashboards

Below 1024 CSS pixels, use the navigation drawer. Below 640 pixels, use the phone card layouts for dense records. Keep action labels readable by wrapping groups or moving actions onto a new row. Check the actual text as well as page width because a button can fit on screen while displaying one character per line.

Review [owner styles](../apps/owner/src/index.css) and [admin styles](../apps/admin/src/index.css) together when changing shared breakpoints. Run the [compatibility checks](DEVICE_COMPATIBILITY.md) before release.
