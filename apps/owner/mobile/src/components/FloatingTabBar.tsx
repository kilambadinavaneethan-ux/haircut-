import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ownerTheme } from '../theme';
import type { OwnerIconName } from './StatCard';

export type OwnerTabKey = 'home' | 'queue' | 'staff' | 'services' | 'profile';

export const FLOATING_TAB_BAR_HEIGHT = 74;

interface TabConfig {
  key: OwnerTabKey;
  label: string;
  activeIcon: OwnerIconName;
  inactiveIcon: OwnerIconName;
}

const OWNER_TABS: TabConfig[] = [
  { key: 'home', label: 'Home', activeIcon: 'home', inactiveIcon: 'home-outline' },
  { key: 'queue', label: 'Queue', activeIcon: 'list', inactiveIcon: 'list-outline' },
  { key: 'staff', label: 'Staff', activeIcon: 'people', inactiveIcon: 'people-outline' },
  { key: 'services', label: 'Services', activeIcon: 'cut', inactiveIcon: 'cut-outline' },
  { key: 'profile', label: 'Profile', activeIcon: 'person', inactiveIcon: 'person-outline' }
];

export interface FloatingTabBarProps {
  activeTab: OwnerTabKey;
  waitingCount: number;
  bottomInset: number;
  onSelectTab: (tab: OwnerTabKey) => void;
}

export function FloatingTabBar({
  activeTab,
  waitingCount,
  bottomInset,
  onSelectTab
}: FloatingTabBarProps) {
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: Math.max(bottomInset, 8) + 6 }]}
    >
      <View style={styles.pill}>
        {OWNER_TABS.map((tab) => {
          const isActive = tab.key === activeTab;
          const showBadge = tab.key === 'queue' && waitingCount > 0;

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
              <View style={styles.iconWrap}>
                <Ionicons
                  name={isActive ? tab.activeIcon : tab.inactiveIcon}
                  size={18}
                  color={isActive ? ownerTheme.accentText : ownerTheme.textMuted}
                />
                {showBadge ? (
                  <View
                    style={[
                      styles.badge,
                      isActive ? styles.badgeOnActive : styles.badgeOnInactive
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        isActive
                          ? styles.badgeTextOnActive
                          : styles.badgeTextOnInactive
                      ]}
                      numberOfLines={1}
                    >
                      {waitingCount > 99 ? '99+' : String(waitingCount)}
                    </Text>
                  </View>
                ) : null}
              </View>

              <Text
                style={[
                  styles.label,
                  isActive ? styles.labelActive : styles.labelInactive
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
    left: 10,
    right: 10,
    alignItems: 'center',
    zIndex: 30
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ownerTheme.surface,
    borderRadius: ownerTheme.radii.pill,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    padding: 5,
    width: '100%',
    maxWidth: 460,
    gap: 4,
    ...ownerTheme.shadow.lg
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: ownerTheme.radii.pill,
    paddingVertical: 7,
    paddingHorizontal: 4,
    minHeight: 52
  },
  tabItemActive: {
    backgroundColor: ownerTheme.accent
  },
  iconWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -13,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center'
  },
  badgeOnInactive: {
    backgroundColor: ownerTheme.accent
  },
  badgeOnActive: {
    backgroundColor: ownerTheme.accentText
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '800'
  },
  badgeTextOnInactive: {
    color: ownerTheme.accentText
  },
  badgeTextOnActive: {
    color: ownerTheme.accent
  },
  label: {
    fontSize: 10,
    fontWeight: '700'
  },
  labelActive: {
    color: ownerTheme.accentText
  },
  labelInactive: {
    color: ownerTheme.textMuted
  }
});
