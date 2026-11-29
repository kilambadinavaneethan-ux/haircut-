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
import { SectionCard } from '../components/SectionCard';
import { AdminUser } from '../hooks/useAdminData';

export interface ProfileScreenProps {
  adminUser: AdminUser;
  bottomInset: number;
  onBack: () => void;
  onSignOut: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'QA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ProfileScreen({
  adminUser,
  bottomInset,
  onBack,
  onSignOut
}: ProfileScreenProps) {
  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: FLOATING_TAB_BAR_HEIGHT + bottomInset + 24 }
      ]}
      showsVerticalScrollIndicator={false}
    >
      <TouchableOpacity style={styles.backBar} onPress={onBack}>
        <Ionicons name="arrow-back" size={16} color={adminTheme.accent} />
        <Text style={styles.backText}>Back to More</Text>
      </TouchableOpacity>

      <View style={styles.identityCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarInitials}>
            {getInitials(adminUser.name)}
          </Text>
        </View>
        <Text style={styles.name}>{adminUser.name}</Text>
        <View style={styles.roleBadge}>
          <Ionicons
            name="shield-checkmark-outline"
            size={13}
            color={adminTheme.accent}
          />
          <Text style={styles.roleText}>
            Platform Administrator ({adminUser.role.toUpperCase()})
          </Text>
        </View>
      </View>

      <SectionCard title="Administrator details">
        <View style={styles.row}>
          <Text style={styles.label}>FULL NAME</Text>
          <Text style={styles.value}>{adminUser.name}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>EMAIL (READ-ONLY)</Text>
          <Text style={styles.value} selectable>
            {adminUser.email}
          </Text>
        </View>
        <View style={[styles.row, styles.rowLast]}>
          <Text style={styles.label}>ACCOUNT ID</Text>
          <Text style={styles.value} selectable>
            {adminUser.id}
          </Text>
        </View>
      </SectionCard>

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
    paddingTop: 12
  },
  backBar: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.accentSoft,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder,
    marginBottom: 14
  },
  backText: {
    fontSize: 12,
    fontWeight: '700',
    color: adminTheme.accent
  },
  identityCard: {
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.xl,
    borderWidth: 1,
    borderColor: adminTheme.border,
    paddingVertical: 22,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginBottom: 14
  },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: adminTheme.surface2,
    borderWidth: 2,
    borderColor: adminTheme.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10
  },
  avatarInitials: {
    fontSize: 22,
    fontWeight: '800',
    color: adminTheme.accent
  },
  name: {
    fontSize: 19,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 8,
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: adminTheme.radii.pill,
    backgroundColor: adminTheme.accentSoft,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder
  },
  roleText: {
    fontSize: 11,
    fontWeight: '800',
    color: adminTheme.accent
  },
  row: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: adminTheme.borderSubtle
  },
  rowLast: {
    borderBottomWidth: 0
  },
  label: {
    fontSize: 10,
    fontWeight: '800',
    color: adminTheme.textMuted,
    letterSpacing: 0.5,
    marginBottom: 3
  },
  value: {
    fontSize: 14,
    fontWeight: '600',
    color: adminTheme.textPrimary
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
