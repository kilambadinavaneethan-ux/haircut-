import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ownerTheme } from '../theme';
import type { OwnerIconName } from './StatCard';

export interface DetailRowProps {
  label: string;
  value?: string | null;
  iconName?: OwnerIconName;
  locked?: boolean;
  actionLabel?: string;
  actionIconName?: OwnerIconName;
  onActionPress?: () => void;
  isLast?: boolean;
  children?: React.ReactNode;
}

export function DetailRow({
  label,
  value,
  iconName,
  locked = false,
  actionLabel,
  actionIconName,
  onActionPress,
  isLast = false,
  children
}: DetailRowProps) {
  return (
    <View style={[styles.row, !isLast && styles.rowBorder]}>
      <View style={styles.labelLine}>
        {iconName ? (
          <Ionicons name={iconName} size={13} color={ownerTheme.textMuted} />
        ) : null}
        <Text style={styles.label}>{label}</Text>
        {locked ? (
          <Ionicons
            name="lock-closed"
            size={11}
            color={ownerTheme.textMuted}
          />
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
                  color={ownerTheme.accent}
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
    paddingVertical: 10
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: ownerTheme.borderSubtle
  },
  labelLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: ownerTheme.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  value: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: ownerTheme.textPrimary
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accentSoft,
    borderWidth: 1,
    borderColor: ownerTheme.accentBorder
  },
  actionText: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.accent
  },
  childrenWrap: {
    marginTop: 2
  }
});
