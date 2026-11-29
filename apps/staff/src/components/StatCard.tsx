import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { staffTheme } from '../theme';

export type StaffIconName = React.ComponentProps<typeof Ionicons>['name'];

export interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  accentColor?: string;
  iconName?: StaffIconName;
  iconColor?: string;
  compact?: boolean;
}

/**
 * Compact dark stat card used on both the Home dashboard and Profile metrics.
 */
export function StatCard({
  label,
  value,
  hint,
  accentColor = staffTheme.textPrimary,
  iconName,
  iconColor,
  compact = false
}: StatCardProps) {
  return (
    <View style={[styles.card, compact && styles.cardCompact]}>
      <View style={styles.topRow}>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        {iconName ? (
          <Ionicons
            name={iconName}
            size={14}
            color={iconColor ?? accentColor}
          />
        ) : null}
      </View>

      <Text
        style={[
          styles.value,
          compact && styles.valueCompact,
          { color: accentColor }
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>

      {hint ? (
        <Text style={styles.hint} numberOfLines={1}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: staffTheme.surface,
    borderRadius: staffTheme.radii.md,
    borderWidth: 1,
    borderColor: staffTheme.border,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minWidth: 0
  },
  cardCompact: {
    paddingVertical: 10
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 6
  },
  label: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: staffTheme.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4
  },
  value: {
    fontSize: 22,
    fontWeight: '800',
    fontVariant: ['tabular-nums']
  },
  valueCompact: {
    fontSize: 20
  },
  hint: {
    marginTop: 4,
    fontSize: 11,
    fontWeight: '600',
    color: staffTheme.textMuted
  }
});
