import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type AdminSubrole,
  hasAdminPermission,
  isStaging,
  isTestingAllowed
} from '@quickcut/shared';
import {
  AppText,
  WebsiteLink,
  Button,
  Card,
  IoniconName,
  Screen,
  StatusPill,
  useTabBarHeight,
  useTheme
} from '@quickcut/ui';
import { MoreSubScreenKey } from '../../constants/admin';

export interface MoreScreenProps {
  adminName: string;
  adminEmail: string;
  adminScope: AdminSubrole | null;
  barbersCount: number;
  openTicketsCount: number;
  bottomInset: number;
  onNavigateSubScreen: (sub: Exclude<MoreSubScreenKey, 'menu'>) => void;
  onSignOut: () => void;
}

export function MoreScreen({
  adminName,
  adminEmail,
  adminScope,
  barbersCount,
  openTicketsCount,
  bottomInset,
  onNavigateSubScreen,
  onSignOut
}: MoreScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();

  const allItems: {
    key: Exclude<MoreSubScreenKey, 'menu'>;
    title: string;
    subtitle: string;
    icon: IoniconName;
    visible: boolean;
    badge?: string;
    badgeDanger?: boolean;
  }[] = [
    {
      key: 'admin_management',
      title: 'Admin Management',
      subtitle: 'Create administrators, assign roles & manage access',
      icon: 'shield-checkmark-outline',
      visible: hasAdminPermission(adminScope, 'admins.manage')
    },
    {
      key: 'customer_analytics',
      title: 'Customer Demographics & Analytics',
      subtitle: 'Gender distribution, bookings, retention & revenue',
      icon: 'analytics-outline',
      visible: hasAdminPermission(adminScope, 'analytics.view')
    },
    {
      key: 'trust_rewards',
      title: 'Trust, Rewards & Analysis',
      subtitle: 'Trimmly Score weights, reward rules, review moderation & fraud',
      icon: 'ribbon-outline',
      visible: hasAdminPermission(adminScope, 'trust.view')
    },
    {
      key: 'workforce_control',
      title: 'Workforce Management',
      subtitle: 'Location & Attendance Settings, master switch & salon overrides',
      icon: 'location-outline',
      visible:
        hasAdminPermission(adminScope, 'workforce.view') ||
        hasAdminPermission(adminScope, 'workforce.analytics')
    },
    {
      key: 'system_health',
      title: 'System Health & Diagnostics',
      subtitle: 'Uptime, error logs, incidents, performance & maintenance',
      icon: 'pulse-outline',
      visible: hasAdminPermission(adminScope, 'health.view')
    },
    {
      key: 'legal_compliance',
      title: 'Legal & Compliance',
      subtitle: 'Policies, versions, acceptances, DSARs, grievances & checklist',
      icon: 'document-lock-outline',
      visible: hasAdminPermission(adminScope, 'legal.view')
    },
    {
      key: 'testing_center',
      title: 'Testing Center',
      subtitle: 'Staging probes, synthetic test data & release readiness',
      icon: 'flask-outline',
      visible: isStaging() && isTestingAllowed() && adminScope === 'super_admin',
      badge: 'BETA'
    },
    {
      key: 'fees',
      title: 'Payment & Convenience Fee Settings',
      subtitle: 'Online & walk-in fee toggles, ₹0 test mode, history',
      icon: 'cash-outline',
      visible:
        hasAdminPermission(adminScope, 'fees.configure') ||
        hasAdminPermission(adminScope, 'payments.view')
    },
    {
      key: 'categories',
      title: 'Service Categories',
      subtitle: "Manage Men's, Women's & Unisex catalog groups",
      icon: 'grid-outline',
      visible: hasAdminPermission(adminScope, 'shops.view')
    },
    {
      key: 'staff',
      title: 'Staff Barbers',
      subtitle: `${barbersCount} barbers & chairs across shops`,
      icon: 'cut-outline',
      visible:
        hasAdminPermission(adminScope, 'shops.view') ||
        hasAdminPermission(adminScope, 'accounts.view')
    },
    {
      key: 'audit',
      title: 'Audit Trail',
      subtitle: 'Filter platform events & account changes',
      icon: 'document-text-outline',
      visible: hasAdminPermission(adminScope, 'audit.view')
    },
    {
      key: 'tickets',
      title: 'Support Desk',
      subtitle: 'Disputes, shop inquiries & ticket resolution',
      icon: 'help-buoy-outline',
      visible: hasAdminPermission(adminScope, 'support.manage'),
      badge: openTicketsCount > 0 ? `${openTicketsCount} open` : undefined,
      badgeDanger: openTicketsCount > 0
    },
    {
      key: 'profile',
      title: 'My Profile',
      subtitle: `${adminName} • ${adminEmail}`,
      icon: 'person-outline',
      visible: true
    }
  ];

  const items = allItems.filter(i => i.visible);

  return (
    <Screen scroll bottomPadding={tabBarHeight + bottomInset} edges={['left', 'right']}>
      <AppText variant="title" weight="800" color="primary">
        More
      </AppText>
      <AppText variant="caption" color="secondary" style={styles.subtitle}>
        Operations tools, logs, support tickets, and administrator profile.
      </AppText>

      <Card padding={0} style={styles.listCard}>
        {items.map((item, idx) => (
          <TouchableOpacity
            key={item.key}
            accessibilityRole="button"
            accessibilityLabel={item.title}
            activeOpacity={0.85}
            onPress={() => onNavigateSubScreen(item.key)}
            style={[
              styles.row,
              {
                borderBottomWidth: idx === items.length - 1 ? 0 : 1,
                borderBottomColor: theme.colors.borderSubtle
              }
            ]}
          >
            <View
              style={[
                styles.iconBox,
                {
                  backgroundColor: theme.colors.accentSoft,
                  borderColor: theme.colors.accentBorder,
                  borderRadius: theme.radius.md
                }
              ]}
            >
              <Ionicons name={item.icon} size={20} color={theme.colors.ink} />
            </View>

            <View style={styles.textCol}>
              <AppText variant="body" weight="700" color="primary">
                {item.title}
              </AppText>
              <AppText variant="caption" color="secondary" numberOfLines={1} style={styles.rowSub}>
                {item.subtitle}
              </AppText>
            </View>

            {item.badge ? (
              <StatusPill label={item.badge} tone={item.badgeDanger ? 'danger' : 'accent'} />
            ) : null}

            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </TouchableOpacity>
        ))}
      </Card>

      <WebsiteLink page="home" label="Visit trimmly.in" />
      <WebsiteLink page="admin" label="Admin web (staging)" />
      <Button
        label="Sign Out"
        icon="log-out-outline"
        variant="danger"
        size="lg"
        fullWidth
        onPress={onSignOut}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  subtitle: {
    marginTop: 2,
    marginBottom: 16
  },
  listCard: {
    overflow: 'hidden',
    marginBottom: 16
  },
  row: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12
  },
  iconBox: {
    width: 38,
    height: 38,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  textCol: {
    flex: 1,
    minWidth: 0
  },
  rowSub: {
    marginTop: 2
  }
});
