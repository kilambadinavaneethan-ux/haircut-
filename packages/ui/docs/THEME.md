# QuickCut UI Design System (`@quickcut/ui`)

White-Mixed Barbershop Theme built exclusively from `COLORS.light`, `TYPOGRAPHY`, `SPACING`, `RADIUS`, `ANIMATION`, and `LIGHT_SHADOWS` in [`packages/shared/src/theme/index.ts`](../../shared/src/theme/index.ts).

---

## Color Tokens (`useTheme().colors`)

| Semantic Token   | Light Source (`COLORS.light`) | Hex / Value                       | Usage                                              |
| :--------------- | :---------------------------- | :-------------------------------- | :------------------------------------------------- |
| `background`     | `bg.primary`                  | `#FAF7F2`                         | Screen background (warm linen / off-white)         |
| `surface`        | `bg.elevated`                 | `#FFFFFF`                         | Cards, inputs, bottom sheets                       |
| `surfaceMuted`   | `bg.secondary`                | `#F3ECE2`                         | Secondary cards, segmented track, subtle chips     |
| `surfaceSubtle`  | `bg.tertiary`                 | `#EAE0D3`                         | Skeleton loaders, pressed wells                    |
| `border`         | `border.default`              | `#E2D6C5`                         | Card & input outlines                              |
| `borderSubtle`   | `border.subtle`               | `#EFE7DC`                         | Dividers between detail rows                       |
| `borderStrong`   | `border.strong`               | `#C5B49E`                         | Focused/strong outlines & sheet handles            |
| `text`           | `text.primary`                | `#1C1713`                         | Headings & primary copy                            |
| `textSecondary`  | `text.secondary`              | `#55483D`                         | Subtitles & metadata                               |
| `textMuted`      | `text.muted`                  | `#8C7D70`                         | Field labels & placeholders                        |
| `textInverse`    | `text.inverse`                | `#FAF7F2`                         | Text on dark surfaces                              |
| `ink`            | `brand.espresso`              | `#3C2415`                         | Primary buttons, floating tab bar, selected chips  |
| `onInk`          | `brand.cream`                 | `#F5F0E8`                         | Text/icons inside `ink` containers                 |
| `accent`         | `brand.gold`                  | `#C8A96E`                         | Active floating tab pill, accent CTA, avatar rings |
| `onAccent`       | `brand.espresso`              | `#3C2415`                         | Text/icons inside `accent` gold pills              |
| `accentSoft`     | Derived from `brand.gold`     | `rgba(200, 169, 110, 0.16)`       | Highlighted stat icon wells & soft badges          |
| `accentBorder`   | Derived from `brand.gold`     | `rgba(200, 169, 110, 0.42)`       | Gold pill & floating bar hairline border           |
| `overlay`        | Derived from `text.primary`   | `rgba(28, 23, 19, 0.55)`          | Modal & bottom-sheet backdrop                      |
| `status.success` | `status.success`              | `#2E7D32` / `#E8F5E9` / `#1B5E20` | Active queue, approved shops, completed            |
| `status.warning` | `status.warning`              | `#B45309` / `#FEF3C7` / `#92400E` | Paused queue, pending moderation                   |
| `status.danger`  | `status.error`                | `#B91C1C` / `#FEE2E2` / `#991B1B` | Errors, destructive actions, suspended             |
| `status.info`    | `status.info`                 | `#8C6D38` / `#FDF8F0` / `#5B441D` | Informational notices                              |

---

## Typography, Spacing, Radius & Shadows

- **Typography (`useTheme().typography`):** `display` (32/800), `title` (24/700), `heading` (20/600), `subheading` (17/600), `body` (15/400), `caption` (13/400), `micro` (11/500).
- **Spacing (`useTheme().spacing`):** `xs` (4), `sm` (8), `md` (12), `lg` (16), `xl` (20), `'2xl'` (24), `'3xl'` (32), `'4xl'` (40), `'5xl'` (48), `'6xl'` (64).
- **Radius (`useTheme().radius`):** `sm` (6), `md` (10), `lg` (14), `xl` (20), `full` (9999).
- **Shadows (`useTheme().shadows` -> `LIGHT_SHADOWS`):** Low-opacity espresso-tinted elevation (`sm`, `md`, `lg`).

---

## Rules

1. **No color literals in components or apps:** Always consume `useTheme().colors` (enforced by ESLint `quickcut/no-color-literals`). Raw hex/rgb values belong only in `packages/shared/src/theme`.
2. **Icons:** Use `Ionicons` from `@expo/vector-icons` exclusively. Never use emoji as UI icons.
3. **Accessibility & Touch Targets:** Minimum `44pt` touch height/width on all pressables; always provide `accessibilityRole` and `accessibilityLabel`.
4. **Forced Light Mode:** `ThemeProvider` forces `mode: 'light'` to ensure high-contrast white-mixed surfaces across all 4 apps.
5. **UI Gallery Review:** Launch the root Expo app (`npx expo start`) and tap **UI Gallery** (`packages/ui/src/dev/ThemeGallery.tsx`, dev-only).
