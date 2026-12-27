import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { Language } from '@quickcut/shared';
import { AppText } from '@quickcut/ui';
import {
  FLOATING_MENU_COLORS,
  type FloatingMenuItemKey,
  type FloatingMenuSectionConfig,
  getSectionTitle
} from './customerMenuConfig';
import { FloatingMenuItem } from './FloatingMenuItem';

export interface FloatingMenuSectionProps {
  section: FloatingMenuSectionConfig;
  startIndex: number;
  activeKey: FloatingMenuItemKey | null;
  isOpen: boolean;
  badges: Partial<Record<FloatingMenuItemKey, string | null>>;
  language: Language;
  animationsActive: boolean;
  hapticsEnabled: boolean;
  showTopDivider?: boolean;
  onSelectItem: (key: FloatingMenuItemKey) => void;
}

export function FloatingMenuSection({
  section,
  startIndex,
  activeKey,
  isOpen,
  badges,
  language,
  animationsActive,
  hapticsEnabled,
  showTopDivider = false,
  onSelectItem
}: FloatingMenuSectionProps) {
  return (
    <View style={styles.section}>
      {showTopDivider ? <View style={styles.divider} /> : null}
      <AppText variant="micro" weight="800" style={styles.title}>
        {getSectionTitle(section, language)}
      </AppText>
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
            onPress={() => onSelectItem(item.key)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    paddingHorizontal: 14,
    gap: 6
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: FLOATING_MENU_COLORS.divider,
    marginVertical: 6,
    marginHorizontal: 4
  },
  title: {
    color: FLOATING_MENU_COLORS.gold,
    letterSpacing: 1.1,
    paddingHorizontal: 10,
    marginTop: 4,
    marginBottom: 2
  },
  items: {
    gap: 3
  }
});
