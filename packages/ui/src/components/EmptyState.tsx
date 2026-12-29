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
    <Card
      muted
      style={[
        styles.card,
        {
          paddingVertical: theme.spacing['2xl'],
          paddingHorizontal: theme.spacing.lg
        },
        style
      ]}
    >
      <View
        style={[
          styles.iconCircle,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.borderSubtle,
            borderRadius: theme.radius.full,
            marginBottom: theme.spacing.md
          }
        ]}
      >
        <Ionicons name={icon} size={theme.iconSizes.xl} color={theme.colors.ink} />
      </View>

      <AppText variant="subheading" weight="700" color="primary" align="center">
        {t(title)}
      </AppText>

      {subtitle ? (
        <AppText
          variant="caption"
          color="secondary"
          align="center"
          style={[styles.subtitle, { marginTop: theme.spacing.xs }]}
        >
          {t(subtitle)}
        </AppText>
      ) : null}

      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          onPress={onAction}
          variant="primary"
          size="sm"
          style={[styles.actionBtn, { marginTop: theme.spacing.lg }]}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center'
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center'
  },
  subtitle: {
    maxWidth: 280
  },
  actionBtn: {
    minWidth: 140
  }
});
