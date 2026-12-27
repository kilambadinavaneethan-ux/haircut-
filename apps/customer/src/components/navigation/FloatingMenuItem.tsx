import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { AppText } from '@quickcut/ui';
import { triggerTrimlyHaptic } from '../animations/animationConfig';
import {
  FLOATING_MENU_COLORS,
  FLOATING_MENU_TIMINGS,
  type FloatingMenuItemConfig,
  getMenuLabel
} from './customerMenuConfig';

export interface FloatingMenuItemProps {
  item: FloatingMenuItemConfig;
  index: number;
  isActive: boolean;
  isOpen: boolean;
  badgeText?: string | null;
  language: Language;
  animationsActive: boolean;
  hapticsEnabled: boolean;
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
      duration: 210,
      delay: Math.min(index * FLOATING_MENU_TIMINGS.itemStaggerMs, 220),
      useNativeDriver: true
    });
    anim.start();
    return () => anim.stop();
  }, [animationsActive, entrance, index, isOpen]);

  const tx = entrance.interpolate({
    inputRange: [0, 1],
    outputRange: [-10, 0]
  });

  const handlePress = () => {
    triggerTrimlyHaptic('light', hapticsEnabled);
    onPress();
  };

  return (
    <Animated.View style={{ opacity: entrance, transform: [{ translateX: tx }, { scale: pressScale }] }}>
      <Pressable
        onPress={handlePress}
        onPressIn={() => {
          if (!animationsActive) return;
          Animated.timing(pressScale, { toValue: 0.97, duration: 70, useNativeDriver: true }).start();
        }}
        onPressOut={() => {
          if (!animationsActive) return;
          Animated.spring(pressScale, { toValue: 1, friction: 7, tension: 120, useNativeDriver: true }).start();
        }}
        accessibilityRole="button"
        accessibilityState={{ selected: isActive }}
        accessibilityLabel={getMenuLabel(item, language)}
        style={[
          styles.row,
          isActive ? styles.activeRow : null
        ]}
      >
        <View style={styles.iconWrap}>
          <Ionicons
            name={isActive ? item.activeIcon : item.icon}
            size={20}
            color={isActive ? FLOATING_MENU_COLORS.activeText : FLOATING_MENU_COLORS.gold}
          />
        </View>

        <AppText
          variant="body"
          weight={isActive ? '800' : '600'}
          numberOfLines={1}
          style={[
            styles.label,
            { color: isActive ? FLOATING_MENU_COLORS.activeText : FLOATING_MENU_COLORS.white }
          ]}
        >
          {getMenuLabel(item, language)}
        </AppText>

        {badgeText ? (
          <View style={[styles.badge, isActive ? styles.activeBadge : null]}>
            <AppText
              variant="micro"
              weight="800"
              style={{
                color: isActive ? FLOATING_MENU_COLORS.goldLight : FLOATING_MENU_COLORS.goldLight
              }}
            >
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
    gap: 12,
    paddingHorizontal: 14,
    minHeight: 46,
    borderRadius: 16
  },
  activeRow: {
    backgroundColor: FLOATING_MENU_COLORS.gold
  },
  iconWrap: {
    width: 26,
    alignItems: 'center',
    justifyContent: 'center'
  },
  label: {
    flex: 1,
    minWidth: 0,
    fontSize: 14
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: FLOATING_MENU_COLORS.panelDeep,
    borderWidth: 1,
    borderColor: FLOATING_MENU_COLORS.goldBorder
  },
  activeBadge: {
    backgroundColor: FLOATING_MENU_COLORS.activeText,
    borderColor: FLOATING_MENU_COLORS.activeText
  }
});
