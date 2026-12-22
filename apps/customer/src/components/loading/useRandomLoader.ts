/**
 * Hook that picks ONE animation & contextual message per loading event.
 * - Never switches animation during re-renders of an active loading event.
 * - Respects AccessibilityInfo.isReduceMotionEnabled().
 * - Pauses animations when the app enters background via AppState.
 * - Optional delayMs prevents flashing large loaders for <200ms operations.
 */
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, type AppStateStatus } from 'react-native';
import type { Language } from '@quickcut/shared';
import { selectNextLoadingAnimation } from './LoadingAnimationManager';
import type { LoadingAnimationId, LoadingContextKey } from './LoadingAnimationRegistry';
import { getContextualLoadingMessage } from './LoadingMessages';

export interface UseRandomLoaderOptions {
  visible?: boolean;
  context?: LoadingContextKey;
  random?: boolean;
  animationName?: LoadingAnimationId;
  hasRealProgress?: boolean;
  language?: Language;
  delayMs?: number;
}

export interface RandomLoaderState {
  animationId: LoadingAnimationId;
  message: string;
  shouldRender: boolean;
  isActive: boolean;
  reducedMotion: boolean;
}

export function useRandomLoader({
  visible = true,
  context = 'general',
  random = true,
  animationName,
  hasRealProgress = false,
  language = 'en',
  delayMs = 0
}: UseRandomLoaderOptions = {}): RandomLoaderState {
  const [reducedMotion, setReducedMotion] = useState(false);
  const [appActive, setAppActive] = useState<boolean>(
    (AppState.currentState || 'active') === 'active'
  );
  const [delayedShow, setDelayedShow] = useState(delayMs <= 0 && visible);

  const prevVisibleRef = useRef<boolean>(false);
  const lockedAnimRef = useRef<LoadingAnimationId | null>(null);
  const lockedMsgRef = useRef<string | null>(null);

  // Pick once when visible transitions false -> true (or first mount while visible)
  if (visible && (!prevVisibleRef.current || lockedAnimRef.current === null)) {
    lockedAnimRef.current =
      animationName ??
      (random
        ? selectNextLoadingAnimation(context, hasRealProgress)
        : selectNextLoadingAnimation(context, hasRealProgress));
    lockedMsgRef.current = getContextualLoadingMessage(context, language);
  }
  prevVisibleRef.current = visible;

  // Keep locked message updated only if user switched language while idle or keep current event stable
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(v => {
        if (active) setReducedMotion(Boolean(v));
      })
      .catch(() => undefined);

    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      setAppActive(state === 'active');
    });

    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (!visible) {
      setDelayedShow(false);
      return;
    }
    if (delayMs <= 0) {
      setDelayedShow(true);
      return;
    }
    const timer = setTimeout(() => {
      setDelayedShow(true);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [delayMs, visible]);

  const animationId: LoadingAnimationId =
    animationName ?? lockedAnimRef.current ?? 'spinner_arc';

  return {
    animationId,
    message: lockedMsgRef.current ?? getContextualLoadingMessage(context, language),
    shouldRender: visible && delayedShow,
    isActive: visible && delayedShow && appActive,
    reducedMotion
  };
}
