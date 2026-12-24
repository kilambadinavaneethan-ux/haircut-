import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { IoniconName, usePreferences, useTheme } from '../theme';
import { AppText } from './AppText';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'accent';

export interface StatusPillProps {
  label: string;
  tone?: StatusTone;
  icon?: IoniconName;
  style?: StyleProp<ViewStyle>;
}

export function StatusPill({ label, tone = 'neutral', icon, style }: StatusPillProps) {
  const theme = useTheme();
  const { t } = usePreferences();
  const localizedLabel = t(label);

  const palette =
    tone === 'neutral'
      ? {
          bg: theme.colors.surfaceMuted,
          border: theme.colors.border,
          text: theme.colors.textSecondary
        }
      : tone === 'accent'
        ? {
            bg: theme.colors.accentSoft,
            border: theme.colors.accentBorder,
            text: theme.colors.ink
          }
        : theme.colors.status[tone];

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={localizedLabel}
      style={[
        styles.pill,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderRadius: theme.radius.full
        },
        style
      ]}
    >
      {icon ? <Ionicons name={icon} size={12} color={palette.text} /> : null}
      <AppText variant="micro" weight="800" style={{ color: palette.text, flexShrink: 1 }}>
        {localizedLabel}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    maxWidth: '100%',
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1
  }
});
