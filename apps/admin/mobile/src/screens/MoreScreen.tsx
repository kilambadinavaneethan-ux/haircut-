import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { adminTheme } from '../theme';
import { FLOATING_TAB_BAR_HEIGHT } from '../components/FloatingTabBar';
import type { AdminIconName } from '../components/StatCard';

export type MoreSubScreenKey = 'menu' | 'staff' | 'audit' | 'tickets' | 'profile';

export interface MoreScreenProps {
  adminName: string;
  adminEmail: string;
  barbersCount: number;
  openTicketsCount: number;
  bottomInset: number;
  onNavigateSubScreen: (sub: Exclude<MoreSubScreenKey, 'menu'>) => void;
  onSignOut: () => void;
}

export function MoreScreen({
  adminName,
  adminEmail,
  barbersCount,
  openTicketsCount,
  bottomInset,
  onNavigateSubScreen,
  onSignOut
}: MoreScreenProps) {
  const items: {
    key: Exclude<MoreSubScreenKey, 'menu'>;
    title: string;
    subtitle: string;
    icon: AdminIconName;
    badge?: string;
    badgeDanger?: boolean;
  }[] = [
    {
      key: 'staff',
      title: 'Staff Barbers',
      subtitle: `${barbersCount} barbers & chairs across shops`,
      icon: 'cut-outline'
    },
    {
      key: 'audit',
      title: 'Audit Trail',
      subtitle: 'Filter platform events & commission changes',
      icon: 'document-text-outline'
    },
    {
      key: 'tickets',
      title: 'Support Desk',
      subtitle: 'Disputes, shop inquiries & ticket resolution',
      icon: 'help-buoy-outline',
      badge: openTicketsCount > 0 ? `${openTicketsCount} open` : undefined,
      badgeDanger: openTicketsCount > 0
    },
    {
      key: 'profile',
      title: 'My Profile',
      subtitle: `${adminName} • ${adminEmail}`,
      icon: 'person-outline'
    }
  ];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: FLOATING_TAB_BAR_HEIGHT + bottomInset + 24 }
      ]}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.title}>More</Text>
      <Text style={styles.subtitle}>
        Operations tools, logs, support tickets, and administrator profile.
      </Text>

      <View style={styles.listCard}>
        {items.map((item, idx) => (
          <TouchableOpacity
            key={item.key}
            style={[styles.row, idx === items.length - 1 && styles.rowLast]}
            onPress={() => onNavigateSubScreen(item.key)}
            activeOpacity={0.85}
          >
            <View style={styles.iconBox}>
              <Ionicons name={item.icon} size={20} color={adminTheme.accent} />
            </View>

            <View style={styles.textCol}>
              <Text style={styles.rowTitle}>{item.title}</Text>
              <Text style={styles.rowSub} numberOfLines={1}>
                {item.subtitle}
              </Text>
            </View>

            {item.badge ? (
              <View
                style={[
                  styles.badge,
                  item.badgeDanger && styles.badgeDanger
                ]}
              >
                <Text
                  style={[
                    styles.badgeText,
                    item.badgeDanger && styles.badgeTextDanger
                  ]}
                >
                  {item.badge}
                </Text>
              </View>
            ) : null}

            <Ionicons
              name="chevron-forward"
              size={18}
              color={adminTheme.textMuted}
            />
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity
        style={styles.signOutBtn}
        onPress={onSignOut}
        activeOpacity={0.85}
      >
        <Ionicons
          name="log-out-outline"
          size={18}
          color={adminTheme.danger}
        />
        <Text style={styles.signOutText}>Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: adminTheme.background
  },
  content: {
    paddingHorizontal: 14,
    paddingTop: 14
  },
  title: {
    fontSize: 21,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  subtitle: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    marginTop: 2,
    marginBottom: 16
  },
  listCard: {
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.lg,
    borderWidth: 1,
    borderColor: adminTheme.border,
    overflow: 'hidden',
    marginBottom: 16
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: adminTheme.borderSubtle
  },
  rowLast: {
    borderBottomWidth: 0
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.accentSoft,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  textCol: {
    flex: 1,
    minWidth: 0
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: adminTheme.textPrimary
  },
  rowSub: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    marginTop: 2
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: adminTheme.radii.pill,
    backgroundColor: adminTheme.accentSoft
  },
  badgeDanger: {
    backgroundColor: adminTheme.dangerBg,
    borderWidth: 1,
    borderColor: adminTheme.dangerBorder
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: adminTheme.accent
  },
  badgeTextDanger: {
    color: adminTheme.danger
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.dangerBg,
    borderWidth: 1,
    borderColor: adminTheme.dangerBorder
  },
  signOutText: {
    fontSize: 14,
    fontWeight: '700',
    color: adminTheme.danger
  }
});
