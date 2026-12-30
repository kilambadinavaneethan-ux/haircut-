import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, PanResponder, useWindowDimensions } from 'react-native';
import {
  FLOATING_MENU_LAYOUT,
  FLOATING_MENU_TIMINGS,
  getFloatingMenuWidth
} from './customerMenuConfig';

export interface UseFloatingMenuOptions {
  animationsActive: boolean;
  onBeforeClose?: () => void;
}

export interface UseFloatingMenuResult {
  isOpen: boolean;
  rendered: boolean;
  panelWidth: number;
  progress: Animated.Value;
  translateX: Animated.AnimatedInterpolation<number>;
  scale: Animated.AnimatedInterpolation<number>;
  backdropOpacity: Animated.AnimatedInterpolation<number>;
  panHandlers: Record<string, unknown>;
  open: () => void;
  close: (onClosed?: () => void) => void;
  toggle: () => void;
}

/**
 * Manages the Style No. 8 Floating Side Panel animation, drag-to-close gesture,
 * and Android hardware back priority without blocking carousels, maps, or modals.
 */
export function useFloatingMenu({
  animationsActive
}: UseFloatingMenuOptions): UseFloatingMenuResult {
  const { width: screenWidth } = useWindowDimensions();
  const panelWidth = getFloatingMenuWidth(screenWidth);
  const closedOffset = -(panelWidth + FLOATING_MENU_LAYOUT.outerMargin * 2);

  const [isOpen, setIsOpen] = useState(false);
  const [rendered, setRendered] = useState(false);

  const progress = useRef(new Animated.Value(0)).current; // 0 = closed, 1 = open
  const animRef = useRef<Animated.CompositeAnimation | null>(null);
  const panelWidthRef = useRef(panelWidth);
  panelWidthRef.current = panelWidth;

  const stopActive = () => {
    animRef.current?.stop();
    animRef.current = null;
  };

  const open = useCallback(() => {
    stopActive();
    setRendered(true);
    setIsOpen(true);

    if (!animationsActive) {
      progress.setValue(1);
      return;
    }

    const anim = Animated.spring(progress, {
      toValue: 1,
      tension: 66,
      friction: 10,
      useNativeDriver: true
    });
    animRef.current = anim;
    anim.start();
  }, [animationsActive, progress]);

  const close = useCallback(
    (onClosed?: () => void) => {
      stopActive();
      setIsOpen(false);

      if (!animationsActive) {
        progress.setValue(0);
        setRendered(false);
        onClosed?.();
        return;
      }

      const anim = Animated.timing(progress, {
        toValue: 0,
        duration: FLOATING_MENU_TIMINGS.closeMs,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true
      });
      animRef.current = anim;
      anim.start(({ finished }) => {
        if (finished) {
          setRendered(false);
          onClosed?.();
        }
      });
    },
    [animationsActive, progress]
  );

  const toggle = useCallback(() => {
    if (isOpen) close();
    else open();
  }, [close, isOpen, open]);

  // Android hardware back button closes floating menu FIRST
  useEffect(() => {
    if (!isOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [close, isOpen]);

  useEffect(() => {
    return () => stopActive();
  }, []);

  // Drag left interactively to close (does not steal vertical scroll!)
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gs) =>
          gs.dx < -10 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.4,
        onPanResponderMove: (_, gs) => {
          if (gs.dx >= 0) {
            progress.setValue(1);
            return;
          }
          const frac = Math.max(0, Math.min(1, 1 + gs.dx / Math.max(180, panelWidthRef.current)));
          progress.setValue(frac);
        },
        onPanResponderRelease: (_, gs) => {
          if (gs.dx < -70 || gs.vx < -0.55) {
            close();
          } else {
            open();
          }
        },
        onPanResponderTerminate: () => {
          open();
        }
      }),
    [close, open, progress]
  );

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [closedOffset, 0]
  });
  const scale = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1]
  });
  const backdropOpacity = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1]
  });

  return {
    isOpen,
    rendered,
    panelWidth,
    progress,
    translateX,
    scale,
    backdropOpacity,
    panHandlers: panResponder.panHandlers as Record<string, unknown>,
    open,
    close,
    toggle
  };
}
