import React from 'react';
import {
  ActivityIndicator,
  DimensionValue,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle
} from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';

export interface LoadingStateProps {
  message?: string;
  size?: 'small' | 'large';
  style?: StyleProp<ViewStyle>;
}

export function LoadingState({ message = 'Loading...', size = 'small', style }: LoadingStateProps) {
  const theme = useTheme();

  return (
    <View accessibilityRole="progressbar" style={[styles.loadingWrap, style]}>
      <ActivityIndicator size={size} color={theme.colors.ink} />
      {message ? (
        <AppText variant="caption" color="secondary" style={styles.loadingText}>
          {message}
        </AppText>
      ) : null}
    </View>
  );
}

export interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export function Skeleton({ width = '100%', height = 16, borderRadius, style }: SkeletonProps) {
  const theme = useTheme();

  return (
    <View
      style={[
        {
          width,
          height,
          borderRadius: borderRadius ?? theme.radius.sm,
          backgroundColor: theme.colors.surfaceSubtle
        },
        style
      ]}
    />
  );
}

const styles = StyleSheet.create({
  loadingWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    gap: 8
  },
  loadingText: {
    marginTop: 2
  }
});
