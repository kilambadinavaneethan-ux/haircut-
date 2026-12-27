import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  computeTabSlots,
  CUSTOMER_NAV_COLORS,
  CUSTOMER_NAV_TABS,
  getCustomerTabLabel,
  TAB_ANIM_DURATIONS,
  TAB_BAR_METRICS
} from '../../../apps/customer/src/components/navigation/customerTabConfig';

const REPO_ROOT = path.resolve(process.cwd());
const read = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8').replace(/\r/g, '');

function hexToLum(hex: string): number {
  const c = hex.replace('#', '');
  const toLin = (s: string) => {
    const v = parseInt(s, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(c.slice(0, 2)) + 0.7152 * toLin(c.slice(2, 4)) + 0.0722 * toLin(c.slice(4, 6));
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = Math.max(hexToLum(fg), hexToLum(bg));
  const l2 = Math.min(hexToLum(fg), hexToLum(bg));
  return (l1 + 0.05) / (l2 + 0.05);
}

test('Customer 4-tab config defines Home, My Queue, History & Profile with outline/filled icons and EN/TA labels', () => {
  assert.deepEqual(
    CUSTOMER_NAV_TABS.map(t => t.key),
    ['home', 'live_queue', 'history', 'profile']
  );

  assert.equal(CUSTOMER_NAV_TABS[0].icon, 'home-outline');
  assert.equal(CUSTOMER_NAV_TABS[0].activeIcon, 'home');
  assert.equal(CUSTOMER_NAV_TABS[1].icon, 'ticket-outline');
  assert.equal(CUSTOMER_NAV_TABS[1].activeIcon, 'ticket');
  assert.equal(CUSTOMER_NAV_TABS[2].icon, 'time-outline');
  assert.equal(CUSTOMER_NAV_TABS[2].activeIcon, 'time');
  assert.equal(CUSTOMER_NAV_TABS[3].icon, 'person-outline');
  assert.equal(CUSTOMER_NAV_TABS[3].activeIcon, 'person');

  assert.equal(getCustomerTabLabel(CUSTOMER_NAV_TABS[0], 'en'), 'Home');
  assert.equal(getCustomerTabLabel(CUSTOMER_NAV_TABS[1], 'en'), 'My Queue');
  assert.equal(getCustomerTabLabel(CUSTOMER_NAV_TABS[2], 'en'), 'History');
  assert.equal(getCustomerTabLabel(CUSTOMER_NAV_TABS[3], 'en'), 'Profile');

  for (const tab of CUSTOMER_NAV_TABS) {
    assert.ok(getCustomerTabLabel(tab, 'ta').trim().length > 0);
  }
});

test('Light & Dark Mode palettes match spec and pass WCAG AA contrast', () => {
  assert.equal(CUSTOMER_NAV_COLORS.light.background, '#3B2118');
  assert.equal(CUSTOMER_NAV_COLORS.light.border, '#684735');
  assert.equal(CUSTOMER_NAV_COLORS.light.activePill, '#E4BA68');
  assert.equal(CUSTOMER_NAV_COLORS.light.activeIcon, '#21130D');
  assert.equal(CUSTOMER_NAV_COLORS.light.activeText, '#21130D');
  assert.equal(CUSTOMER_NAV_COLORS.light.inactiveIcon, '#F5E8D8');

  assert.equal(CUSTOMER_NAV_COLORS.dark.background, '#241914');
  assert.equal(CUSTOMER_NAV_COLORS.dark.border, '#49372C');
  assert.equal(CUSTOMER_NAV_COLORS.dark.activePill, '#E4BA68');
  assert.equal(CUSTOMER_NAV_COLORS.dark.activeIcon, '#21130D');
  assert.equal(CUSTOMER_NAV_COLORS.dark.activeText, '#21130D');
  assert.equal(CUSTOMER_NAV_COLORS.dark.inactiveIcon, '#D8C8BD');

  assert.ok(contrastRatio('#21130D', '#E4BA68') >= 4.5);
  assert.ok(contrastRatio('#F5E8D8', '#3B2118') >= 4.5);
  assert.ok(contrastRatio('#D8C8BD', '#241914') >= 4.5);
});

test('computeTabSlots preserves >=48dp touch targets, contiguity, and zero overflow across screen widths', () => {
  const widths = [288, 328, 360, 398, 480];
  for (const availableWidth of widths) {
    for (let activeIndex = 0; activeIndex < 4; activeIndex++) {
      const slots = computeTabSlots({
        availableWidth,
        tabCount: 4,
        activeIndex,
        activeLabelWidth: 74
      });
      assert.equal(slots.length, 4);

      let expectedX = 0;
      for (let i = 0; i < slots.length; i++) {
        assert.ok(
          Math.abs(slots[i].x - expectedX) < 0.01,
          `Slot ${i} x mismatch at width ${availableWidth}`
        );
        assert.ok(
          slots[i].width >= TAB_BAR_METRICS.minTouchTarget - 0.01,
          `Slot ${i} below 48dp touch target at width ${availableWidth}: ${slots[i].width}`
        );
        expectedX += slots[i].width + TAB_BAR_METRICS.gap;
      }

      const rightEdge = slots[3].x + slots[3].width;
      assert.ok(
        Math.abs(rightEdge - availableWidth) < 0.1,
        `Total width mismatch at ${availableWidth}: got ${rightEdge}`
      );
      assert.ok(
        slots[activeIndex].width >= slots[(activeIndex + 1) % 4].width,
        'Active slot must expand >= inactive slot'
      );
    }
  }
});

test('Animation durations & monorepo wiring satisfy Style 01 + Style 05 requirements', () => {
  assert.ok(TAB_ANIM_DURATIONS.pillSlideMs >= 250 && TAB_ANIM_DURATIONS.pillSlideMs <= 350);
  assert.ok(TAB_ANIM_DURATIONS.expandMs >= 200 && TAB_ANIM_DURATIONS.expandMs <= 250);
  assert.ok(TAB_ANIM_DURATIONS.iconScaleMs >= 150 && TAB_ANIM_DURATIONS.iconScaleMs <= 200);
  assert.equal(TAB_ANIM_DURATIONS.labelFadeInMs, 150);

  const navIndex = read('apps/customer/src/components/navigation/index.ts');
  for (const name of [
    'customerTabConfig',
    'useTabBarAnimation',
    'SlidingPillIndicator',
    'QueueNotificationDot',
    'AnimatedTabItem',
    'AnimatedBottomTabBar'
  ]) {
    assert.ok(navIndex.includes(name), `Missing export for ${name}`);
  }

  const rootNav = read('apps/customer/src/app/RootNavigator.tsx');
  assert.ok(rootNav.includes('<AnimatedBottomTabBar'));
  assert.ok(rootNav.includes('hasActiveQueue={Boolean(activeQueueEntry)}'));
  assert.ok(rootNav.includes('queueApproaching='));
  assert.ok(rootNav.includes('styles.hiddenTab'));
  assert.ok(rootNav.includes("navigateToProfile('main')"));
  assert.ok(!rootNav.includes('<FloatingTabBar'));

  const hook = read('apps/customer/src/components/navigation/useTabBarAnimation.ts');
  assert.ok(hook.includes('isReduceMotionEnabled'));
  assert.ok(hook.includes('runningAnimRef.current?.stop()'));
  assert.ok(hook.includes('Vibration.vibrate'));

  const dot = read('apps/customer/src/components/navigation/QueueNotificationDot.tsx');
  assert.ok(dot.includes('statusChanged'));
  assert.ok(dot.includes('becameApproaching'));
  assert.equal(dot.includes('Animated.loop'), false, 'No distracting infinite pulse loop');
});

test('Smart Navigation 6 interactions (shrink, pill, swipe, icons, shortcuts, collapsing titles) are wired cleanly', () => {
  const navIndex = read('apps/customer/src/components/navigation/index.ts');
  for (const name of [
    'SmartNavigationContext',
    'AnimatedNavigationIcon',
    'TabShortcutMenu',
    'CollapsibleScreenHeader',
    'NavigationPreferencesSection'
  ]) {
    assert.ok(navIndex.includes(name), `Missing smart nav export: ${name}`);
  }

  const appProviders = read('apps/customer/src/app/AppProviders.tsx');
  assert.ok(appProviders.includes('<SmartNavigationProvider>'));

  const sections = read('apps/customer/src/screens/Profile/ProfileSettingsSections.tsx');
  assert.ok(sections.includes('<NavigationPreferencesSection />'));

  const navPrefs = read('apps/customer/src/components/navigation/NavigationPreferencesSection.tsx');
  assert.ok(navPrefs.includes('Compact Navigation on Scroll'));
  assert.ok(navPrefs.includes('Swipe Between Tabs'));
  assert.ok(navPrefs.includes('Animated Icons'));
  assert.ok(navPrefs.includes('Long-Press Shortcuts'));
  assert.ok(navPrefs.includes('Collapsing Titles'));
  assert.ok(navPrefs.includes('Reset to Defaults'));

  const iconSrc = read('apps/customer/src/components/navigation/AnimatedNavigationIcon.tsx');
  assert.ok(iconSrc.includes("tabKey === 'home'"));
  assert.ok(iconSrc.includes("tabKey === 'live_queue'"));
  assert.ok(iconSrc.includes("tabKey === 'history'"));
  assert.ok(iconSrc.includes("tabKey === 'profile'"));

  const tabItem = read('apps/customer/src/components/navigation/AnimatedTabItem.tsx');
  assert.ok(tabItem.includes('delayLongPress={480}'));
  assert.ok(tabItem.includes('longPressFiredRef'));
  assert.ok(tabItem.includes('accessibilityActions'));

  const profileScreen = read('apps/customer/src/screens/Profile/ProfileScreen.tsx');
  assert.ok(profileScreen.includes('<CollapsibleScreenHeader'));
  assert.ok(profileScreen.includes('smartNav.reportScrollY'));

  const liveQueue = read('apps/customer/src/screens/LiveQueue/LiveQueueScreen.tsx');
  assert.ok(liveQueue.includes('<CollapsibleScreenHeader'));
  assert.ok(liveQueue.includes('smartNav.reportScrollY'));

  const rootNav = read('apps/customer/src/app/RootNavigator.tsx');
  assert.ok(rootNav.includes('tabSwipePanResponder'));
  assert.ok(rootNav.includes('shortcutsByTab={shortcutsByTab}'));
  assert.ok(rootNav.includes("discovery.shopViewMode === 'map'"));
});
