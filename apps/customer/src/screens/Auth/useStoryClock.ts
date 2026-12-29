import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing } from 'react-native';
import { useTrimlyAnimationsOptional } from '../../components/animations/AnimationProvider';
import { BOOKING_CUES, QUEUE_CUES, remainingStoryTime, STORY_MS } from './storyTiming';

export function useStoryEnvironment() {
  const preferences = useTrimlyAnimationsOptional();
  const [reader, setReader] = useState<boolean | null>(null);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useEffect(() => {
    let live = true;
    let changed = false;
    const readerSub = AccessibilityInfo.addEventListener('screenReaderChanged', enabled => {
      changed = true;
      setReader(enabled);
    });
    const stateSub = AppState.addEventListener('change', state =>
      setForeground(state === 'active')
    );
    void AccessibilityInfo.isScreenReaderEnabled()
      .then(enabled => {
        if (live && !changed) setReader(enabled);
      })
      .catch(() => {
        if (live && !changed) setReader(true);
      });
    return () => {
      live = false;
      readerSub.remove();
      stateSub.remove();
    };
  }, []);
  const motion = Boolean(
    reader === false &&
    preferences?.preferencesLoaded &&
    preferences.animationsActive &&
    !preferences.systemReducedMotion
  );
  return {
    foreground,
    reader,
    motion,
    sparkles: motion && preferences?.sparklesActive,
    haptics: Boolean(motion && preferences?.preferences.hapticsEnabled)
  };
}

// Pause the clock itself, including queued demonstration steps. Native progress drives
// image movement and bar transforms without a JS render per frame.
export function useStoryClock(index: number, running: boolean, auto: boolean, next: () => void) {
  const clock = useMemo(
    () => ({
      progress: new Animated.Value(0),
      elapsed: 0,
      cues: index === 1 ? QUEUE_CUES : index === 2 ? BOOKING_CUES : []
    }),
    [index]
  );
  const [step, setStep] = useState({ clock, cue: 0 });
  const forward = useRef(next);
  forward.current = next;
  useEffect(() => {
    if (!running) return;
    const began = Date.now();
    let live = true;
    const upcoming: ReturnType<typeof setTimeout>[] = [];
    const { elapsed, progress, cues } = clock;
    progress.setValue(elapsed / STORY_MS);
    cues.forEach((when, i) => {
      if (when <= elapsed) setStep({ clock, cue: i + 1 });
      else
        upcoming.push(
          setTimeout(() => {
            if (live) setStep({ clock, cue: i + 1 });
          }, when - elapsed)
        );
    });
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: STORY_MS - elapsed,
      easing: Easing.linear,
      isInteraction: false,
      useNativeDriver: true
    });
    animation.start(({ finished }) => {
      if (finished && live && auto && AppState.currentState === 'active') forward.current();
    });
    return () => {
      live = false;
      animation.stop();
      clock.elapsed = STORY_MS - remainingStoryTime(elapsed, Date.now() - began);
      upcoming.forEach(clearTimeout);
    };
  }, [running, auto, clock]);
  return { progress: clock.progress, cue: clock === step.clock ? step.cue : 0 };
}
