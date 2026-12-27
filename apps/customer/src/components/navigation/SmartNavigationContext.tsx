import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createExpoSupabaseStorage } from '@quickcut/ui';

export interface SmartNavPreferences {
  animatedNavigation: boolean;
  compactOnScroll: boolean;
  swipeBetweenTabs: boolean;
  animatedIcons: boolean;
  longPressShortcuts: boolean;
  collapsingTitles: boolean;
  navigationHaptics: boolean;
}

export const DEFAULT_SMART_NAV_PREFERENCES: SmartNavPreferences = {
  animatedNavigation: true,
  compactOnScroll: true,
  swipeBetweenTabs: true,
  animatedIcons: true,
  longPressShortcuts: true,
  collapsingTitles: true,
  navigationHaptics: true
};

const STORAGE_KEY = 'smart_nav_preferences';
const navStorage = createExpoSupabaseStorage('trimly-customer-nav-prefs');

export const SCROLL_THRESHOLDS = {
  topAlwaysExpandY: 28,
  shrinkDownDelta: 30,
  expandUpDelta: 18
} as const;

/**
 * Pure scroll direction resolver with hysteresis to prevent flickering.
 */
export function resolveCompactFromScroll(params: {
  currentY: number;
  anchorY: number;
  wasCompact: boolean;
}): { isCompact: boolean; nextAnchorY: number } {
  const { currentY, anchorY, wasCompact } = params;
  const y = Math.max(0, currentY);

  if (y <= SCROLL_THRESHOLDS.topAlwaysExpandY) {
    return { isCompact: false, nextAnchorY: y };
  }

  const delta = y - anchorY;
  if (!wasCompact && delta >= SCROLL_THRESHOLDS.shrinkDownDelta) {
    return { isCompact: true, nextAnchorY: y };
  }
  if (wasCompact && delta <= -SCROLL_THRESHOLDS.expandUpDelta) {
    return { isCompact: false, nextAnchorY: y };
  }
  // Keep anchor updated when scrolling further in same direction so reversal responds immediately
  if ((wasCompact && delta > 0) || (!wasCompact && delta < 0)) {
    return { isCompact: wasCompact, nextAnchorY: y };
  }
  return { isCompact: wasCompact, nextAnchorY: anchorY };
}

interface SmartNavigationContextValue {
  preferences: SmartNavPreferences;
  updatePreferences: (patch: Partial<SmartNavPreferences>) => void;
  resetPreferences: () => void;
  isCompact: boolean;
  expandBar: () => void;
  setActiveNavTab: (tab: string) => void;
  reportScrollY: (y: number, sourceTab?: string) => void;
}

const SmartNavigationContext = createContext<SmartNavigationContextValue>({
  preferences: DEFAULT_SMART_NAV_PREFERENCES,
  updatePreferences: () => undefined,
  resetPreferences: () => undefined,
  isCompact: false,
  expandBar: () => undefined,
  setActiveNavTab: () => undefined,
  reportScrollY: () => undefined
});

export function SmartNavigationProvider({ children }: { children: React.ReactNode }) {
  const [preferences, setPreferences] = useState<SmartNavPreferences>(
    DEFAULT_SMART_NAV_PREFERENCES
  );
  const [isCompact, setIsCompact] = useState(false);
  const activeTabRef = useRef<string>('home');
  const tabScrollRef = useRef<Record<string, { y: number; anchorY: number }>>({});
  const compactRef = useRef(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const raw = await navStorage.getItem(STORAGE_KEY);
        if (!raw || !alive) return;
        const parsed = JSON.parse(raw) as Partial<SmartNavPreferences>;
        setPreferences(prev => ({
          animatedNavigation:
            typeof parsed.animatedNavigation === 'boolean'
              ? parsed.animatedNavigation
              : prev.animatedNavigation,
          compactOnScroll:
            typeof parsed.compactOnScroll === 'boolean'
              ? parsed.compactOnScroll
              : prev.compactOnScroll,
          swipeBetweenTabs:
            typeof parsed.swipeBetweenTabs === 'boolean'
              ? parsed.swipeBetweenTabs
              : prev.swipeBetweenTabs,
          animatedIcons:
            typeof parsed.animatedIcons === 'boolean' ? parsed.animatedIcons : prev.animatedIcons,
          longPressShortcuts:
            typeof parsed.longPressShortcuts === 'boolean'
              ? parsed.longPressShortcuts
              : prev.longPressShortcuts,
          collapsingTitles:
            typeof parsed.collapsingTitles === 'boolean'
              ? parsed.collapsingTitles
              : prev.collapsingTitles,
          navigationHaptics:
            typeof parsed.navigationHaptics === 'boolean'
              ? parsed.navigationHaptics
              : prev.navigationHaptics
        }));
      } catch {
        // Keep safe defaults
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const persist = useCallback((next: SmartNavPreferences) => {
    void Promise.resolve(navStorage.setItem(STORAGE_KEY, JSON.stringify(next))).catch(
      () => undefined
    );
  }, []);

  const updatePreferences = useCallback(
    (patch: Partial<SmartNavPreferences>) => {
      setPreferences(prev => {
        const next = { ...prev, ...patch };
        persist(next);
        if (!next.compactOnScroll && compactRef.current) {
          compactRef.current = false;
          setIsCompact(false);
        }
        return next;
      });
    },
    [persist]
  );

  const resetPreferences = useCallback(() => {
    setPreferences(DEFAULT_SMART_NAV_PREFERENCES);
    persist(DEFAULT_SMART_NAV_PREFERENCES);
  }, [persist]);

  const expandBar = useCallback(() => {
    const key = activeTabRef.current;
    const prev = tabScrollRef.current[key];
    tabScrollRef.current[key] = { y: prev?.y ?? 0, anchorY: prev?.y ?? 0 };
    if (compactRef.current) {
      compactRef.current = false;
      setIsCompact(false);
    }
  }, []);

  const setActiveNavTab = useCallback((tab: string) => {
    if (activeTabRef.current !== tab) {
      activeTabRef.current = tab;
      const entry = tabScrollRef.current[tab];
      // Reset anchor to current destination scroll offset so inertia from previous tab cannot trigger shrink
      tabScrollRef.current[tab] = { y: entry?.y ?? 0, anchorY: entry?.y ?? 0 };
      if (compactRef.current) {
        compactRef.current = false;
        setIsCompact(false);
      }
    }
  }, []);

  const reportScrollY = useCallback(
    (rawY: number, sourceTab?: string) => {
      const y = Math.max(0, rawY);
      const key = sourceTab ?? activeTabRef.current;
      const prev = tabScrollRef.current[key] ?? { y: 0, anchorY: 0 };

      // Ignore micro-jitter & always ignore events coming from inactive (hidden/momentum) tabs
      if (Math.abs(y - prev.y) < 3 && y > SCROLL_THRESHOLDS.topAlwaysExpandY) {
        return;
      }

      if (sourceTab && sourceTab !== activeTabRef.current) {
        tabScrollRef.current[sourceTab] = { y, anchorY: y };
        return;
      }

      if (!preferences.compactOnScroll) {
        tabScrollRef.current[key] = { y, anchorY: y };
        if (compactRef.current) {
          compactRef.current = false;
          setIsCompact(false);
        }
        return;
      }

      const next = resolveCompactFromScroll({
        currentY: y,
        anchorY: prev.anchorY,
        wasCompact: compactRef.current
      });
      tabScrollRef.current[key] = { y, anchorY: next.nextAnchorY };
      if (next.isCompact !== compactRef.current) {
        compactRef.current = next.isCompact;
        setIsCompact(next.isCompact);
      }
    },
    [preferences.compactOnScroll]
  );

  return (
    <SmartNavigationContext.Provider
      value={{
        preferences,
        updatePreferences,
        resetPreferences,
        isCompact: preferences.compactOnScroll ? isCompact : false,
        expandBar,
        setActiveNavTab,
        reportScrollY
      }}
    >
      {children}
    </SmartNavigationContext.Provider>
  );
}

export function useSmartNavigation() {
  return useContext(SmartNavigationContext);
}
