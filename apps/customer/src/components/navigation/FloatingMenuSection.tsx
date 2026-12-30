import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { AppText } from '@quickcut/ui';
import {
  type FloatingMenuItemKey,
  type FloatingMenuSectionConfig,
  getSectionTitle
} from './customerMenuConfig';
import { DRAWER_THEMES, type DrawerThemeTokens } from './FloatingDrawerExtras';
import { FloatingMenuItem } from './FloatingMenuItem';

export interface FloatingMenuSectionProps {
  section: FloatingMenuSectionConfig;
  startIndex: number;
  activeKey: FloatingMenuItemKey | null;
  isOpen: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  badges: Partial<Record<FloatingMenuItemKey, string | null>>;
  language: Language;
  animationsActive: boolean;
  hapticsEnabled: boolean;
  palette?: DrawerThemeTokens;
  showTopDivider?: boolean;
  onSelectItem: (key: FloatingMenuItemKey) => void;
}

export function FloatingMenuSection({
  section,
  startIndex,
  activeKey,
  isOpen,
  expanded,
  onToggleExpand,
  badges,
  language,
  animationsActive,
  hapticsEnabled,
  palette = DRAWER_THEMES.dark,
  showTopDivider = false,
  onSelectItem
}: FloatingMenuSectionProps) {
  const rotate = useRef(new Animated.Value(expanded ? 1 : 0)).current;

  useEffect(() => {
    if (!animationsActive) {
      rotate.setValue(expanded ? 1 : 0);
      return;
    }
    Animated.timing(rotate, {
      toValue: expanded ? 1 : 0,
      duration: 180,
      useNativeDriver: true
    }).start();
  }, [animationsActive, expanded, rotate]);

  const chevronDeg = rotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg']
  });

  return (
    <View style={styles.section}>
      {showTopDivider ? (
        <View style={[styles.divider, { backgroundColor: palette.divider }]} />
      ) : null}
      <TouchableOpacity
        onPress={onToggleExpand}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={styles.headerRow}
      >
        <AppText variant="micro" weight="800" style={[styles.title, { color: palette.gold }]}>
          {getSectionTitle(section, language)}
        </AppText>
        <Animated.View style={{ transform: [{ rotate: chevronDeg }] }}>
          <Ionicons name="chevron-down" size={16} color={palette.gold} />
        </Animated.View>
      </TouchableOpacity>
      {expanded ? (
        <View style={styles.items}>
          {section.items.map((item, offset) => (
            <FloatingMenuItem
              key={item.key}
              item={item}
              index={startIndex + offset}
              isActive={activeKey === item.key}
              isOpen={isOpen}
              badgeText={badges[item.key]}
              language={language}
              animationsActive={animationsActive}
              hapticsEnabled={hapticsEnabled}
              palette={palette}
              onPress={() => onSelectItem(item.key)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    paddingHorizontal: 14,
    gap: 4
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
    marginHorizontal: 4
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 8
  },
  title: {
    letterSpacing: 1.0
  },
  items: {
    gap: 2
  }
});
