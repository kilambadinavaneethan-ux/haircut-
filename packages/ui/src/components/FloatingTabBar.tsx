import { useReportTabHeight, useResponsiveLayout } from '../layout/responsive';
import { tabTrackWidth } from '../layout/metrics';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IoniconName, usePreferences, useTheme } from '../theme';
import { AppText } from './AppText';

export { UI_FLOATING_TAB_BAR_HEIGHT } from '../layout/responsive';

const TAB_BAR_GAP = 4;

export interface FloatingTabItem<T extends string = string> {
  key: T;
  label: string;
  icon: IoniconName;
  activeIcon?: IoniconName;
  badge?: number;
  dot?: boolean;
}

export interface FloatingTabBarProps<T extends string = string> {
  tabs: readonly FloatingTabItem<T>[];
  activeTab: T;
  onSelectTab: (tab: T) => void;
  embedded?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

interface AnimatedTabButtonProps<T extends string> {
  tab: FloatingTabItem<T>;
  active: boolean;
  compact?: boolean;
  onPress: () => void;
}

function AnimatedTabButton<T extends string>({
  tab,
  active,
  compact = false,
  onPress
}: AnimatedTabButtonProps<T>) {
  const theme = useTheme();
  const { t } = usePreferences();
  const badgeCount = tab.badge && tab.badge > 0 ? tab.badge : 0;

  const pressScale = useRef(new Animated.Value(1)).current;
  const activePop = useRef(new Animated.Value(active ? 1 : 0)).current;
  const dotPulse = useRef(new Animated.Value(0)).current;
  const prevActiveRef = useRef(active);

  useEffect(() => {
    if (active && !prevActiveRef.current) {
      activePop.setValue(0);
      Animated.timing(activePop, {
        toValue: 1,
        duration: theme.animation.normal,
        easing: Easing.out(Easing.back(1.6)),
        useNativeDriver: true
      }).start();
    } else if (!active && prevActiveRef.current) {
      activePop.setValue(0);
    }
    prevActiveRef.current = active;
  }, [active, activePop, theme.animation.normal]);

  useEffect(() => {
    if (tab.dot && badgeCount === 0) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(dotPulse, {
            toValue: 1,
            duration: 900,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true
          }),
          Animated.timing(dotPulse, {
            toValue: 0,
            duration: 900,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true
          })
        ])
      );
      loop.start();
      return () => {
        loop.stop();
        dotPulse.setValue(0);
      };
    }
    dotPulse.setValue(0);
  }, [tab.dot, badgeCount, dotPulse]);

  const handlePressIn = () => {
    Animated.spring(pressScale, {
      toValue: 0.92,
      speed: 45,
      bounciness: 0,
      useNativeDriver: true
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(pressScale, {
      toValue: 1,
      damping: 14,
      stiffness: 260,
      useNativeDriver: true
    }).start();
  };

  const iconScale = activePop.interpolate({
    inputRange: [0, 0.55, 1],
    outputRange: [0.88, 1.15, 1]
  });

  const iconTranslateY = activePop.interpolate({
    inputRange: [0, 0.55, 1],
    outputRange: [1.5, -2, 0]
  });

  const dotScale = dotPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.35]
  });

  const dotOpacity = dotPulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.55]
  });

  return (
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="tab"
      accessibilityLabel={badgeCount > 0 ? `${t(tab.label)}, ${badgeCount}` : t(tab.label)}
      accessibilityState={{ selected: active }}
      style={[styles.tabBtn, compact && styles.tabBtnCompact, { borderRadius: theme.radius.full }]}
    >
      <Animated.View style={[styles.tabInner, { transform: [{ scale: pressScale }] }]}>
        <View style={styles.iconWrap}>
          <Animated.View
            style={
              active
                ? { transform: [{ scale: iconScale }, { translateY: iconTranslateY }] }
                : undefined
            }
          >
            <Ionicons
              name={active && tab.activeIcon ? tab.activeIcon : tab.icon}
              size={19}
              color={active ? theme.colors.activeTabText : theme.colors.inactiveTabText}
            />
          </Animated.View>

          {badgeCount > 0 ? (
            <View
              style={[
                styles.badge,
                {
                  backgroundColor: active
                    ? theme.colors.navigationBackground
                    : theme.colors.activeTabBackground,
                  borderColor: active
                    ? theme.colors.activeTabBackground
                    : theme.colors.navigationBackground
                }
              ]}
            >
              <AppText
                variant="micro"
                weight="800"
                style={{
                  color: active ? theme.colors.inactiveTabText : theme.colors.activeTabText,
                  fontSize: 9,
                  lineHeight: 11
                }}
              >
                {badgeCount > 99 ? '99+' : badgeCount}
              </AppText>
            </View>
          ) : tab.dot ? (
            <Animated.View
              style={[
                styles.dot,
                {
                  backgroundColor: active
                    ? theme.colors.navigationBackground
                    : theme.colors.activeTabBackground,
                  opacity: dotOpacity,
                  transform: [{ scale: dotScale }]
                }
              ]}
            />
          ) : null}
        </View>

        <AppText
          variant="micro"
          weight={active ? '800' : '600'}
          align="center"
          style={{
            color: active ? theme.colors.activeTabText : theme.colors.inactiveTabText
          }}
        >
          {t(tab.label)}
        </AppText>
      </Animated.View>
    </Pressable>
  );
}

export function FloatingTabBar<T extends string = string>({
  tabs,
  activeTab,
  onSelectTab,
  embedded = false,
  compact = false,
  style
}: FloatingTabBarProps<T>) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const bottomOffset = embedded ? 0 : Math.max(insets.bottom, 10) + 6;

  const report = useReportTabHeight();
  const { fontScale } = useResponsiveLayout();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [viewport, setViewport] = useState(0);
  const trackWidth = tabTrackWidth(viewport, tabs.length, fontScale, TAB_BAR_GAP);
  const pillTranslateX = useRef(new Animated.Value(0)).current;
  const hasInitializedPillRef = useRef(false);

  const tabCount = Math.max(1, tabs.length);
  const activeIndex = Math.max(
    0,
    tabs.findIndex(tab => tab.key === activeTab)
  );
  const slotWidth =
    trackWidth > 0 ? Math.max(0, (trackWidth - TAB_BAR_GAP * (tabCount - 1)) / tabCount) : 0;

  useEffect(() => {
    if (viewport > 0)
      scrollRef.current?.scrollTo({
        x: Math.max(
          0,
          Math.min(
            trackWidth - viewport,
            activeIndex * (slotWidth + TAB_BAR_GAP) + (slotWidth - viewport) / 2
          )
        ),
        animated: false
      });
  }, [viewport, trackWidth, activeIndex, slotWidth]);
  useEffect(() => {
    if (slotWidth <= 0) return;
    const targetX = activeIndex * (slotWidth + TAB_BAR_GAP);
    if (!hasInitializedPillRef.current) {
      hasInitializedPillRef.current = true;
      pillTranslateX.setValue(targetX);
      return;
    }
    Animated.spring(pillTranslateX, {
      toValue: targetX,
      damping: 22,
      stiffness: 240,
      mass: 0.9,
      useNativeDriver: true
    }).start();
  }, [activeIndex, slotWidth, pillTranslateX]);

  const handleTrackLayout = (e: LayoutChangeEvent) => {
    const nextWidth = e.nativeEvent.layout.width;
    if (nextWidth > 0 && Math.abs(nextWidth - viewport) > 0.5) {
      setViewport(nextWidth);
    }
  };

  const pillBar = (
    <View
      onLayout={event => report(Math.ceil(event.nativeEvent.layout.height))}
      accessibilityRole="tablist"
      style={[
        styles.bar,
        compact && styles.barCompact,
        {
          backgroundColor: theme.colors.navigationBackground,
          borderColor: theme.colors.navigationBorder,
          borderRadius: theme.radius.full
        },
        theme.shadows.lg,
        style
      ]}
    >
      <ScrollView
        horizontal
        ref={scrollRef}
        onLayout={handleTrackLayout}
        style={{ flexGrow: 0 }}
        scrollEnabled={trackWidth > viewport}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.tabTrack, { width: trackWidth }]}>
          {slotWidth > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.activePill,
                {
                  width: slotWidth,
                  backgroundColor: theme.colors.activeTabBackground,
                  borderRadius: theme.radius.full,
                  transform: [{ translateX: pillTranslateX }]
                }
              ]}
            />
          ) : null}

          {tabs.map(tab => (
            <AnimatedTabButton
              key={tab.key}
              tab={tab}
              active={tab.key === activeTab}
              compact={compact}
              onPress={() => onSelectTab(tab.key)}
            />
          ))}
        </View>
      </ScrollView>
    </View>
  );

  if (embedded) return pillBar;

  return (
    <View pointerEvents="box-none" style={[styles.outerWrap, { bottom: bottomOffset }]}>
      {pillBar}
    </View>
  );
}

const styles = StyleSheet.create({
  outerWrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    alignItems: 'center',
    zIndex: 50
  },
  bar: {
    width: '100%',
    alignSelf: 'center',
    maxWidth: 640,
    padding: 6,
    borderWidth: 1
  },
  barCompact: {
    padding: 4
  },
  tabTrack: { position: 'relative', flexDirection: 'row', alignItems: 'stretch', gap: TAB_BAR_GAP },
  activePill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0
  },
  tabBtn: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4
  },
  tabBtnCompact: {
    minHeight: 48,
    paddingVertical: 4
  },
  tabInner: { width: '100%', alignItems: 'center', justifyContent: 'center', gap: 2 },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center'
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -12,
    minWidth: 16,
    minHeight: 16,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center'
  },
  dot: {
    position: 'absolute',
    top: -2,
    right: -6,
    width: 7,
    height: 7,
    borderRadius: 4
  }
});
