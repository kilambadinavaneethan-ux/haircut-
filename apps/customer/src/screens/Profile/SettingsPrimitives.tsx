import React from 'react';
import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, type IoniconName, useTheme } from '@quickcut/ui';

interface SettingsSectionProps {
  title?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function SettingsSection({ title, children, style }: SettingsSectionProps) {
  const theme = useTheme();

  return (
    <View style={[styles.sectionWrap, style]}>
      {title ? (
        <AppText variant="micro" weight="700" color="muted" style={styles.sectionTitle}>
          {title.toUpperCase()}
        </AppText>
      ) : null}
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: theme.radius.xl
          },
          theme.shadows.sm
        ]}
      >
        {children}
      </View>
    </View>
  );
}

interface SettingsRowProps {
  icon: IoniconName;
  title: string;
  subtitle?: string;
  trailing?: React.ReactNode;
  trailingText?: string;
  onPress?: () => void;
  destructive?: boolean;
  isLast?: boolean;
  accessibilityLabel?: string;
  children?: React.ReactNode;
}

export function SettingsRow({
  icon,
  title,
  subtitle,
  trailing,
  trailingText,
  onPress,
  destructive = false,
  isLast = false,
  accessibilityLabel,
  children
}: SettingsRowProps) {
  const theme = useTheme();
  const iconColor = destructive ? theme.colors.status.danger.text : theme.colors.textSecondary;

  const rowInner = (
    <View
      style={[
        styles.rowContainer,
        {
          borderBottomWidth: isLast ? 0 : 1,
          borderBottomColor: theme.colors.borderSubtle
        }
      ]}
    >
      <View style={styles.rowMain}>
        <View style={styles.iconWrap}>
          <Ionicons name={icon} size={20} color={iconColor} />
        </View>

        <View style={styles.textCol}>
          <AppText
            variant="body"
            weight="600"
            color={destructive ? 'danger' : 'primary'}
            numberOfLines={1}
          >
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="caption" color="secondary" numberOfLines={2}>
              {subtitle}
            </AppText>
          ) : null}
        </View>

        {trailing ? (
          <View style={styles.trailingWrap}>{trailing}</View>
        ) : trailingText ? (
          <View style={styles.trailingTextWrap}>
            <AppText variant="caption" color="muted" weight="600">
              {trailingText}
            </AppText>
            {onPress ? (
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
            ) : null}
          </View>
        ) : onPress ? (
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
        ) : null}
      </View>

      {children ? <View style={styles.extraContent}>{children}</View> : null}
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        style={styles.pressable}
      >
        {rowInner}
      </TouchableOpacity>
    );
  }

  return rowInner;
}

const styles = StyleSheet.create({
  sectionWrap: {
    marginBottom: 18
  },
  sectionTitle: {
    letterSpacing: 0.9,
    marginBottom: 8,
    marginLeft: 4
  },
  card: {
    borderWidth: 1,
    paddingHorizontal: 16
  },
  pressable: {
    minHeight: 48
  },
  rowContainer: {
    paddingVertical: 14
  },
  rowMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 28
  },
  iconWrap: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center'
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  trailingWrap: {
    marginLeft: 8,
    alignItems: 'flex-end',
    justifyContent: 'center'
  },
  trailingTextWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 8
  },
  extraContent: {
    marginTop: 12
  }
});
