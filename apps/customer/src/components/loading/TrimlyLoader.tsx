import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { AppText, usePreferences, useTheme } from '@quickcut/ui';
import { TrimlyAnimationView } from './animations';
import {
  type LoadingAnimationId,
  type LoadingContextKey,
  LOADING_SIZES,
  TRIMLY_LOADING_THEME
} from './LoadingAnimationRegistry';
import { useRandomLoader } from './useRandomLoader';

export type TrimlyLoaderType = 'button' | 'inline' | 'section' | 'popup' | 'fullscreen';

export interface TrimlyLoaderProps {
  visible?: boolean;
  size?: number;
  type?: TrimlyLoaderType;
  context?: LoadingContextKey;
  message?: string;
  showMessage?: boolean;
  progress?: number;
  random?: boolean;
  animationName?: LoadingAnimationId;
  colorOverride?: string;
  darkModeOverride?: boolean;
  delayMs?: number;
  accessibilityLabel?: string;
  style?: ViewStyle;
}

export function TrimlyLoader({
  visible = true,
  size,
  type = 'section',
  context = 'general',
  message,
  showMessage,
  progress,
  random = true,
  animationName,
  colorOverride,
  darkModeOverride,
  delayMs = 0,
  accessibilityLabel,
  style
}: TrimlyLoaderProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const language = display.language;
  const darkMode = darkModeOverride ?? theme.mode === 'dark';
  const pal = darkMode ? TRIMLY_LOADING_THEME.dark : TRIMLY_LOADING_THEME.light;
  const hasRealProgress = typeof progress === 'number' && Number.isFinite(progress);

  const state = useRandomLoader({
    visible,
    context: hasRealProgress ? 'determinate' : context,
    random,
    animationName,
    hasRealProgress,
    language,
    delayMs
  });

  if (!state.shouldRender) return null;

  const resolvedSize = size ?? LOADING_SIZES[type];
  const displayMessage = message ?? state.message;
  const shouldShowMsg = showMessage ?? (type === 'section' || type === 'popup' || type === 'fullscreen');

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel || displayMessage}
      style={[
        type === 'section' ? styles.sectionWrap : styles.inlineWrap,
        style
      ]}
    >
      <TrimlyAnimationView
        id={state.animationId}
        size={resolvedSize}
        darkMode={darkMode}
        active={state.isActive}
        reducedMotion={state.reducedMotion}
        progress={hasRealProgress ? progress : undefined}
        colorOverride={colorOverride}
      />
      {shouldShowMsg && displayMessage ? (
        <AppText
          variant={type === 'fullscreen' ? 'body' : 'caption'}
          weight="600"
          align="center"
          style={[styles.message, { color: colorOverride || pal.textSecondary }]}
        >
          {displayMessage}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  inlineWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6
  },
  sectionWrap: {
    paddingVertical: 32,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14
  },
  message: {
    maxWidth: 280,
    lineHeight: 20
  }
});
