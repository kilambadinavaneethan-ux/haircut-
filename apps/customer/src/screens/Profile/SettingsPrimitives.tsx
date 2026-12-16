import React, { useRef } from 'react';
import {
  Animated,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle
} from 'react-native';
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
            borderColor: theme.colors.border
          }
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
  badge?: string;
  trailing?: React.ReactNode;
  trailingText?: string;
  onPress?: () => void;
  destructive?: boolean;
  disabled?: boolean;
  isLast?: boolean;
  accessibilityLabel?: string;
  children?: React.ReactNode;
}

export function SettingsRow({
  icon,
  title,
  subtitle,
  badge,
  trailing,
  trailingText,
  onPress,
  destructive = false,
  disabled = false,
  isLast = false,
  accessibilityLabel,
  children
}: SettingsRowProps) {
  const theme = useTheme();
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const iconColor = destructive ? theme.colors.status.danger.text : theme.colors.textSecondary;

  const handlePressIn = () => {
    Animated.timing(scaleAnim, {
      toValue: 0.985,
      duration: 90,
      useNativeDriver: true
    }).start();
  };

  const handlePressOut = () => {
    Animated.timing(scaleAnim, {
      toValue: 1,
      duration: 120,
      useNativeDriver: true
    }).start();
  };

  const rowInner = (
    <View
      style={[
        styles.rowContainer,
        {
          borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth,
          borderBottomColor: theme.colors.borderSubtle,
          opacity: disabled ? 0.6 : 1
        }
      ]}
    >
      <View style={styles.rowMain}>
        <View style={styles.iconWrap}>
          <Ionicons name={icon} size={22} color={iconColor} />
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

        {badge ? (
          <View
            style={[
              styles.badgePill,
              {
                backgroundColor: theme.colors.accentSoft,
                borderColor: theme.colors.accentBorder
              }
            ]}
          >
            <AppText variant="micro" weight="800" color="accent" numberOfLines={1}>
              {badge}
            </AppText>
          </View>
        ) : null}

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
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        style={styles.pressable}
      >
        <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>{rowInner}</Animated.View>
      </Pressable>
    );
  }

  return rowInner;
}

const styles = StyleSheet.create({
  sectionWrap: {
    marginBottom: 12
  },
  sectionTitle: {
    letterSpacing: 0.7,
    marginBottom: 6,
    marginLeft: 4
  },
  card: {
    borderWidth: 1,
    borderRadius: 18,
    overflow: 'hidden'
  },
  pressable: {
    minHeight: 54
  },
  rowContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 54,
    justifyContent: 'center'
  },
  rowMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 30
  },
  iconWrap: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center'
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    gap: 1
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    marginLeft: 6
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
    marginTop: 10
  }
});
