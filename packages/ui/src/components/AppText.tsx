import React from 'react';
import { StyleProp, Text, TextProps, TextStyle } from 'react-native';
import { useTheme } from '../theme';

export type AppTextVariant =
  'display' | 'title' | 'heading' | 'subheading' | 'body' | 'caption' | 'micro';

export type AppTextColor =
  | 'primary'
  | 'secondary'
  | 'muted'
  | 'inverse'
  | 'ink'
  | 'onInk'
  | 'accent'
  | 'onAccent'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info';

export interface AppTextProps extends TextProps {
  variant?: AppTextVariant;
  color?: AppTextColor;
  weight?: TextStyle['fontWeight'];
  align?: TextStyle['textAlign'];
  style?: StyleProp<TextStyle>;
}

export function AppText({
  variant = 'body',
  color = 'primary',
  weight,
  align,
  style,
  children,
  ...rest
}: AppTextProps) {
  const theme = useTheme();
  const typeToken = theme.typography[variant];

  const colorMap: Record<AppTextColor, string> = {
    primary: theme.colors.text,
    secondary: theme.colors.textSecondary,
    muted: theme.colors.textMuted,
    inverse: theme.colors.textInverse,
    ink: theme.colors.ink,
    onInk: theme.colors.onInk,
    accent: theme.colors.accent,
    onAccent: theme.colors.onAccent,
    success: theme.colors.status.success.text,
    warning: theme.colors.status.warning.text,
    danger: theme.colors.status.danger.text,
    info: theme.colors.status.info.text
  };

  return (
    <Text
      style={[
        {
          fontSize: typeToken.fontSize,
          fontWeight: weight ?? typeToken.fontWeight,
          lineHeight: typeToken.lineHeight,
          color: colorMap[color],
          textAlign: align
        },
        style
      ]}
      {...rest}
    >
      {children}
    </Text>
  );
}
