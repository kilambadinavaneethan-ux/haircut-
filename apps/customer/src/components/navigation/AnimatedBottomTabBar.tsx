import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  type LayoutChangeEvent,
  StyleSheet,
  Text,
  useWindowDimensions,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePreferences, useReportTabHeight, useTheme } from '@quickcut/ui';
import type { CustomerTabKey } from '../../constants/customer';
import { AnimatedTabItem } from './AnimatedTabItem';
import {
  CUSTOMER_NAV_COLORS,
  CUSTOMER_NAV_TABS,
  getCustomerTabLabel,
  TAB_BAR_METRICS
} from './customerTabConfig';
import { SlidingPillIndicator } from './SlidingPillIndicator';
import { useSmartNavigation } from './SmartNavigationContext';
import { type TabShortcutAction, TabShortcutMenu } from './TabShortcutMenu';
import { useTabBarAnimation } from './useTabBarAnimation';

export interface AnimatedBottomTabBarProps {
  bottomOverride?: number;
  onBarHeight?: (height: number) => void;
  activeTab: CustomerTabKey;
  onSelectTab: (tab: CustomerTabKey) => void;
  onReselectTab?: (tab: CustomerTabKey) => void;
  shortcutsByTab?: Partial<Record<CustomerTabKey, readonly TabShortcutAction[]>>;
  hasActiveQueue?: boolean;
  queueStatusKey?: string | null;
  queueApproaching?: boolean;
  animationsEnabled?: boolean;
  hapticsEnabled?: boolean;
}

/**
 * Trimmly Customer App Smart Floating Capsule Bottom Navigation Bar
 *   01 — Shrinks on Scroll (compact 72% centered bar with circular active pill)
 *   02 — Floating Pill (Style 01 Sliding Pill + Style 05 Expanding Label)
 *   05 — Animated Navigation Icons (per-tab subtle motion)
 *   08 — Hold for Shortcuts (480ms long press contextual floating menu)
 */
export function AnimatedBottomTabBar({
  bottomOverride,
  onBarHeight,
  activeTab,
  onSelectTab,
  onReselectTab,
  shortcutsByTab,
  hasActiveQueue = false,
  queueStatusKey = null,
  queueApproaching = false,
  animationsEnabled = true,
  hapticsEnabled = true
}: AnimatedBottomTabBarProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const language = display.language;
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const reportTabHeight = useReportTabHeight();
  const smartNav = useSmartNavigation();

  const [shortcutTab, setShortcutTab] = useState<CustomerTabKey | null>(null);
  const [barHeight, setBarHeight] = useState<number>(TAB_BAR_METRICS.barMinHeight);

  const effectiveAnimations = animationsEnabled && smartNav.preferences.animatedNavigation;
  const effectiveHaptics = hapticsEnabled && smartNav.preferences.navigationHaptics;
  const effectiveCompact = smartNav.isCompact && !shortcutTab;

  const maxExpandedWidth = Math.min(
    520,
    Math.max(260, screenWidth - TAB_BAR_METRICS.horizontalMargin * 2)
  );
  const minCompactWidth = Math.max(
    220,
    4 * TAB_BAR_METRICS.minTouchTarget + 3 * TAB_BAR_METRICS.gap + TAB_BAR_METRICS.barPaddingH * 2
  );
  const compactWidth = Math.min(
    maxExpandedWidth,
    Math.max(minCompactWidth, Math.round(screenWidth * 0.72))
  );

  const targetBarWidth = effectiveCompact ? compactWidth : maxExpandedWidth;
  const targetTrackWidth = Math.max(0, targetBarWidth - TAB_BAR_METRICS.barPaddingH * 2);

  const capsuleWidthAnim = useRef(new Animated.Value(targetBarWidth)).current;
  const capsuleAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    capsuleAnimRef.current?.stop();
    if (!effectiveAnimations) {
      capsuleWidthAnim.setValue(targetBarWidth);
      return;
    }
    const anim = Animated.timing(capsuleWidthAnim, {
      toValue: targetBarWidth,
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false
    });
    capsuleAnimRef.current = anim;
    anim.start(() => {
      if (capsuleAnimRef.current === anim) capsuleAnimRef.current = null;
    });
    return () => {
      anim.stop();
      if (capsuleAnimRef.current === anim) capsuleAnimRef.current = null;
    };
  }, [targetBarWidth, effectiveAnimations, capsuleWidthAnim]);

  const palette = theme.mode === 'dark' ? CUSTOMER_NAV_COLORS.dark : CUSTOMER_NAV_COLORS.light;

  const {
    shouldAnimate,
    pillX,
    pillW,
    slotWidthAnims,
    labelOpacityAnims,
    activeProgressAnims,
    registerLabelWidth,
    triggerSelectionHaptic
  } = useTabBarAnimation({
    tabs: CUSTOMER_NAV_TABS,
    activeTab,
    availableWidth: targetTrackWidth,
    language,
    compact: effectiveCompact,
    animationsEnabled: effectiveAnimations,
    hapticsEnabled: effectiveHaptics
  });

  const handleBarLayout = (event: LayoutChangeEvent) => {
    const measuredHeight = Math.ceil(event.nativeEvent.layout.height);
    if (measuredHeight > 0) {
      setBarHeight(measuredHeight);
      // Report stable full capsule clearance so scroll views never clip behind the floating bar
      reportTabHeight(TAB_BAR_METRICS.barMinHeight + 12);
    }
  };

  const handlePressTab = (key: CustomerTabKey) => {
    triggerSelectionHaptic();
    smartNav.expandBar();
    if (key === activeTab) {
      onReselectTab?.(key);
      return;
    }
    onSelectTab(key);
  };

  const handleLongPressTab = (key: CustomerTabKey) => {
    if (!smartNav.preferences.longPressShortcuts) return;
    const list = shortcutsByTab?.[key] ?? [];
    if (list.length === 0) return;
    triggerSelectionHaptic();
    smartNav.expandBar();
    setShortcutTab(key);
  };

  React.useLayoutEffect(() => {
    onBarHeight?.(barHeight);
  }, [barHeight, onBarHeight]);
  const bottomOffset = bottomOverride ?? Math.max(insets.bottom, 10) + 4;

  return (
    <>
      <View pointerEvents="box-none" style={[styles.outerWrap, { bottom: bottomOffset }]}>
        {/* Invisible label-width measurer for pixel-accurate expansion */}
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.measureLayer}
        >
          {CUSTOMER_NAV_TABS.map(tab => (
            <Text
              key={`m-${tab.key}-${language}`}
              allowFontScaling
              maxFontSizeMultiplier={1.25}
              onLayout={e => registerLabelWidth(tab.key, e.nativeEvent.layout.width)}
              style={styles.measureText}
            >
              {getCustomerTabLabel(tab, language)}
            </Text>
          ))}
        </View>

        <Animated.View
          onLayout={handleBarLayout}
          accessibilityRole="tablist"
          style={[
            styles.capsule,
            {
              width: capsuleWidthAnim,
              minHeight: effectiveCompact ? 58 : TAB_BAR_METRICS.barMinHeight,
              paddingVertical: effectiveCompact ? 6 : TAB_BAR_METRICS.barPaddingV,
              backgroundColor: palette.background,
              borderColor: palette.border
            },
            theme.shadows.lg
          ]}
        >
          <View style={[styles.track, effectiveCompact && styles.trackCompact]}>
            {targetTrackWidth > 0 ? (
              <SlidingPillIndicator
                translateX={pillX}
                width={pillW}
                backgroundColor={palette.activePill}
              />
            ) : null}

            {CUSTOMER_NAV_TABS.map((tab, index) => (
              <AnimatedTabItem
                key={tab.key}
                tab={tab}
                label={getCustomerTabLabel(tab, language)}
                active={tab.key === activeTab}
                compact={effectiveCompact}
                widthAnim={slotWidthAnims[index]}
                labelOpacityAnim={labelOpacityAnims[index]}
                activeProgressAnim={activeProgressAnims[index]}
                activeIconColor={palette.activeIcon}
                activeTextColor={palette.activeText}
                inactiveIconColor={palette.inactiveIcon}
                dotActiveColor={palette.dotActive}
                dotInactiveColor={palette.dotInactive}
                showQueueDot={tab.key === 'live_queue' && hasActiveQueue}
                queueStatusKey={queueStatusKey}
                queueApproaching={queueApproaching}
                animationsEnabled={shouldAnimate}
                animatedIconsEnabled={smartNav.preferences.animatedIcons}
                hapticsEnabled={effectiveHaptics}
                longPressEnabled={smartNav.preferences.longPressShortcuts}
                onPress={() => handlePressTab(tab.key)}
                onLongPress={() => handleLongPressTab(tab.key)}
              />
            ))}
          </View>
        </Animated.View>
      </View>

      <TabShortcutMenu
        visible={shortcutTab != null}
        tabKey={shortcutTab}
        shortcuts={shortcutTab ? (shortcutsByTab?.[shortcutTab] ?? []) : []}
        anchorBottomOffset={bottomOffset + barHeight}
        language={language}
        animationsEnabled={shouldAnimate}
        onClose={() => setShortcutTab(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  outerWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 50
  },
  measureLayer: {
    position: 'absolute',
    opacity: 0,
    left: -9999,
    top: -9999,
    flexDirection: 'row'
  },
  measureText: {
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 18,
    letterSpacing: 0.1
  },
  capsule: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: TAB_BAR_METRICS.barPaddingH,
    justifyContent: 'center'
  },
  track: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: TAB_BAR_METRICS.gap,
    minHeight: TAB_BAR_METRICS.pillHeight
  },
  trackCompact: {
    minHeight: TAB_BAR_METRICS.minTouchTarget
  }
});
