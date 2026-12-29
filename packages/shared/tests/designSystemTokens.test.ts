import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANIMATION,
  COMPONENT_HEIGHTS,
  ICON_SIZES,
  THEME,
  formatRelativeTimestamp,
  getTheme
} from '../src/index';

test('Shared design system exports icon sizes, component heights, and extended animation timings', () => {
  assert.deepEqual(ICON_SIZES, {
    xs: 14,
    sm: 16,
    md: 20,
    lg: 24,
    xl: 28,
    '2xl': 32
  });

  assert.deepEqual(COMPONENT_HEIGHTS, {
    touchMin: 48,
    buttonSm: 40,
    buttonMd: 48,
    buttonLg: 52,
    input: 48,
    searchBar: 48,
    chip: 36,
    header: 56,
    tabBar: 68
  });

  assert.equal(ANIMATION.fast, 150);
  assert.equal(ANIMATION.normal, 250);
  assert.equal(ANIMATION.slow, 400);
  assert.equal(ANIMATION.press, 100);
  assert.equal(ANIMATION.feedback, 150);
  assert.equal(ANIMATION.transition, 200);
  assert.equal(ANIMATION.modal, 250);
  assert.equal(ANIMATION.durations.press, 100);
  assert.equal(ANIMATION.durations.feedback, 150);
  assert.equal(ANIMATION.durations.transition, 200);
  assert.equal(ANIMATION.durations.modal, 250);

  assert.equal(THEME.iconSizes, ICON_SIZES);
  assert.equal(THEME.componentHeights, COMPONENT_HEIGHTS);
  const dark = getTheme('dark');
  const light = getTheme('light');
  assert.equal(dark.iconSizes, ICON_SIZES);
  assert.equal(light.componentHeights, COMPONENT_HEIGHTS);
});

test('formatRelativeTimestamp formats recent, yesterday, weekday, older, and future timestamps', () => {
  // Monday, 28 Dec 2026 10:00 AM IST (04:30 UTC)
  const now = Date.parse('2026-12-28T04:30:00Z');

  assert.equal(formatRelativeTimestamp('not-a-date', now), '');
  assert.equal(formatRelativeTimestamp(now - 20_000, now), 'Just now');
  assert.equal(formatRelativeTimestamp(now - 60_000, now), '1 minute ago');
  assert.equal(formatRelativeTimestamp(now - 5 * 60_000, now), '5 minutes ago');
  assert.equal(formatRelativeTimestamp(now - 3_600_000, now), '1 hour ago');
  assert.equal(formatRelativeTimestamp(now - 2 * 3_600_000, now), '2 hours ago');
  // 27 Dec 2026 10:00 AM IST -> Yesterday
  assert.equal(formatRelativeTimestamp('2026-12-27T04:30:00Z', now), 'Yesterday');
  // 21 Dec 2026 -> 7 days ago -> date string
  assert.equal(formatRelativeTimestamp('2026-12-21T04:30:00Z', now), '21 Dec 2026');
  // 25 Dec 2026 10:00 AM IST -> Friday, 10:00 AM
  assert.equal(formatRelativeTimestamp('2026-12-25T04:30:00Z', now), 'Friday, 10:00 AM');
  // Future timestamp delegates to formatFriendlyDateTime
  assert.ok(formatRelativeTimestamp(now + 86_400_000, now).startsWith('Tomorrow,'));
});
