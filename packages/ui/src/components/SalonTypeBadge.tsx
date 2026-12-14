import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getSalonTypeBadge, type SalonType } from '@quickcut/shared';
import { usePreferences, useTheme } from '../theme';
import { AppText } from './AppText';

export interface SalonTypeBadgeProps {
  salonType?: SalonType | string | null;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function SalonTypeBadge({ salonType, compact = false, style }: SalonTypeBadgeProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const meta = getSalonTypeBadge(salonType, display.language);
  const label = compact ? meta.shortLabel : meta.localizedLabel;

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={meta.localizedLabel}
      style={[
        styles.badge,
        {
          backgroundColor: theme.mode === 'dark' ? theme.colors.surfaceMuted : meta.bgColor,
          borderColor: theme.mode === 'dark' ? meta.color : meta.borderColor,
          borderRadius: theme.radius.full
        },
        style
      ]}
    >
      <Ionicons name={meta.icon} size={12} color={meta.color} />
      <AppText variant="micro" weight="800" style={{ color: meta.color }} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    alignSelf: 'flex-start'
  }
});
