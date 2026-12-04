import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { IoniconName, useTheme } from '../theme';
import { AppText } from './AppText';
import { Card } from './Card';

export type StatTone = 'default' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

export interface StatCardProps {
  label: string;
  value: string | number;
  subLabel?: string;
  iconName?: IoniconName;
  tone?: StatTone;
  compact?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function StatCard({
  label,
  value,
  subLabel,
  iconName,
  tone = 'default',
  compact = false,
  onPress,
  style
}: StatCardProps) {
  const theme = useTheme();

  const tonePalette = {
    default: {
      valueColor: theme.colors.text,
      iconColor: theme.colors.ink,
      iconBg: theme.colors.surfaceMuted
    },
    accent: {
      valueColor: theme.colors.ink,
      iconColor: theme.colors.ink,
      iconBg: theme.colors.accentSoft
    },
    success: {
      valueColor: theme.colors.status.success.text,
      iconColor: theme.colors.status.success.solid,
      iconBg: theme.colors.status.success.bg
    },
    warning: {
      valueColor: theme.colors.status.warning.text,
      iconColor: theme.colors.status.warning.solid,
      iconBg: theme.colors.status.warning.bg
    },
    danger: {
      valueColor: theme.colors.status.danger.text,
      iconColor: theme.colors.status.danger.solid,
      iconBg: theme.colors.status.danger.bg
    },
    info: {
      valueColor: theme.colors.status.info.text,
      iconColor: theme.colors.status.info.solid,
      iconBg: theme.colors.status.info.bg
    }
  }[tone];

  return (
    <Card
      onPress={onPress}
      highlighted={tone === 'accent'}
      padding={compact ? theme.spacing.sm : theme.spacing.md}
      accessibilityLabel={`${label}: ${value}`}
      style={[styles.card, style]}
    >
      <View style={[styles.topRow, compact && styles.topRowCompact]}>
        <AppText variant="micro" weight="700" color="muted" style={styles.label} numberOfLines={1}>
          {label.toUpperCase()}
        </AppText>
        {iconName ? (
          <View
            style={[
              styles.iconBadge,
              {
                backgroundColor: tonePalette.iconBg,
                borderRadius: theme.radius.sm
              }
            ]}
          >
            <Ionicons name={iconName} size={15} color={tonePalette.iconColor} />
          </View>
        ) : null}
      </View>

      <AppText
        variant={compact ? 'heading' : 'title'}
        weight="800"
        style={{ color: tonePalette.valueColor }}
        numberOfLines={1}
      >
        {value}
      </AppText>

      {subLabel ? (
        <AppText variant="caption" color="secondary" style={styles.subLabel} numberOfLines={1}>
          {subLabel}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 0
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8
  },
  topRowCompact: {
    marginBottom: 4
  },
  label: {
    flex: 1,
    letterSpacing: 0.5
  },
  iconBadge: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center'
  },
  subLabel: {
    marginTop: 4
  }
});
