import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { theme } from '../theme';

export type CustomerTabKey = 'shops' | 'live_queue' | 'history' | 'profile';

interface TabConfig {
  key: CustomerTabKey;
  label: string;
  activeIcon: string;
  inactiveIcon: string;
}

const TABS: TabConfig[] = [
  { key: 'shops', label: 'Shops', activeIcon: 'home', inactiveIcon: 'home-outline' },
  { key: 'live_queue', label: 'Queue', activeIcon: 'time', inactiveIcon: 'time-outline' },
  { key: 'history', label: 'History', activeIcon: 'receipt', inactiveIcon: 'receipt-outline' },
  { key: 'profile', label: 'Profile', activeIcon: 'person', inactiveIcon: 'person-outline' }
];

interface FloatingTabBarProps {
  currentTab: CustomerTabKey;
  hasActiveTicket: boolean;
  bottomInset: number;
  onSelectTab: (tab: CustomerTabKey) => void;
}

export function FloatingTabBar({
  currentTab,
  hasActiveTicket,
  bottomInset,
  onSelectTab
}: FloatingTabBarProps) {
  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: Math.max(bottomInset, 10) + 6 }]}
    >
      <View style={styles.pill}>
        {TABS.map((tab) => {
          const isActive = tab.key === currentTab;
          const showLiveDot = tab.key === 'live_queue' && hasActiveTicket;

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
              <View style={styles.iconWrapper}>
                <Ionicons
                  name={isActive ? tab.activeIcon : tab.inactiveIcon}
                  size={19}
                  color={isActive ? theme.accentText : theme.textMuted}
                />
                {showLiveDot && (
                  <View
                    style={[
                      styles.liveDot,
                      isActive && styles.liveDotOnActive
                    ]}
                  />
                )}
              </View>

              {isActive && (
                <Text style={styles.activeLabel} numberOfLines={1}>
                  {tab.label}
                </Text>
              )}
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
    left: 20,
    right: 20,
    alignItems: 'center',
    zIndex: 30
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.surface,
    borderRadius: theme.radii.pill,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 6,
    width: '100%',
    maxWidth: 420,
    ...theme.shadow.lg
  },
  tabItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: theme.radii.pill,
    minWidth: 48
  },
  tabItemActive: {
    backgroundColor: theme.accent,
    paddingHorizontal: 16,
    gap: 6
  },
  iconWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center'
  },
  liveDot: {
    position: 'absolute',
    top: -2,
    right: -5,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.success,
    borderWidth: 1.5,
    borderColor: theme.surface
  },
  liveDotOnActive: {
    borderColor: theme.accent
  },
  activeLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.accentText
  }
});
