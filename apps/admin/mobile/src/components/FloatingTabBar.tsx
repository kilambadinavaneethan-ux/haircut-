import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { adminTheme } from '../theme';
import type { AdminIconName } from './StatCard';

export type AdminTabKey = 'home' | 'shops' | 'accounts' | 'fees' | 'more';

export const FLOATING_TAB_BAR_HEIGHT = 74;

interface TabConfig {
  key: AdminTabKey;
  label: string;
  activeIcon: AdminIconName;
  inactiveIcon: AdminIconName;
}

const ADMIN_TABS: TabConfig[] = [
  { key: 'home', label: 'Home', activeIcon: 'home', inactiveIcon: 'home-outline' },
  { key: 'shops', label: 'Shops', activeIcon: 'storefront', inactiveIcon: 'storefront-outline' },
  { key: 'accounts', label: 'Accounts', activeIcon: 'people', inactiveIcon: 'people-outline' },
  { key: 'fees', label: 'Fees', activeIcon: 'cash', inactiveIcon: 'cash-outline' },
  { key: 'more', label: 'More', activeIcon: 'grid', inactiveIcon: 'grid-outline' }
];

export interface FloatingTabBarProps {
  activeTab: AdminTabKey;
  pendingShopsCount?: number;
  openTicketsCount?: number;
  bottomInset: number;
  onSelectTab: (tab: AdminTabKey) => void;
}

export function FloatingTabBar({
  activeTab,
  pendingShopsCount = 0,
  openTicketsCount = 0,
  bottomInset,
  onSelectTab
}: FloatingTabBarProps) {
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: Math.max(bottomInset, 8) + 6 }]}
    >
      <View style={styles.pill}>
        {ADMIN_TABS.map((tab) => {
          const isActive = tab.key === activeTab;
          const badgeCount =
            tab.key === 'shops'
              ? pendingShopsCount
              : tab.key === 'more'
              ? openTicketsCount
              : 0;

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
                  color={isActive ? adminTheme.accentText : adminTheme.textMuted}
                />
                {badgeCount > 0 ? (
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
                    >
                      {badgeCount > 99 ? '99+' : String(badgeCount)}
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
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.pill,
    borderWidth: 1,
    borderColor: adminTheme.border,
    padding: 5,
    width: '100%',
    maxWidth: 460,
    gap: 4,
    ...adminTheme.shadow.lg
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: adminTheme.radii.pill,
    paddingVertical: 7,
    paddingHorizontal: 4,
    minHeight: 52
  },
  tabItemActive: {
    backgroundColor: adminTheme.accent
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
    backgroundColor: adminTheme.accent
  },
  badgeOnActive: {
    backgroundColor: adminTheme.accentText
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '800'
  },
  badgeTextOnInactive: {
    color: adminTheme.accentText
  },
  badgeTextOnActive: {
    color: adminTheme.accent
  },
  label: {
    fontSize: 10,
    fontWeight: '700'
  },
  labelActive: {
    color: adminTheme.accentText
  },
  labelInactive: {
    color: adminTheme.textMuted
  }
});
