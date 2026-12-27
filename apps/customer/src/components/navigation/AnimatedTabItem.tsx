import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { AnimatedNavigationIcon } from './AnimatedNavigationIcon';
import { type CustomerNavTabItem, TAB_BAR_METRICS } from './customerTabConfig';
import { QueueNotificationDot } from './QueueNotificationDot';

interface AnimatedTabItemProps {
  tab: CustomerNavTabItem;
  label: string;
  active: boolean;
  compact?: boolean;
  widthAnim: Animated.Value;
  labelOpacityAnim: Animated.Value;
  activeProgressAnim?: Animated.Value;
  activeIconColor: string;
  activeTextColor: string;
  inactiveIconColor: string;
  dotActiveColor: string;
  dotInactiveColor: string;
  showQueueDot?: boolean;
  queueStatusKey?: string | null;
  queueApproaching?: boolean;
  animationsEnabled?: boolean;
  animatedIconsEnabled?: boolean;
  hapticsEnabled?: boolean;
  longPressEnabled?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}

/**
 * Single tab item for the Customer App Smart Floating Capsule Bar.
 * Supports: expanding label, compact shrink-on-scroll mode, per-tab animated icons,
 * and long-press shortcut triggering without accidental tab switches on release.
 */
export function AnimatedTabItem({
  tab,
  label,
  active,
  compact = false,
  widthAnim,
  labelOpacityAnim,
  activeProgressAnim,
  activeIconColor,
  activeTextColor,
  inactiveIconColor,
  dotActiveColor,
  dotInactiveColor,
  showQueueDot = false,
  queueStatusKey = null,
  queueApproaching = false,
  animationsEnabled = true,
  animatedIconsEnabled = true,
  hapticsEnabled = true,
  longPressEnabled = true,
  onPress,
  onLongPress
}: AnimatedTabItemProps) {
  const longPressFiredRef = useRef(false);
  const pressScale = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    longPressFiredRef.current = false;
    if (animationsEnabled) {
      Animated.timing(pressScale, {
        toValue: 0.94,
        duration: 90,
        useNativeDriver: true
      }).start();
    }
  };

  const handlePressOut = () => {
    if (animationsEnabled) {
      Animated.spring(pressScale, {
        toValue: 1,
        speed: 30,
        bounciness: 4,
        useNativeDriver: true
      }).start();
    }
  };

  const handleLongPress = () => {
    if (!longPressEnabled || !onLongPress) return;
    longPressFiredRef.current = true;
    onLongPress();
  };

  const handlePress = () => {
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
    onPress();
  };

  return (
    <Animated.View style={[styles.slot, compact && styles.slotCompact, { width: widthAnim }]}>
      <Pressable
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onPress={handlePress}
        onLongPress={longPressEnabled && onLongPress ? handleLongPress : undefined}
        delayLongPress={480}
        accessibilityRole="tab"
        accessibilityLabel={showQueueDot ? `${label}, active queue` : label}
        accessibilityHint={
          longPressEnabled && onLongPress ? 'Double tap to open, hold for shortcuts' : undefined
        }
        accessibilityState={{ selected: active }}
        accessibilityActions={
          longPressEnabled && onLongPress
            ? [{ name: 'longpress', label: `Open ${label} shortcuts` }]
            : undefined
        }
        onAccessibilityAction={e => {
          if (e.nativeEvent.actionName === 'longpress' && longPressEnabled && onLongPress) {
            onLongPress();
          }
        }}
        style={[
          styles.pressable,
          active && !compact && { paddingHorizontal: TAB_BAR_METRICS.activePillPaddingH }
        ]}
      >
        <Animated.View style={[styles.contentRow, { transform: [{ scale: pressScale }] }]}>
          <AnimatedNavigationIcon
            tabKey={tab.key}
            icon={tab.icon}
            activeIcon={tab.activeIcon}
            active={active}
            size={TAB_BAR_METRICS.iconSize}
            color={active ? activeIconColor : inactiveIconColor}
            activeColor={activeIconColor}
            inactiveColor={inactiveIconColor}
            activeProgress={activeProgressAnim}
            animationsEnabled={animationsEnabled && animatedIconsEnabled}
          >
            {tab.key === 'live_queue' ? (
              <QueueNotificationDot
                visible={showQueueDot}
                isActiveTab={active}
                statusKey={queueStatusKey}
                isApproaching={queueApproaching}
                activeColor={dotActiveColor}
                inactiveColor={dotInactiveColor}
                animationsEnabled={animationsEnabled}
                hapticsEnabled={hapticsEnabled}
              />
            ) : null}
          </AnimatedNavigationIcon>

          {active && !compact ? (
            <Animated.View style={[styles.labelWrap, { opacity: labelOpacityAnim }]}>
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                allowFontScaling
                maxFontSizeMultiplier={1.25}
                style={[styles.labelText, { color: activeTextColor }]}
              >
                {label}
              </Text>
            </Animated.View>
          ) : null}
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  slot: {
    height: TAB_BAR_METRICS.pillHeight,
    minWidth: TAB_BAR_METRICS.minTouchTarget,
    justifyContent: 'center'
  },
  slotCompact: {
    height: TAB_BAR_METRICS.minTouchTarget
  },
  pressable: {
    flex: 1,
    minHeight: TAB_BAR_METRICS.minTouchTarget,
    minWidth: TAB_BAR_METRICS.minTouchTarget,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center'
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: '100%',
    overflow: 'hidden'
  },
  labelWrap: {
    marginLeft: TAB_BAR_METRICS.iconLabelGap,
    flexShrink: 1,
    overflow: 'hidden'
  },
  labelText: {
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 18,
    letterSpacing: 0.1
  }
});
