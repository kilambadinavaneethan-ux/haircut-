import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { AppText } from '@quickcut/ui';
import { triggerTrimlyHaptic } from '../animations/animationConfig';
import {
  FLOATING_MENU_TIMINGS,
  type FloatingMenuItemConfig,
  getMenuLabel
} from './customerMenuConfig';
import { DRAWER_THEMES, type DrawerThemeTokens } from './FloatingDrawerExtras';

export interface FloatingMenuItemProps {
  item: FloatingMenuItemConfig;
  index: number;
  isActive: boolean;
  isOpen: boolean;
  badgeText?: string | null;
  language: Language;
  animationsActive: boolean;
  hapticsEnabled: boolean;
  palette?: DrawerThemeTokens;
  onPress: () => void;
}

export function FloatingMenuItem({
  item,
  index,
  isActive,
  isOpen,
  badgeText,
  language,
  animationsActive,
  hapticsEnabled,
  palette = DRAWER_THEMES.dark,
  onPress
}: FloatingMenuItemProps) {
  const entrance = useRef(new Animated.Value(animationsActive ? 0 : 1)).current;
  const pressScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!isOpen) return;
    if (!animationsActive) {
      entrance.setValue(1);
      return;
    }
    entrance.setValue(0);
    const anim = Animated.timing(entrance, {
      toValue: 1,
      duration: 190,
      delay: Math.min(index * FLOATING_MENU_TIMINGS.itemStaggerMs, 180),
      useNativeDriver: true
    });
    anim.start();
    return () => anim.stop();
  }, [animationsActive, entrance, index, isOpen]);

  const tx = entrance.interpolate({
    inputRange: [0, 1],
    outputRange: [-8, 0]
  });

  const handlePress = () => {
    triggerTrimlyHaptic('light', hapticsEnabled);
    onPress();
  };

  return (
    <Animated.View
      style={{ opacity: entrance, transform: [{ translateX: tx }, { scale: pressScale }] }}
    >
      <Pressable
        onPress={handlePress}
        onPressIn={() => {
          if (!animationsActive) return;
          Animated.timing(pressScale, {
            toValue: 0.975,
            duration: 70,
            useNativeDriver: true
          }).start();
        }}
        onPressOut={() => {
          if (!animationsActive) return;
          Animated.spring(pressScale, {
            toValue: 1,
            friction: 7,
            tension: 120,
            useNativeDriver: true
          }).start();
        }}
        accessibilityRole="button"
        accessibilityState={{ selected: isActive }}
        accessibilityLabel={getMenuLabel(item, language)}
        style={[styles.row, isActive && { backgroundColor: palette.activeRowBg }]}
      >
        {isActive ? (
          <View style={[styles.activeBar, { backgroundColor: palette.activeIndicator }]} />
        ) : null}

        <View style={styles.iconWrap}>
          <Ionicons name={isActive ? item.activeIcon : item.icon} size={19} color={palette.gold} />
        </View>

        <AppText
          variant="body"
          weight={isActive ? '800' : '600'}
          numberOfLines={1}
          style={[styles.label, { color: isActive ? palette.activeText : palette.textPrimary }]}
        >
          {getMenuLabel(item, language)}
        </AppText>

        {badgeText ? (
          <View
            style={[
              styles.badge,
              { backgroundColor: palette.badgeBg, borderColor: palette.border }
            ]}
          >
            <AppText variant="micro" weight="800" style={{ color: palette.badgeText }}>
              {badgeText}
            </AppText>
          </View>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 12,
    minHeight: 44,
    borderRadius: 14,
    position: 'relative',
    overflow: 'hidden'
  },
  activeBar: {
    position: 'absolute',
    left: 0,
    top: 8,
    bottom: 8,
    width: 3,
    borderRadius: 2
  },
  iconWrap: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center'
  },
  label: {
    flex: 1,
    minWidth: 0,
    fontSize: 13.5
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1
  }
});
