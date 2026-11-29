import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { staffTheme } from '../theme';

export type StaffTabKey = 'home' | 'profile';

export const FLOATING_TAB_BAR_HEIGHT = 72;

interface TabItemConfig {
  key: StaffTabKey;
  label: string;
  activeIcon: string;
  inactiveIcon: string;
}

const STAFF_TABS: TabItemConfig[] = [
  { key: 'home', label: 'Home', activeIcon: 'home', inactiveIcon: 'home-outline' },
  { key: 'profile', label: 'Profile', activeIcon: 'person', inactiveIcon: 'person-outline' }
];

interface FloatingTabBarProps {
  activeTab: StaffTabKey;
  bottomInset: number;
  onSelectTab: (tab: StaffTabKey) => void;
}

export function FloatingTabBar({
  activeTab,
  bottomInset,
  onSelectTab
}: FloatingTabBarProps) {
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: Math.max(bottomInset, 10) + 6 }]}
    >
      <View style={styles.pill}>
        {STAFF_TABS.map((tab) => {
          const isActive = tab.key === activeTab;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[styles.tabItem, isActive && styles.tabItemActive]}
              onPress={() => onSelectTab(tab.key)}
              activeOpacity={0.85}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={tab.label}
            >
              <Ionicons
                name={isActive ? tab.activeIcon : tab.inactiveIcon}
                size={19}
                color={isActive ? staffTheme.accentText : staffTheme.textMuted}
              />
              <Text
                style={[
                  styles.tabLabel,
                  isActive ? styles.tabLabelActive : styles.tabLabelInactive
                ]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 24,
    right: 24,
    alignItems: 'center',
    zIndex: 30
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: staffTheme.surface,
    borderRadius: staffTheme.radii.pill,
    borderWidth: 1,
    borderColor: staffTheme.border,
    padding: 6,
    width: '100%',
    maxWidth: 340,
    gap: 6,
    ...staffTheme.shadow.lg
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: staffTheme.surface2,
    borderRadius: staffTheme.radii.pill,
    paddingVertical: 11,
    paddingHorizontal: 14,
    gap: 7
  },
  tabItemActive: {
    backgroundColor: staffTheme.accent
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: '700'
  },
  tabLabelActive: {
    color: staffTheme.accentText
  },
  tabLabelInactive: {
    color: staffTheme.textMuted
  }
});
