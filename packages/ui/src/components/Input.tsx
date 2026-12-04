import React, { useState } from 'react';
import {
  StyleProp,
  StyleSheet,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
  ViewStyle
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { IoniconName, useTheme } from '../theme';
import { AppText } from './AppText';

export interface InputProps extends TextInputProps {
  label?: string;
  helperText?: string;
  errorText?: string;
  leftIcon?: IoniconName;
  containerStyle?: StyleProp<ViewStyle>;
}

export function Input({
  label,
  helperText,
  errorText,
  leftIcon,
  secureTextEntry,
  containerStyle,
  style,
  onFocus,
  onBlur,
  ...rest
}: InputProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  const borderColor = errorText
    ? theme.colors.status.danger.solid
    : focused
      ? theme.colors.ink
      : theme.colors.borderStrong;

  return (
    <View style={[styles.wrap, containerStyle]}>
      {label ? (
        <AppText variant="micro" weight="800" color="muted" style={styles.label}>
          {label.toUpperCase()}
        </AppText>
      ) : null}

      <View
        style={[
          styles.fieldRow,
          {
            backgroundColor: theme.colors.surface,
            borderColor,
            borderRadius: theme.radius.md
          }
        ]}
      >
        {leftIcon ? (
          <Ionicons
            name={leftIcon}
            size={18}
            color={focused ? theme.colors.ink : theme.colors.textMuted}
            style={styles.leftIcon}
          />
        ) : null}

        <TextInput
          style={[styles.input, { color: theme.colors.text }, style]}
          placeholderTextColor={theme.colors.textMuted}
          secureTextEntry={Boolean(secureTextEntry && !revealed)}
          accessibilityLabel={rest.accessibilityLabel ?? label}
          onFocus={e => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={e => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...rest}
        />

        {secureTextEntry ? (
          <TouchableOpacity
            onPress={() => setRevealed(prev => !prev)}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            style={styles.toggleBtn}
          >
            <Ionicons
              name={revealed ? 'eye-off-outline' : 'eye-outline'}
              size={18}
              color={theme.colors.textMuted}
            />
          </TouchableOpacity>
        ) : null}
      </View>

      {errorText ? (
        <AppText variant="caption" color="danger" style={styles.feedback}>
          {errorText}
        </AppText>
      ) : helperText ? (
        <AppText variant="caption" color="muted" style={styles.feedback}>
          {helperText}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 14
  },
  label: {
    letterSpacing: 0.5,
    marginBottom: 6
  },
  fieldRow: {
    minHeight: 46,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    paddingRight: 4
  },
  leftIcon: {
    marginRight: 8
  },
  input: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 10,
    paddingRight: 8,
    fontSize: 15
  },
  toggleBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center'
  },
  feedback: {
    marginTop: 4
  }
});
