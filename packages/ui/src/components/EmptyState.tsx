import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { IoniconName, usePreferences, useTheme } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';

export interface EmptyStateProps {
  title: string;
  subtitle?: string;
  icon?: IoniconName;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function EmptyState({
  title,
  subtitle,
  icon = 'albums-outline',
  actionLabel,
  onAction,
  style
}: EmptyStateProps) {
  const theme = useTheme();
  const { t } = usePreferences();

  return (
    <Card muted style={[styles.card, style]}>
      <View
        style={[
          styles.iconCircle,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border
          }
        ]}
      >
        <Ionicons name={icon} size={26} color={theme.colors.ink} />
      </View>

      <AppText variant="subheading" weight="700" color="primary" align="center">
        {t(title)}
      </AppText>

      {subtitle ? (
        <AppText variant="caption" color="secondary" align="center" style={styles.subtitle}>
          {t(subtitle)}
        </AppText>
      ) : null}

      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          onPress={onAction}
          variant="primary"
          size="sm"
          style={styles.actionBtn}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 18
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12
  },
  subtitle: {
    marginTop: 6,
    maxWidth: 280
  },
  actionBtn: {
    marginTop: 14
  }
});
