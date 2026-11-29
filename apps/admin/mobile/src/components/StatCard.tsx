import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { adminTheme } from '../theme';

export type AdminIconName = React.ComponentProps<typeof Ionicons>['name'];

export interface StatCardProps {
  label: string;
  value: string | number;
  subLabel?: string;
  accentColor?: string;
  iconName?: AdminIconName;
  highlightBorder?: boolean;
}

export function StatCard({
  label,
  value,
  subLabel,
  accentColor = adminTheme.textPrimary,
  iconName,
  highlightBorder = false
}: StatCardProps) {
  return (
    <View style={[styles.card, highlightBorder && styles.cardHighlight]}>
      <View style={styles.topRow}>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        {iconName ? (
          <Ionicons name={iconName} size={14} color={accentColor} />
        ) : null}
      </View>

      <Text
        style={[styles.value, { color: accentColor }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>

      {subLabel ? (
        <Text style={styles.subLabel} numberOfLines={1}>
          {subLabel}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: '46%',
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.lg,
    borderWidth: 1,
    borderColor: adminTheme.border,
    paddingHorizontal: 13,
    paddingVertical: 12
  },
  cardHighlight: {
    borderColor: adminTheme.accentBorder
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
    color: adminTheme.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4
  },
  value: {
    fontSize: 21,
    fontWeight: '800',
    fontVariant: ['tabular-nums']
  },
  subLabel: {
    marginTop: 4,
    fontSize: 11,
    fontWeight: '600',
    color: adminTheme.textMuted
  }
});
