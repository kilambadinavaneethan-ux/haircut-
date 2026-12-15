import React, {
  ComponentRef,
  ForwardRefExoticComponent,
  RefAttributes,
  forwardRef,
  useImperativeHandle,
  useRef,
  useState
} from 'react';
import {
  LayoutChangeEvent,
  StyleProp,
  StyleSheet,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
  ViewStyle
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { UI_ERROR_COLORS } from '@quickcut/shared';
import { IoniconName, usePreferences, useTheme } from '../theme';
import { AppText } from './AppText';

export interface FocusableInputHandle {
  focus: () => void;
  blur?: () => void;
}

export interface InputProps extends TextInputProps {
  label?: string;
  helperText?: string;
  errorText?: string;
  leftIcon?: IoniconName;
  containerStyle?: StyleProp<ViewStyle>;
  onWrapperLayout?: (event: LayoutChangeEvent) => void;
}

export const Input: ForwardRefExoticComponent<InputProps & RefAttributes<FocusableInputHandle>> =
  forwardRef<FocusableInputHandle, InputProps>(function Input(
    {
      label,
      helperText,
      errorText,
      leftIcon,
      secureTextEntry,
      containerStyle,
      onWrapperLayout,
      style,
      onFocus,
      onBlur,
      ...rest
    },
    ref
  ) {
    const theme = useTheme();
    const { display } = usePreferences();
    const [focused, setFocused] = useState(false);
    const [revealed, setRevealed] = useState(false);
    const innerRef = useRef<ComponentRef<typeof TextInput>>(null);

    useImperativeHandle(ref, () => ({
      focus: () => innerRef.current?.focus(),
      blur: () => innerRef.current?.blur()
    }));

    const isDark = display.mode === 'dark';
    const hasError = Boolean(errorText);
    const errorAccent = isDark ? theme.colors.status.danger.solid : UI_ERROR_COLORS.border;
    const errorBg = isDark ? theme.colors.status.danger.bg : UI_ERROR_COLORS.background;
    const errorTextColor = isDark ? theme.colors.status.danger.text : UI_ERROR_COLORS.text;

    const borderColor = hasError
      ? errorAccent
      : focused
        ? theme.colors.ink
        : theme.colors.borderStrong;

    return (
      <View style={[styles.wrap, containerStyle]} onLayout={onWrapperLayout}>
        {label ? (
          <AppText variant="micro" weight="800" color="muted" style={styles.label}>
            {label.toUpperCase()}
          </AppText>
        ) : null}

        <View
          style={[
            styles.fieldRow,
            {
              backgroundColor: hasError ? errorBg : theme.colors.surface,
              borderColor,
              borderRadius: theme.radius.md
            }
          ]}
        >
          {leftIcon ? (
            <Ionicons
              name={leftIcon}
              size={18}
              color={hasError ? errorAccent : focused ? theme.colors.ink : theme.colors.textMuted}
              style={styles.leftIcon}
            />
          ) : null}

          <TextInput
            ref={innerRef}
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
          <View style={styles.errorRow} accessibilityRole="alert" accessibilityLiveRegion="polite">
            <Ionicons
              name="alert-circle"
              size={14}
              color={errorTextColor}
              style={styles.errorIcon}
            />
            <AppText
              variant="caption"
              weight="600"
              style={[styles.errorMsg, { color: errorTextColor }]}
            >
              {errorText}
            </AppText>
          </View>
        ) : helperText ? (
          <AppText variant="caption" color="muted" style={styles.feedback}>
            {helperText}
          </AppText>
        ) : null}
      </View>
    );
  });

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
  },
  errorRow: {
    marginTop: 5,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 5
  },
  errorIcon: {
    marginTop: 1
  },
  errorMsg: {
    flex: 1,
    lineHeight: 16
  }
});
