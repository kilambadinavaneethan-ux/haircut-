import React from 'react';
import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { usePreferences, useTheme } from '../theme';
import { AppText } from './AppText';

export interface ErrorBannerProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function ErrorBanner({ message, onRetry, retryLabel = 'Retry', style }: ErrorBannerProps) {
  const theme = useTheme();
  const { t } = usePreferences();

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        {
          backgroundColor: theme.colors.status.danger.bg,
          borderColor: theme.colors.status.danger.border,
          borderRadius: theme.radius.md,
          paddingHorizontal: theme.spacing.md,
          paddingVertical: theme.spacing.sm,
          gap: theme.spacing.sm
        },
        style
      ]}
    >
      <Ionicons
        name="alert-circle-outline"
        size={theme.iconSizes.md}
        color={theme.colors.status.danger.text}
        style={styles.icon}
      />
      <AppText variant="caption" weight="600" color="danger" align="left" style={styles.msg}>
        {t(message)}
      </AppText>
      {onRetry ? (
        <TouchableOpacity
          onPress={onRetry}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={t(retryLabel)}
          style={[
            styles.retryBtn,
            {
              backgroundColor: theme.colors.ink,
              borderRadius: theme.radius.sm,
              minHeight: theme.componentHeights.touchMin,
              paddingHorizontal: theme.spacing.md
            }
          ]}
        >
          <AppText variant="micro" weight="800" color="onInk">
            {t(retryLabel)}
          </AppText>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1
  },
  icon: {
    flexShrink: 0
  },
  msg: {
    flex: 1,
    minWidth: 0
  },
  retryBtn: {
    minHeight: 48,
    minWidth: 64,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
