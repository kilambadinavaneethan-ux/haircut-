import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { staffTheme } from '../theme';
import type { StaffIconName } from './StatCard';

export interface DetailRowProps {
  label: string;
  value?: string | null;
  iconName?: StaffIconName;
  locked?: boolean;
  badge?: string;
  actionLabel?: string;
  actionIconName?: StaffIconName;
  onActionPress?: () => void;
  isLast?: boolean;
  children?: React.ReactNode;
}

/**
 * Structured key-value row for Profile and Shop detail cards.
 */
export function DetailRow({
  label,
  value,
  iconName,
  locked = false,
  badge,
  actionLabel,
  actionIconName,
  onActionPress,
  isLast = false,
  children
}: DetailRowProps) {
  return (
    <View style={[styles.row, !isLast && styles.rowBorder]}>
      <View style={styles.labelLine}>
        <View style={styles.labelLeft}>
          {iconName ? (
            <Ionicons name={iconName} size={14} color={staffTheme.textMuted} />
          ) : null}
          <Text style={styles.label}>{label}</Text>
          {locked ? (
            <View style={styles.lockBadge}>
              <Ionicons
                name="lock-closed"
                size={11}
                color={staffTheme.textMuted}
              />
            </View>
          ) : null}
        </View>

        {badge ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ) : null}
      </View>

      {children ? (
        <View style={styles.childrenWrap}>{children}</View>
      ) : (
        <View style={styles.valueRow}>
          <Text style={styles.value} selectable>
            {value && value.trim().length > 0 ? value : 'Not set'}
          </Text>
          {onActionPress && actionLabel ? (
            <TouchableOpacity
              style={styles.actionBtn}
              onPress={onActionPress}
              activeOpacity={0.8}
            >
              {actionIconName ? (
                <Ionicons
                  name={actionIconName}
                  size={13}
                  color={staffTheme.accent}
                />
              ) : null}
              <Text style={styles.actionText}>{actionLabel}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingVertical: 11
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: staffTheme.borderSubtle
  },
  labelLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
    gap: 8
  },
  labelLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: staffTheme.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5
  },
  lockBadge: {
    paddingHorizontal: 4,
    paddingVertical: 1
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: staffTheme.radii.pill,
    backgroundColor: staffTheme.accentSoft,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: staffTheme.accent
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  value: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: staffTheme.textPrimary
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: staffTheme.radii.sm,
    backgroundColor: staffTheme.accentSoft,
    borderWidth: 1,
    borderColor: staffTheme.accentBorder
  },
  actionText: {
    fontSize: 12,
    fontWeight: '700',
    color: staffTheme.accent
  },
  childrenWrap: {
    marginTop: 2
  }
});
