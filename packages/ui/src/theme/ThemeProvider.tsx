import { TabMeasurementProvider } from '../layout/responsive';
import { CircularThemeReveal } from '../motion/CircularThemeReveal';
import React, { createContext, useCallback, useContext, useRef, useState, useEffect } from 'react';
import { Appearance, AppState } from 'react-native';
import { UITheme, lightTheme, darkTheme } from './tokens';
import { createExpoSupabaseStorage } from '../utils/supabaseStorage';
import { translate, type Language } from '@quickcut/shared';

const storage = createExpoSupabaseStorage('quickcut-display');

export type ThemePreference = 'system' | 'light' | 'dark';

export interface ThemeChangeOptions {
  /** Screen coordinates (pageX, pageY) of the tapped theme option for the circular reveal origin. */
  origin?: { x: number; y: number } | null;
}

type Display = {
  mode: UITheme['mode'];
  themePreference: ThemePreference;
  language: Language;
};

const initial: Display = { mode: 'light', themePreference: 'light', language: 'en' };
const ThemeContext = createContext<UITheme>(lightTheme);
const Preferences = createContext({
  display: initial,
  change: (patch: Partial<Display>, options?: ThemeChangeOptions) => {
    void patch;
    void options;
  },
  t: (key: string) => key
});

export interface ThemeProviderProps {
  children: React.ReactNode;
  mode?: UITheme['mode'];
  /** Optional default for apps that opt into System Default (e.g. Customer App). */
  defaultPreference?: ThemePreference;
  /** Optional custom light/dark theme overrides (leaves other apps untouched). */
  customLightTheme?: UITheme;
  customDarkTheme?: UITheme;
  /** Optional isolated storage namespace so Customer theme never conflicts with other apps. */
  storageNamespace?: string;
  /** Optional lock keeping an app permanently English-only and migrating any saved 'ta' to 'en'. */
  forceEnglish?: boolean;
}

function resolveMode(
  pref: ThemePreference,
  sysScheme: 'light' | 'dark' | null | undefined
): UITheme['mode'] {
  if (pref === 'dark') return 'dark';
  if (pref === 'light') return 'light';
  return sysScheme === 'dark' ? 'dark' : 'light';
}

function readSystemScheme(): 'light' | 'dark' {
  try {
    return Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function ThemeProvider({
  children,
  mode,
  defaultPreference,
  customLightTheme,
  customDarkTheme,
  storageNamespace,
  forceEnglish = false
}: ThemeProviderProps) {
  const effectiveStorage = React.useMemo(
    () => (storageNamespace ? createExpoSupabaseStorage(storageNamespace) : storage),
    [storageNamespace]
  );

  const fallbackPref: ThemePreference = defaultPreference ?? (mode === 'dark' ? 'dark' : 'light');
  const [systemScheme, setSystemScheme] = useState<'light' | 'dark'>(() => readSystemScheme());
  const [themePreference, setThemePreference] = useState<ThemePreference>(fallbackPref);
  const [language, setLanguage] = useState<Language>('en');

  // Pending circular reveal state (commits real theme at ~58% circle expansion, zero frame-0 flash!)
  const [revealState, setRevealState] = useState<{
    key: number;
    color: string;
    origin: { x: number; y: number } | null;
  }>({ key: 0, color: '#12100F', origin: null });
  const pendingPrefRef = useRef<ThemePreference | null>(null);

  // Hydrate saved theme & language preference automatically on mount (no reveal on cold boot)
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const raw = await effectiveStorage.getItem('preferences');
        if (raw && alive) {
          const value = JSON.parse(raw) as {
            themePreference?: unknown;
            mode?: unknown;
            language?: unknown;
          };
          const migratedPref: ThemePreference =
            value.themePreference === 'system' ||
            value.themePreference === 'light' ||
            value.themePreference === 'dark'
              ? value.themePreference
              : value.mode === 'dark' || value.mode === 'light'
                ? value.mode
                : fallbackPref;

          if (
            value.themePreference === 'system' ||
            value.themePreference === 'light' ||
            value.themePreference === 'dark'
          ) {
            setThemePreference(value.themePreference);
          } else if (value.mode === 'dark' || value.mode === 'light') {
            setThemePreference(value.mode);
          }

          if (forceEnglish) {
            setLanguage('en');
            if (value.language === 'ta') {
              // Safely migrate previously saved Tamil preference to English while preserving theme
              void Promise.resolve(
                effectiveStorage.setItem(
                  'preferences',
                  JSON.stringify({
                    mode: resolveMode(migratedPref, readSystemScheme()),
                    themePreference: migratedPref,
                    language: 'en'
                  })
                )
              ).catch(() => undefined);
            }
          } else {
            setLanguage(value.language === 'ta' ? 'ta' : 'en');
          }
        }
      } catch {
        /* Use device defaults */
      }
    })();
    return () => {
      alive = false;
    };
  }, [effectiveStorage, fallbackPref, forceEnglish]);

  // Listen immediately to live OS theme changes + foreground resume (Android/iOS)
  useEffect(() => {
    const sub = Appearance.addChangeListener?.(({ colorScheme }) => {
      setSystemScheme(colorScheme === 'dark' ? 'dark' : 'light');
    });
    const appSub = AppState.addEventListener?.('change', nextState => {
      if (nextState === 'active') {
        setSystemScheme(readSystemScheme());
      }
    });
    return () => {
      sub?.remove?.();
      appSub?.remove?.();
    };
  }, []);

  const resolvedMode = resolveMode(themePreference, systemScheme);

  const commitPendingTheme = useCallback(() => {
    const pending = pendingPrefRef.current;
    if (pending != null) {
      pendingPrefRef.current = null;
      setThemePreference(pending);
    }
  }, []);

  const persistPreferences = useCallback(
    (nextPref: ThemePreference, nextLang: Language) => {
      const nextMode = resolveMode(nextPref, systemScheme);
      const persisted = {
        mode: nextMode,
        themePreference: nextPref,
        language: nextLang
      };
      void Promise.resolve(
        effectiveStorage.setItem('preferences', JSON.stringify(persisted))
      ).catch(() => undefined);
    },
    [effectiveStorage, systemScheme]
  );

  function change(patch: Partial<Display>, options?: ThemeChangeOptions) {
    let nextPref: ThemePreference | null = null;
    if (
      patch.themePreference === 'system' ||
      patch.themePreference === 'light' ||
      patch.themePreference === 'dark'
    ) {
      nextPref = patch.themePreference;
    } else if (patch.mode === 'dark' || patch.mode === 'light') {
      nextPref = patch.mode;
    }

    const nextLang: Language = forceEnglish
      ? 'en'
      : patch.language === 'ta'
        ? 'ta'
        : patch.language === 'en'
          ? 'en'
          : language;
    if (nextLang !== language) {
      setLanguage(nextLang);
    }

    if (nextPref != null) {
      const currentEffective = resolveMode(pendingPrefRef.current ?? themePreference, systemScheme);
      const targetEffective = resolveMode(nextPref, systemScheme);
      persistPreferences(nextPref, nextLang);

      // Only trigger circular reveal when effective visual theme actually changes
      if (targetEffective !== currentEffective) {
        const targetBg =
          targetEffective === 'dark'
            ? (customDarkTheme ?? darkTheme).colors.background
            : (customLightTheme ?? lightTheme).colors.background;
        pendingPrefRef.current = nextPref;
        setRevealState(prev => ({
          key: prev.key + 1,
          color: targetBg,
          origin: options?.origin ?? null
        }));
      } else {
        // Same effective theme (e.g. System Default when OS already matches) -> update pref silently
        pendingPrefRef.current = null;
        setThemePreference(nextPref);
      }
      return;
    }

    persistPreferences(themePreference, nextLang);
  }

  const display: Display = {
    mode: resolvedMode,
    themePreference,
    language: forceEnglish ? 'en' : language
  };

  const activeTheme =
    resolvedMode === 'dark' ? (customDarkTheme ?? darkTheme) : (customLightTheme ?? lightTheme);

  const effectiveLang: Language = forceEnglish ? 'en' : language;

  return (
    <Preferences.Provider value={{ display, change, t: key => translate(key, effectiveLang) }}>
      <ThemeContext.Provider value={activeTheme}>
        <TabMeasurementProvider>
          {children}
          <CircularThemeReveal
            triggerKey={revealState.key}
            color={revealState.color}
            origin={revealState.origin}
            durationMs={740}
            onMidpointCommit={commitPendingTheme}
          />
        </TabMeasurementProvider>
      </ThemeContext.Provider>
    </Preferences.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function usePreferences() {
  return useContext(Preferences);
}
