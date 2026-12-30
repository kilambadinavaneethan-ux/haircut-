import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  PanResponder,
  Platform,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useResponsiveLayout, useTheme } from '@quickcut/ui';

export type SheetSnapState = 'normal' | 'expanded';

const DEFAULT_HERO_HEIGHT = 310;
const COMPACT_SHOW_OFFSET = 44; // Fade compact header in before cover action buttons scroll off-screen

interface SalonDetailBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Expanded hero header rendered inside the single ScrollView (cover photo, logo, address, wait info). */
  header: React.ReactNode;
  /** Compact header rendered inside the sticky overlay once the cover photo starts scrolling away. */
  compactHeader?: React.ReactNode;
  /** Sticky 4-tab bar rendered inline below the hero and docked under compactHeader when scrolled. */
  tabs?: React.ReactNode;
  /** Optional fixed footer (e.g. compact booking summary + CTA on Services tab only). */
  footer?: React.ReactNode;
  /** Unique reset key (e.g. shop ID) to reset scroll & snap state when switching salons. */
  resetKey?: string;
  /** Increment to smoothly scroll the single vertical ScrollView to the bottom (e.g. when expanding breakdown). */
  scrollToEndSignal?: number;
  children: React.ReactNode;
}

export function SalonDetailBottomSheet({
  visible,
  onClose,
  header,
  compactHeader,
  tabs,
  footer,
  resetKey,
  scrollToEndSignal = 0,
  children
}: SalonDetailBottomSheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight, short, stack, usableWidth } = useResponsiveLayout();
  const flowFooter = short || stack;

  // Constant height = windowHeight - insets.top; only transform.translateY animates for zero jumps
  const maxSheetHeight = Math.max(1, windowHeight - insets.top);
  // NORMAL state leaves ~14% backdrop visible (sheet fills ~86% of available screen height)
  const normalTranslateY = short ? 0 : Math.round(maxSheetHeight * 0.14);
  const expandedTranslateY = 0;
  const closedTranslateY = windowHeight;

  const [snapState, setSnapState] = useState<SheetSnapState>('normal');
  const [heroHeight, setHeroHeight] = useState(0);
  const [footerHeight, setFooterHeight] = useState(0);
  const [showStickyControls, setShowStickyControls] = useState(false);
  const [tabsDocked, setTabsDocked] = useState(false);

  const sheetTranslateY = useRef(new Animated.Value(windowHeight)).current;
  const scrollY = useRef(new Animated.Value(0)).current;
  const scrollViewRef = useRef<{
    scrollTo: (opts: { y: number; animated?: boolean }) => void;
    scrollToEnd?: (opts?: { animated?: boolean }) => void;
  } | null>(null);

  const snapStateRef = useRef<SheetSnapState>('normal');
  const scrollOffsetRef = useRef(0);
  const stickyVisibleRef = useRef(false);
  const tabsDockedRef = useRef(false);
  const dragStartYRef = useRef(normalTranslateY);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const normalYRef = useRef(normalTranslateY);
  normalYRef.current = normalTranslateY;
  const closedYRef = useRef(closedTranslateY);
  closedYRef.current = closedTranslateY;

  const collapseThreshold = useMemo(
    () => (heroHeight > 120 ? Math.max(120, heroHeight - 58) : DEFAULT_HERO_HEIGHT - 58),
    [heroHeight]
  );
  const collapseThresholdRef = useRef(collapseThreshold);
  collapseThresholdRef.current = collapseThreshold;

  const animateToSnap = useCallback(
    (target: SheetSnapState) => {
      snapStateRef.current = target;
      setSnapState(target);
      Animated.spring(sheetTranslateY, {
        toValue: target === 'expanded' ? expandedTranslateY : normalYRef.current,
        useNativeDriver: true,
        bounciness: 0,
        speed: 18
      }).start();
    },
    [sheetTranslateY]
  );

  const animateClose = useCallback(() => {
    Animated.timing(sheetTranslateY, {
      toValue: closedYRef.current,
      duration: 210,
      useNativeDriver: true
    }).start(({ finished }) => {
      if (finished) {
        onCloseRef.current();
      }
    });
  }, [sheetTranslateY]);

  // Open smoothly to NORMAL state; reset cleanly when closed
  useEffect(() => {
    if (visible) {
      snapStateRef.current = 'normal';
      setSnapState('normal');
      scrollOffsetRef.current = 0;
      stickyVisibleRef.current = false;
      tabsDockedRef.current = false;
      setShowStickyControls(false);
      setTabsDocked(false);
      scrollY.setValue(0);
      sheetTranslateY.setValue(closedYRef.current);
      Animated.spring(sheetTranslateY, {
        toValue: normalYRef.current,
        useNativeDriver: true,
        bounciness: 2,
        speed: 16
      }).start();
    } else {
      sheetTranslateY.stopAnimation();
      scrollY.setValue(0);
      scrollOffsetRef.current = 0;
      stickyVisibleRef.current = false;
      tabsDockedRef.current = false;
      setShowStickyControls(false);
      setTabsDocked(false);
    }
  }, [visible, scrollY, sheetTranslateY]);

  // Reset scroll & sticky state when switching to a different salon
  useEffect(() => {
    if (visible && resetKey) {
      scrollOffsetRef.current = 0;
      stickyVisibleRef.current = false;
      tabsDockedRef.current = false;
      setShowStickyControls(false);
      setTabsDocked(false);
      scrollY.setValue(0);
      scrollViewRef.current?.scrollTo({ y: 0, animated: false });
      animateToSnap('normal');
    }
  }, [resetKey, visible, scrollY, animateToSnap]);

  useEffect(() => {
    if (visible) animateToSnap(snapStateRef.current);
  }, [normalTranslateY, visible, animateToSnap]);

  useEffect(() => {
    if (!visible || scrollToEndSignal <= 0) return;
    if (snapStateRef.current === 'normal') {
      animateToSnap('expanded');
    }
    const timer = setTimeout(() => {
      scrollViewRef.current?.scrollToEnd?.({ animated: true });
    }, 80);
    return () => clearTimeout(timer);
  }, [scrollToEndSignal, visible, animateToSnap]);

  const handleFooterLayout = useCallback((event: LayoutChangeEvent) => {
    const h = Math.round(event.nativeEvent.layout.height);
    if (h > 0) {
      setFooterHeight(prev => (Math.abs(prev - h) > 2 ? h : prev));
    }
  }, []);

  const toggleSnapState = useCallback(() => {
    animateToSnap(snapStateRef.current === 'expanded' ? 'normal' : 'expanded');
  }, [animateToSnap]);

  // Handle drag gesture (smooth 1:1 finger tracking, zero conflict with inner ScrollView)
  const handlePanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          Math.abs(gesture.dy) > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.1,
        onPanResponderGrant: () => {
          sheetTranslateY.stopAnimation(value => {
            dragStartYRef.current = value;
          });
        },
        onPanResponderMove: (_evt, gesture) => {
          const next = Math.max(0, dragStartYRef.current + gesture.dy);
          sheetTranslateY.setValue(next);
        },
        onPanResponderRelease: (_evt, gesture) => {
          if (snapStateRef.current === 'expanded') {
            if (gesture.dy > 48 || gesture.vy > 0.45) {
              animateToSnap('normal');
            } else {
              animateToSnap('expanded');
            }
            return;
          }
          // Currently in NORMAL state
          if (gesture.dy < -36 || gesture.vy < -0.45) {
            animateToSnap('expanded');
          } else if (gesture.dy > 80 || gesture.vy > 0.65) {
            animateClose();
          } else {
            animateToSnap('normal');
          }
        },
        onPanResponderTerminate: () => {
          animateToSnap(snapStateRef.current);
        }
      }),
    [animateClose, animateToSnap, sheetTranslateY]
  );

  // Pull-down gesture on ScrollView body ONLY when content is already scrolled to the very top (y <= 2).
  // Supports both long lists and short tabs (Reviews / Analysis / Info) effortlessly!
  const bodyPullResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gesture) => {
          const atTop = scrollOffsetRef.current <= 2;
          const pullingDown = gesture.dy > 10 && Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.3;
          return atTop && pullingDown;
        },
        onPanResponderGrant: () => {
          sheetTranslateY.stopAnimation(value => {
            dragStartYRef.current = value;
          });
        },
        onPanResponderMove: (_evt, gesture) => {
          if (gesture.dy <= 0) {
            sheetTranslateY.setValue(snapStateRef.current === 'expanded' ? 0 : normalYRef.current);
            return;
          }
          const base = snapStateRef.current === 'expanded' ? 0 : normalYRef.current;
          sheetTranslateY.setValue(Math.max(0, base + gesture.dy));
        },
        onPanResponderRelease: (_evt, gesture) => {
          if (snapStateRef.current === 'expanded') {
            if (gesture.dy > 55 || gesture.vy > 0.45) {
              animateToSnap('normal');
            } else {
              animateToSnap('expanded');
            }
            return;
          }
          if (gesture.dy > 95 || gesture.vy > 0.65) {
            animateClose();
          } else {
            animateToSnap('normal');
          }
        },
        onPanResponderTerminate: () => {
          animateToSnap(snapStateRef.current);
        }
      }),
    [animateClose, animateToSnap, sheetTranslateY]
  );

  const handleHeroLayout = useCallback((event: LayoutChangeEvent) => {
    const h = Math.round(event.nativeEvent.layout.height);
    if (h > 0) {
      setHeroHeight(prev => (Math.abs(prev - h) > 2 ? h : prev));
    }
  }, []);

  // Track discrete thresholds ONLY — never triggers per-frame React re-renders!
  const handleScrollListener = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = event.nativeEvent.contentOffset.y;
      scrollOffsetRef.current = y;

      // Auto-expand sheet smoothly when customer scrolls upward into services
      if (y > 20 && snapStateRef.current === 'normal') {
        animateToSnap('expanded');
      }

      // Show sticky compact controls early enough that close/favourite are ALWAYS accessible
      const shouldShowSticky = y >= COMPACT_SHOW_OFFSET;
      if (shouldShowSticky !== stickyVisibleRef.current) {
        stickyVisibleRef.current = shouldShowSticky;
        setShowStickyControls(shouldShowSticky);
      }

      // Enable pointer events on sticky tabs overlay only once tabs reach docked position
      const shouldDockTabs = y >= collapseThresholdRef.current - 8;
      if (shouldDockTabs !== tabsDockedRef.current) {
        tabsDockedRef.current = shouldDockTabs;
        setTabsDocked(shouldDockTabs);
      }
    },
    [animateToSnap]
  );

  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
        useNativeDriver: true,
        listener: handleScrollListener
      }),
    [scrollY, handleScrollListener]
  );

  // Smooth native-driver interpolations (ZERO downward hero translateY so top photo never clips!)
  const compactOpacity = scrollY.interpolate({
    inputRange: [COMPACT_SHOW_OFFSET - 12, COMPACT_SHOW_OFFSET + 46],
    outputRange: [0, 1],
    extrapolate: 'clamp'
  });

  const compactTranslateY = scrollY.interpolate({
    inputRange: [COMPACT_SHOW_OFFSET - 12, COMPACT_SHOW_OFFSET + 46],
    outputRange: [-8, 0],
    extrapolate: 'clamp'
  });

  const tabsOverlayOpacity = scrollY.interpolate({
    inputRange: [Math.max(COMPACT_SHOW_OFFSET, collapseThreshold - 16), collapseThreshold + 4],
    outputRange: [0, 1],
    extrapolate: 'clamp'
  });

  // Fixed footer sits in normal flex flow below the ScrollView (zero physical overlap);
  // scale small breathing room from measured footer height without double blank space.
  const contentBottomPadding =
    footer && !flowFooter
      ? Math.max(20, Math.min(36, Math.round((footerHeight || 96) * 0.28)))
      : 28;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={animateClose}>
      <KeyboardAvoidingView
        style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TouchableOpacity
          style={styles.dismissArea}
          activeOpacity={1}
          accessibilityRole="button"
          accessibilityLabel="Close salon details"
          onPress={animateClose}
        />

        <Animated.View
          style={[
            styles.sheet,
            {
              height: maxSheetHeight,
              left: insets.left + Math.max(0, (usableWidth - 760) / 2),
              right: insets.right + Math.max(0, (usableWidth - 760) / 2),
              borderTopLeftRadius: snapState === 'expanded' ? 14 : 22,
              borderTopRightRadius: snapState === 'expanded' ? 14 : 22,
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              paddingBottom:
                Math.max(insets.bottom, 10) + (snapState === 'normal' ? normalTranslateY : 0),
              transform: [{ translateY: sheetTranslateY }]
            },
            theme.shadows.lg
          ]}
        >
          {/* Dedicated Drag Handle Zone */}
          <View {...handlePanResponder.panHandlers} style={styles.handleZone}>
            <TouchableOpacity
              onPress={toggleSnapState}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={
                snapState === 'expanded'
                  ? 'Restore salon details sheet'
                  : 'Expand salon details to full screen'
              }
              style={styles.handleTouch}
            >
              <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />
            </TouchableOpacity>
          </View>

          {/* Single Vertical Scroll Area + Coordinated Downward Pull Handler */}
          <View style={styles.bodyContainer} {...bodyPullResponder.panHandlers}>
            <Animated.ScrollView
              ref={scrollViewRef as never}
              style={styles.scrollBody}
              contentContainerStyle={[
                styles.scrollContent,
                { paddingBottom: contentBottomPadding }
              ]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              scrollEventThrottle={16}
              bounces={Platform.OS === 'ios'}
              overScrollMode="never"
              onScroll={onScroll}
            >
              <View onLayout={handleHeroLayout} style={styles.heroWrap}>
                {header}
              </View>

              {tabs ? <View style={styles.inlineTabsWrap}>{tabs}</View> : null}

              <View style={styles.tabContentWrap}>{children}</View>
              {flowFooter && footer ? (
                <View style={[styles.footerWrap, { borderTopColor: theme.colors.borderSubtle }]}>
                  {footer}
                </View>
              ) : null}
            </Animated.ScrollView>

            {/* Compact Header Overlay (fades in BEFORE cover buttons leave viewport) */}
            {compactHeader && !flowFooter ? (
              <Animated.View
                pointerEvents={showStickyControls ? 'auto' : 'none'}
                style={[
                  styles.compactOverlay,
                  {
                    backgroundColor: theme.colors.surface,
                    opacity: compactOpacity,
                    transform: [{ translateY: compactTranslateY }]
                  }
                ]}
              >
                {compactHeader}
              </Animated.View>
            ) : null}

            {/* Sticky Tabs Overlay (docks directly beneath compactHeader once hero scrolls away) */}
            {tabs && !flowFooter ? (
              <Animated.View
                pointerEvents={tabsDocked ? 'auto' : 'none'}
                style={[
                  styles.stickyTabsOverlay,
                  {
                    backgroundColor: theme.colors.surface,
                    borderBottomColor: theme.colors.borderSubtle,
                    opacity: tabsOverlayOpacity
                  }
                ]}
              >
                {tabs}
              </Animated.View>
            ) : null}
          </View>

          {footer && !flowFooter ? (
            <View
              onLayout={handleFooterLayout}
              style={[
                styles.footerWrap,
                {
                  backgroundColor: theme.colors.surface,
                  borderTopColor: theme.colors.borderSubtle
                }
              ]}
            >
              {footer}
            </View>
          ) : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end'
  },
  dismissArea: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    overflow: 'hidden'
  },
  handleZone: {
    zIndex: 25
  },
  handleTouch: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 8,
    paddingBottom: 6
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2
  },
  bodyContainer: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden'
  },
  scrollBody: {
    flex: 1
  },
  scrollContent: {
    paddingTop: 0
  },
  heroWrap: {
    paddingHorizontal: 16
  },
  inlineTabsWrap: {
    paddingHorizontal: 16
  },
  tabContentWrap: {
    paddingHorizontal: 16,
    paddingTop: 12
  },
  compactOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20
  },
  stickyTabsOverlay: {
    position: 'absolute',
    top: 60,
    left: 0,
    right: 0,
    zIndex: 19,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    elevation: 3
  },
  footerWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    zIndex: 25
  }
});
