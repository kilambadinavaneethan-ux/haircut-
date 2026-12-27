import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Vibration } from 'react-native';
import type { Language } from '@quickcut/shared';
import type { CustomerTabKey } from '../../constants/customer';
import {
  computeTabSlots,
  CUSTOMER_NAV_TABS,
  type CustomerNavTabItem,
  TAB_ANIM_DURATIONS
} from './customerTabConfig';

interface UseTabBarAnimationOptions {
  tabs: readonly CustomerNavTabItem[];
  activeTab: CustomerTabKey;
  availableWidth: number;
  language: Language;
  animationsEnabled?: boolean;
  hapticsEnabled?: boolean;
}

export function useTabBarAnimation({
  tabs,
  activeTab,
  availableWidth,
  language,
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

  const slots = useMemo(
    () =>
      computeTabSlots({
        availableWidth,
        tabCount: tabs.length,
        activeIndex,
        activeLabelWidth
      }),
    [availableWidth, tabs.length, activeIndex, activeLabelWidth]
  );

  // Single shared indicator animated values (interruptible — never stacks!)
  const pillX = useRef(new Animated.Value(0)).current;
  const pillW = useRef(new Animated.Value(0)).current;
  const slotWidthAnims = useRef<Animated.Value[]>(tabs.map(() => new Animated.Value(0))).current;
  const labelOpacityAnims = useRef<Animated.Value[]>(
    tabs.map((_, i) => new Animated.Value(i === activeIndex ? 1 : 0))
  ).current;
  const iconScaleAnims = useRef<Animated.Value[]>(
    tabs.map(() => new Animated.Value(1))
  ).current;
  const initializedRef = useRef(false);
  const runningAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const prevActiveTabRef = useRef<CustomerTabKey>(activeTab);

  // Animate smoothly whenever active tab, measured width, or label width changes
  useEffect(() => {
    if (availableWidth <= 0 || slots.length === 0) return;
    const targetSlot = slots[activeIndex];
    if (!targetSlot) return;

    // Interrupt any in-flight transition cleanly so rapid taps redirect from current visual value
    runningAnimRef.current?.stop();

    const changedTab = prevActiveTabRef.current !== activeTab;
    prevActiveTabRef.current = activeTab;

    if (!initializedRef.current || !shouldAnimate) {
      initializedRef.current = true;
      pillX.setValue(targetSlot.x);
      pillW.setValue(targetSlot.width);
      slots.forEach((slot, i) => {
        slotWidthAnims[i]?.setValue(slot.width);
        labelOpacityAnims[i]?.setValue(i === activeIndex ? 1 : 0);
        iconScaleAnims[i]?.setValue(1);
      });
      return;
    }

    const anims: Animated.CompositeAnimation[] = [
      // Sliding golden pill (Style 01)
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
      // Expanding/collapsing slot widths (Style 05)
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
      // Label fade reveal / quick hide
      if (labelOpacityAnims[i]) {
        anims.push(
          Animated.timing(labelOpacityAnims[i], {
            toValue: isSelected ? 1 : 0,
            duration: isSelected
              ? TAB_ANIM_DURATIONS.labelFadeInMs
              : TAB_ANIM_DURATIONS.labelFadeOutMs,
            delay: isSelected ? 45 : 0,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true
          })
        );
      }
      // Subtle icon scale feedback on newly selected tab
      if (isSelected && changedTab && iconScaleAnims[i]) {
        iconScaleAnims[i].setValue(0.9);
        anims.push(
          Animated.spring(iconScaleAnims[i], {
            toValue: 1,
            speed: 24,
            bounciness: 5,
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
    composite.start();

    return () => {
      composite.stop();
    };
  }, [
    activeIndex,
    activeTab,
    availableWidth,
    slots,
    shouldAnimate,
    pillX,
    pillW,
    slotWidthAnims,
    labelOpacityAnims,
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
    iconScaleAnims,
    registerLabelWidth,
    triggerSelectionHaptic
  };
}
