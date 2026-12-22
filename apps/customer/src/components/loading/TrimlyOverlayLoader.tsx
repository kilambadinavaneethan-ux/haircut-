import React from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { AppText, Button, usePreferences, useTheme } from '@quickcut/ui';
import { TrimlyAnimationView } from './animations';
import {
  type LoadingAnimationId,
  type LoadingContextKey,
  LOADING_SIZES,
  TRIMLY_LOADING_THEME
} from './LoadingAnimationRegistry';
import { useRandomLoader } from './useRandomLoader';

export interface TrimlyOverlayLoaderProps {
  visible: boolean;
  context?: LoadingContextKey;
  message?: string;
  progress?: number;
  random?: boolean;
  animationName?: LoadingAnimationId;
  /** Default 200ms prevents flashing an overlay on very fast operations. */
  delayMs?: number;
  onCancel?: () => void;
  accessibilityLabel?: string;
}

// Single-active-overlay guard to prevent overlapping modal loaders
let activeOverlayCount = 0;

export function TrimlyOverlayLoader({
  visible,
  context = 'general',
  message,
  progress,
  random = true,
  animationName,
  delayMs = 200,
  onCancel,
  accessibilityLabel
}: TrimlyOverlayLoaderProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const language = display.language;
  const darkMode = theme.mode === 'dark';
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

  React.useEffect(() => {
    if (!state.shouldRender) return;
    activeOverlayCount += 1;
    return () => {
      activeOverlayCount = Math.max(0, activeOverlayCount - 1);
    };
  }, [state.shouldRender]);

  if (!state.shouldRender || activeOverlayCount > 1) return null;

  const displayMsg = message ?? state.message;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (onCancel) onCancel();
      }}
    >
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={accessibilityLabel || displayMsg}
        style={[
          styles.backdrop,
          { backgroundColor: darkMode ? 'rgba(10, 7, 6, 0.72)' : 'rgba(33, 28, 24, 0.56)' }
        ]}
      >
        <View
          accessibilityViewIsModal
          style={[
            styles.card,
            { backgroundColor: pal.surface, borderColor: pal.border }
          ]}
        >
          <TrimlyAnimationView
            id={state.animationId}
            size={LOADING_SIZES.popup}
            darkMode={darkMode}
            active={state.isActive}
            reducedMotion={state.reducedMotion}
            progress={hasRealProgress ? progress : undefined}
          />
          <AppText variant="body" weight="700" align="center" style={{ color: pal.text }}>
            {displayMsg}
          </AppText>
          {onCancel ? (
            <Button
              label={language === 'ta' ? 'ரத்து' : 'Cancel'}
              variant="outline"
              size="sm"
              onPress={onCancel}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28
  },
  card: {
    width: '100%',
    maxWidth: 300,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 24,
    paddingVertical: 26,
    alignItems: 'center',
    gap: 14
  }
});
