import React from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { AppText, useTheme } from '@quickcut/ui';

export interface CollapsibleScreenHeaderProps {
  title: string;
  subtitle?: string;
  /** Animated vertical scroll offset driven by Animated.event (useNativeDriver: false only if interpolating fontSize; we use transform scale for 60 FPS UI-thread!). */
  scrollY: Animated.Value;
  enabled?: boolean;
  leftAction?: React.ReactNode;
  rightAction?: React.ReactNode;
}

/**
 * 09 — Collapsing Page Title driven by UI-thread transform interpolation (zero layout jumps!).
 * Expanded: large bold headline; Scrolled: smoothly scales down with subtle divider + solid surface.
 */
export function CollapsibleScreenHeader({
  title,
  subtitle,
  scrollY,
  enabled = true,
  leftAction,
  rightAction
}: CollapsibleScreenHeaderProps) {
  const theme = useTheme();

  const titleScale = enabled
    ? scrollY.interpolate({
        inputRange: [0, 72],
        outputRange: [1, 0.72],
        extrapolate: 'clamp'
      })
    : 1;

  const titleTranslateY = enabled
    ? scrollY.interpolate({
        inputRange: [0, 72],
        outputRange: [0, -2],
        extrapolate: 'clamp'
      })
    : 0;

  const subtitleOpacity = enabled
    ? scrollY.interpolate({
        inputRange: [0, 44],
        outputRange: [1, 0],
        extrapolate: 'clamp'
      })
    : 1;

  const borderOpacity = enabled
    ? scrollY.interpolate({
        inputRange: [16, 68],
        outputRange: [0, 1],
        extrapolate: 'clamp'
      })
    : 1;

  return (
    <View
      style={[
        styles.header,
        {
          backgroundColor:
            theme.mode === 'dark' ? theme.colors.headerBackground : theme.colors.background
        }
      ]}
    >
      <View style={styles.row}>
        {leftAction ? <View style={styles.leftAction}>{leftAction}</View> : null}
        <View style={styles.titleCol}>
          <Animated.View
            style={{
              transformOrigin: 'left center',
              transform: [{ translateY: titleTranslateY }, { scale: titleScale }]
            }}
          >
            <AppText
              variant="title"
              weight="800"
              color="primary"
              numberOfLines={1}
              style={styles.title}
            >
              {title}
            </AppText>
          </Animated.View>
          {subtitle ? (
            <Animated.View style={{ opacity: subtitleOpacity }}>
              <AppText variant="micro" color="muted" numberOfLines={1}>
                {subtitle}
              </AppText>
            </Animated.View>
          ) : null}
        </View>
        {rightAction ? <View style={styles.rightAction}>{rightAction}</View> : null}
      </View>

      <Animated.View
        pointerEvents="none"
        style={[styles.divider, { backgroundColor: theme.colors.border, opacity: borderOpacity }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    position: 'relative',
    zIndex: 10
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 46
  },
  leftAction: {
    justifyContent: 'center'
  },
  titleCol: {
    flex: 1,
    minWidth: 0
  },
  title: {
    fontSize: 28,
    lineHeight: 33
  },
  rightAction: {
    justifyContent: 'center'
  },
  divider: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth
  }
});
