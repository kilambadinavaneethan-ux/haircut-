import React from 'react';
import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { IoniconName, useTheme } from '../theme';
import { AppText } from './AppText';

export interface DetailRowProps {
  label: string;
  value: string;
  icon?: IoniconName;
  selectable?: boolean;
  locked?: boolean;
  actionLabel?: string;
  actionIconName?: IoniconName;
  onActionPress?: () => void;
  children?: React.ReactNode;
  isLast?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function DetailRow({
  label,
  value,
  icon,
  selectable = false,
  locked = false,
  actionLabel,
  actionIconName,
  onActionPress,
  children,
  isLast = false,
  onPress,
  style
}: DetailRowProps) {
  const theme = useTheme();

  const content = (
    <View
      style={[
        styles.row,
        {
          paddingVertical: theme.spacing.md,
          borderBottomWidth: isLast ? 0 : 1,
          borderBottomColor: theme.colors.borderSubtle
        },
        style
      ]}
    >
      {icon ? (
        <View
          style={[
            styles.iconBox,
            {
              backgroundColor: theme.colors.surfaceMuted,
              borderRadius: theme.radius.sm
            }
          ]}
        >
          <Ionicons name={icon} size={16} color={theme.colors.ink} />
        </View>
      ) : null}

      <View style={styles.textCol}>
        <AppText variant="micro" weight="700" color="muted" style={styles.label}>
          {label.toUpperCase()}
        </AppText>
        {children ?? (
          <AppText variant="body" weight="600" color="primary" selectable={selectable}>
            {value}
          </AppText>
        )}
      </View>

      {actionLabel && onActionPress ? (
        <TouchableOpacity
          onPress={onActionPress}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          style={[
            styles.trailingBtn,
            {
              backgroundColor: theme.colors.accentSoft,
              borderColor: theme.colors.accentBorder,
              borderRadius: theme.radius.full
            }
          ]}
        >
          {actionIconName ? (
            <Ionicons name={actionIconName} size={14} color={theme.colors.ink} />
          ) : null}
          <AppText variant="caption" weight="700" color="ink">
            {actionLabel}
          </AppText>
        </TouchableOpacity>
      ) : locked ? (
        <Ionicons name="lock-closed-outline" size={14} color={theme.colors.textMuted} />
      ) : onPress ? (
        <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
      ) : null}
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        style={styles.touchTarget}
      >
        {content}
      </TouchableOpacity>
    );
  }

  return content;
}

const styles = StyleSheet.create({
  touchTarget: {
    minHeight: 44
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  iconBox: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center'
  },
  textCol: {
    flex: 1,
    minWidth: 0
  },
  label: {
    letterSpacing: 0.4,
    marginBottom: 2
  },
  trailingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
    borderWidth: 1
  }
});
