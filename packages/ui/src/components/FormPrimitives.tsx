import React, { ForwardRefExoticComponent, RefAttributes, forwardRef } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatValidationSummary, UI_ERROR_COLORS } from '@quickcut/shared';
import { usePreferences, useTheme } from '../theme';
import { AppText } from './AppText';
import { Button, ButtonProps } from './Button';
import { ErrorBanner, ErrorBannerProps } from './ErrorBanner';
import { FocusableInputHandle, Input, InputProps } from './Input';

export interface FieldErrorProps {
  message?: string | null;
  style?: StyleProp<ViewStyle>;
}

export function FieldError({ message, style }: FieldErrorProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  if (!message) return null;

  const textColor =
    display.mode === 'dark' ? theme.colors.status.danger.text : UI_ERROR_COLORS.text;

  return (
    <View
      style={[styles.fieldErrorRow, style]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <Ionicons name="alert-circle" size={14} color={textColor} style={styles.fieldErrorIcon} />
      <AppText variant="caption" weight="600" style={[styles.fieldErrorText, { color: textColor }]}>
        {message}
      </AppText>
    </View>
  );
}

export const FormInput: ForwardRefExoticComponent<
  InputProps & RefAttributes<FocusableInputHandle>
> = forwardRef<FocusableInputHandle, InputProps>(function FormInput(props, ref) {
  return <Input ref={ref} {...props} />;
});

export const PasswordInput: ForwardRefExoticComponent<
  InputProps & RefAttributes<FocusableInputHandle>
> = forwardRef<FocusableInputHandle, InputProps>(function PasswordInput(
  { leftIcon = 'lock-closed-outline', autoCapitalize = 'none', autoCorrect = false, ...rest },
  ref
) {
  return (
    <Input
      ref={ref}
      leftIcon={leftIcon}
      secureTextEntry
      autoCapitalize={autoCapitalize}
      autoCorrect={autoCorrect}
      {...rest}
    />
  );
});

export function FormErrorBanner(props: ErrorBannerProps) {
  return <ErrorBanner {...props} />;
}

export interface ValidationSummaryProps {
  errorCount: number;
  message?: string;
  style?: StyleProp<ViewStyle>;
}

export function ValidationSummary({ errorCount, message, style }: ValidationSummaryProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  if (errorCount <= 0 && !message) return null;

  const isDark = display.mode === 'dark';
  const borderColor = isDark ? theme.colors.status.danger.border : UI_ERROR_COLORS.border;
  const bg = isDark ? theme.colors.status.danger.bg : UI_ERROR_COLORS.background;
  const textColor = isDark ? theme.colors.status.danger.text : UI_ERROR_COLORS.text;
  const summaryText = message ?? formatValidationSummary(errorCount, 'en');

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.summaryBox,
        {
          backgroundColor: bg,
          borderColor,
          borderRadius: theme.radius.md
        },
        style
      ]}
    >
      <Ionicons name="warning" size={18} color={textColor} />
      <AppText variant="caption" weight="700" style={[styles.summaryText, { color: textColor }]}>
        {summaryText}
      </AppText>
    </View>
  );
}

export interface SubmitButtonProps extends ButtonProps {
  loadingLabel?: string;
}

export function SubmitButton({ label, loadingLabel, loading, ...rest }: SubmitButtonProps) {
  return (
    <Button label={loading && loadingLabel ? loadingLabel : label} loading={loading} {...rest} />
  );
}

const styles = StyleSheet.create({
  fieldErrorRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 5,
    marginTop: 4
  },
  fieldErrorIcon: {
    marginTop: 1
  },
  fieldErrorText: {
    flex: 1,
    lineHeight: 16
  },
  summaryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    marginBottom: 12
  },
  summaryText: {
    flex: 1,
    lineHeight: 18
  }
});
