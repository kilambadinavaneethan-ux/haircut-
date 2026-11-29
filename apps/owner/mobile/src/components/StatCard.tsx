import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ownerTheme } from '../theme';

export type OwnerIconName = React.ComponentProps<typeof Ionicons>['name'];

export interface StatCardProps {
  label: string;
  value: string | number;
  subLabel?: string;
  accentColor?: string;
  iconName?: OwnerIconName;
  iconColor?: string;
  highlightBorder?: boolean;
}

export function StatCard({
  label,
  value,
  subLabel,
  accentColor = ownerTheme.textPrimary,
  iconName,
  iconColor,
  highlightBorder = false
}: StatCardProps) {
  return (
    <View style={[styles.card, highlightBorder && styles.cardHighlight]}>
      <View style={styles.topRow}>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        {iconName ? (
          <Ionicons
            name={iconName}
            size={15}
            color={iconColor ?? accentColor}
          />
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
    backgroundColor: ownerTheme.surface,
    borderRadius: ownerTheme.radii.lg,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    paddingHorizontal: 14,
    paddingVertical: 13
  },
  cardHighlight: {
    borderColor: ownerTheme.accentBorder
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
    color: ownerTheme.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4
  },
  value: {
    fontSize: 22,
    fontWeight: '800',
    fontVariant: ['tabular-nums']
  },
  subLabel: {
    marginTop: 4,
    fontSize: 11,
    fontWeight: '600',
    color: ownerTheme.textMuted
  }
});
