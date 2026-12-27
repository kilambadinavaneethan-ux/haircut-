import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Vibration } from 'react-native';
import type { Language } from '@quickcut/shared';
import type { CustomerTabKey } from '../../constants/customer';
import {
  computeTabSlots,
  CUSTOMER_NAV_TABS,
  type CustomerNavTabItem,
  TAB_ANIM_DURATIONS,
  TAB_BAR_METRICS
} from './customerTabConfig';

interface UseTabBarAnimationOptions {
  tabs: readonly CustomerNavTabItem[];
  activeTab: CustomerTabKey;
  availableWidth: number;
  language: Language;
  compact?: boolean;
  animationsEnabled?: boolean;
  hapticsEnabled?: boolean;
}

/**
 * Single authoritative animation controller for the Customer App Floating Capsule Bar.
 * Drives expanded pill+label AND compact circle states from ONE interruptible animation
 * group so competing effects can never fight over pillX / pillW / slotWidthAnims.
 */
export function useTabBarAnimation({
  tabs,
  activeTab,
  availableWidth,
  language,
  compact = false,
  animationsEnabled = true,
  hapticsEnabled = true
}: UseTabBarAnimationOptions) {
  const [reducedMotion, setReducedMotion] = useState(false);
  const [measuredLabels, setMeasuredLabels] = useState<Partial<Record<CustomerTabKey, number>>>({});

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(v => {
        if (alive && v) setReducedMotion(true);
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', v => {
      if (alive) setReducedMotion(Boolean(v));
    });
    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, []);

  const shouldAnimate = animationsEnabled && !reducedMotion;

  const activeIndex = useMemo(() => {
    const idx = tabs.findIndex(t => t.key === activeTab);
    return idx >= 0 ? idx : 0;
  }, [tabs, activeTab]);

  const activeTabItem = tabs[activeIndex] ?? CUSTOMER_NAV_TABS[0];
  const activeLabelWidth =
    measuredLabels[activeTabItem.key] ??
    (language === 'ta'
      ? Math.round(activeTabItem.defaultLabelWidth * 1.15)
      : activeTabItem.defaultLabelWidth);

  const slots = useMemo(() => {
    if (availableWidth <= 0 || tabs.length === 0) return [];
    if (compact) {
      const gap = TAB_BAR_METRICS.gap;
      const eachW = Math.max(
        TAB_BAR_METRICS.minTouchTarget,
        (availableWidth - gap * (tabs.length - 1)) / tabs.length
      );
      return tabs.map((_, i) => ({ x: i * (eachW + gap), width: eachW }));
    }
    return computeTabSlots({
      availableWidth,
      tabCount: tabs.length,
      activeIndex,
      activeLabelWidth
    });
  }, [availableWidth, tabs, compact, activeIndex, activeLabelWidth]);

  // Single shared indicator animated values (always interrupted cleanly on rapid tap)
  const pillX = useRef(new Animated.Value(0)).current;
  const pillW = useRef(new Animated.Value(0)).current;
  const slotWidthAnims = useRef<Animated.Value[]>(tabs.map(() => new Animated.Value(0))).current;
  const labelOpacityAnims = useRef<Animated.Value[]>(
    tabs.map((_, i) => new Animated.Value(i === activeIndex && !compact ? 1 : 0))
  ).current;
  // Cross-fade progress (0 = inactive cream outline, 1 = active dark-brown filled) on UI thread
  const activeProgressAnims = useRef<Animated.Value[]>(
    tabs.map((_, i) => new Animated.Value(i === activeIndex ? 1 : 0))
  ).current;
  const iconScaleAnims = useRef<Animated.Value[]>(tabs.map(() => new Animated.Value(1))).current;
  const initializedRef = useRef(false);
  const runningAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const prevActiveTabRef = useRef<CustomerTabKey>(activeTab);

  useEffect(() => {
    if (availableWidth <= 0 || slots.length === 0) return;
    const targetSlot = slots[activeIndex];
    if (!targetSlot) return;

    runningAnimRef.current?.stop();

    const changedTab = prevActiveTabRef.current !== activeTab;
    prevActiveTabRef.current = activeTab;

    if (!initializedRef.current || !shouldAnimate) {
      initializedRef.current = true;
      pillX.setValue(targetSlot.x);
      pillW.setValue(targetSlot.width);
      slots.forEach((slot, i) => {
        const isSelected = i === activeIndex;
        slotWidthAnims[i]?.setValue(slot.width);
        labelOpacityAnims[i]?.setValue(isSelected && !compact ? 1 : 0);
        activeProgressAnims[i]?.setValue(isSelected ? 1 : 0);
        iconScaleAnims[i]?.setValue(1);
      });
      return;
    }

    const anims: Animated.CompositeAnimation[] = [
      Animated.timing(pillX, {
        toValue: targetSlot.x,
        duration: TAB_ANIM_DURATIONS.pillSlideMs,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false
      }),
      Animated.timing(pillW, {
        toValue: targetSlot.width,
        duration: TAB_ANIM_DURATIONS.pillSlideMs,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false
      })
    ];

    slots.forEach((slot, i) => {
      const isSelected = i === activeIndex;
      if (slotWidthAnims[i]) {
        anims.push(
          Animated.timing(slotWidthAnims[i], {
            toValue: slot.width,
            duration: TAB_ANIM_DURATIONS.expandMs,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false
          })
        );
      }
      if (labelOpacityAnims[i]) {
        const showLabel = isSelected && !compact;
        anims.push(
          Animated.timing(labelOpacityAnims[i], {
            toValue: showLabel ? 1 : 0,
            duration: showLabel
              ? TAB_ANIM_DURATIONS.labelFadeInMs
              : TAB_ANIM_DURATIONS.labelFadeOutMs,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true
          })
        );
      }
      if (activeProgressAnims[i]) {
        anims.push(
          Animated.timing(activeProgressAnims[i], {
            toValue: isSelected ? 1 : 0,
            duration: TAB_ANIM_DURATIONS.iconFadeMs,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true
          })
        );
      }
      if (isSelected && changedTab && iconScaleAnims[i]) {
        iconScaleAnims[i].setValue(0.92);
        anims.push(
          Animated.spring(iconScaleAnims[i], {
            toValue: 1,
            speed: 26,
            bounciness: 4,
            useNativeDriver: true
          })
        );
      } else if (!isSelected && iconScaleAnims[i]) {
        anims.push(
          Animated.timing(iconScaleAnims[i], {
            toValue: 1,
            duration: TAB_ANIM_DURATIONS.iconScaleMs,
            useNativeDriver: true
          })
        );
      }
    });

    const composite = Animated.parallel(anims, { stopTogether: false });
    runningAnimRef.current = composite;
    composite.start(() => {
      if (runningAnimRef.current === composite) {
        runningAnimRef.current = null;
      }
    });

    return () => {
      composite.stop();
      if (runningAnimRef.current === composite) {
        runningAnimRef.current = null;
      }
    };
  }, [
    activeIndex,
    activeTab,
    availableWidth,
    compact,
    slots,
    shouldAnimate,
    pillX,
    pillW,
    slotWidthAnims,
    labelOpacityAnims,
    activeProgressAnims,
    iconScaleAnims
  ]);

  const registerLabelWidth = (key: CustomerTabKey, width: number) => {
    const rounded = Math.ceil(width);
    if (rounded <= 0) return;
    setMeasuredLabels(prev => {
      if (prev[key] != null && Math.abs((prev[key] ?? 0) - rounded) <= 1) return prev;
      return { ...prev, [key]: rounded };
    });
  };

  const triggerSelectionHaptic = () => {
    if (!hapticsEnabled || Platform.OS === 'web') return;
    try {
      Vibration.vibrate(8);
    } catch {
      // Ignore unsupported hardware
    }
  };

  return {
    activeIndex,
    shouldAnimate,
    pillX,
    pillW,
    slotWidthAnims,
    labelOpacityAnims,
    activeProgressAnims,
    iconScaleAnims,
    registerLabelWidth,
    triggerSelectionHaptic
  };
}
