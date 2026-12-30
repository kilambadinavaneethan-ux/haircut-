import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Button, usePreferences, useTheme } from '@quickcut/ui';
import { TrimlyLogo } from '../Brand';
import { TrimlyAnimationView } from './animations';
import {
  type LoadingAnimationId,
  type LoadingContextKey,
  LOADING_SIZES,
  TRIMLY_LOADING_THEME
} from './LoadingAnimationRegistry';
import { getSlowLoadingHint } from './LoadingMessages';
import { useRandomLoader } from './useRandomLoader';

export interface TrimlyFullScreenLoaderProps {
  visible?: boolean;
  context?: LoadingContextKey;
  message?: string;
  showLogo?: boolean;
  size?: number;
  progress?: number;
  random?: boolean;
  animationName?: LoadingAnimationId;
  slowThresholdMs?: number;
  onRetry?: () => void;
  onCancel?: () => void;
  accessibilityLabel?: string;
}

export function TrimlyFullScreenLoader({
  visible = true,
  context = 'startup',
  message,
  showLogo = true,
  size = LOADING_SIZES.fullscreen,
  progress,
  random = true,
  animationName,
  slowThresholdMs = 9000,
  onRetry,
  onCancel,
  accessibilityLabel
}: TrimlyFullScreenLoaderProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const language = display.language;
  const darkMode = theme.mode === 'dark';
  const pal = darkMode ? TRIMLY_LOADING_THEME.dark : TRIMLY_LOADING_THEME.light;
  const hasRealProgress = typeof progress === 'number' && Number.isFinite(progress);
  const [isSlow, setIsSlow] = useState(false);

  const state = useRandomLoader({
    visible,
    context: hasRealProgress ? 'determinate' : context,
    random,
    animationName,
    hasRealProgress,
    language
  });

  useEffect(() => {
    if (!visible) {
      setIsSlow(false);
      return;
    }
    const timer = setTimeout(() => setIsSlow(true), slowThresholdMs);
    return () => clearTimeout(timer);
  }, [slowThresholdMs, visible]);

  if (!state.shouldRender) return null;

  const isLogoAnim =
    state.animationId === 'rotating_trimly_logo' || state.animationId === 'golden_logo_reveal';
  const displayMsg = message ?? state.message;

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel || displayMsg}
      style={[styles.container, { backgroundColor: pal.background }]}
    >
      {showLogo && !isLogoAnim ? (
        <View style={[styles.logoBadge, { backgroundColor: pal.primaryDark }]}>
          <TrimlyLogo variant="transparent" size={44} accessibilityLabel="Trimmly" />
        </View>
      ) : null}

      <TrimlyAnimationView
        id={state.animationId}
        size={size}
        darkMode={darkMode}
        active={state.isActive}
        reducedMotion={state.reducedMotion}
        progress={hasRealProgress ? progress : undefined}
      />

      <AppText variant="body" weight="700" align="center" style={{ color: pal.text }}>
        {displayMsg}
      </AppText>

      {isSlow ? (
        <View style={styles.recoveryBox}>
          <AppText variant="caption" align="center" style={{ color: pal.textSecondary }}>
            {getSlowLoadingHint(language)}
          </AppText>
          <View style={styles.recoveryRow}>
            {onCancel ? (
              <Button
                label={language === 'ta' ? 'ரத்து' : 'Cancel'}
                variant="outline"
                size="sm"
                onPress={onCancel}
              />
            ) : null}
            {onRetry ? (
              <Button
                label={language === 'ta' ? 'மீண்டும் முயற்சி' : 'Retry'}
                variant="primary"
                size="sm"
                onPress={onRetry}
              />
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 18
  },
  logoBadge: {
    width: 68,
    height: 68,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4
  },
  recoveryBox: {
    marginTop: 8,
    maxWidth: 300,
    alignItems: 'center',
    gap: 10
  },
  recoveryRow: {
    flexDirection: 'row',
    gap: 10
  }
});
