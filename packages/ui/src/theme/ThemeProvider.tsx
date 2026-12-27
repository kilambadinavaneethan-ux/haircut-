import { TabMeasurementProvider } from '../layout/responsive';
import React, { createContext, useContext, useState, useEffect } from 'react';
import { Appearance, AppState } from 'react-native';
import { UITheme, lightTheme, darkTheme } from './tokens';
import { createExpoSupabaseStorage } from '../utils/supabaseStorage';
import { translate, type Language } from '@quickcut/shared';

const storage = createExpoSupabaseStorage('quickcut-display');

export type ThemePreference = 'system' | 'light' | 'dark';

type Display = {
  mode: UITheme['mode'];
  themePreference: ThemePreference;
  language: Language;
};

const initial: Display = { mode: 'light', themePreference: 'light', language: 'en' };
const ThemeContext = createContext<UITheme>(lightTheme);
const Preferences = createContext({
  display: initial,
  change: (patch: Partial<Display>) => {
    void patch;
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
  storageNamespace
}: ThemeProviderProps) {
  const effectiveStorage = React.useMemo(
    () => (storageNamespace ? createExpoSupabaseStorage(storageNamespace) : storage),
    [storageNamespace]
  );

  const fallbackPref: ThemePreference = defaultPreference ?? (mode === 'dark' ? 'dark' : 'light');
  const [systemScheme, setSystemScheme] = useState<'light' | 'dark'>(() => readSystemScheme());
  const [themePreference, setThemePreference] = useState<ThemePreference>(fallbackPref);
  const [language, setLanguage] = useState<Language>('en');

  // Hydrate saved theme & language preference automatically on mount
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
          if (
            value.themePreference === 'system' ||
            value.themePreference === 'light' ||
            value.themePreference === 'dark'
          ) {
            setThemePreference(value.themePreference);
          } else if (value.mode === 'dark' || value.mode === 'light') {
            setThemePreference(value.mode);
          }
          setLanguage(value.language === 'ta' ? 'ta' : 'en');
        }
      } catch {
        /* Use device defaults */
      }
    })();
    return () => {
      alive = false;
    };
  }, [effectiveStorage]);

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

  function change(patch: Partial<Display>) {
    let nextPref = themePreference;
    if (
      patch.themePreference === 'system' ||
      patch.themePreference === 'light' ||
      patch.themePreference === 'dark'
    ) {
      nextPref = patch.themePreference;
      setThemePreference(nextPref);
    } else if (patch.mode === 'dark' || patch.mode === 'light') {
      nextPref = patch.mode;
      setThemePreference(nextPref);
    }

    const nextLang: Language =
      patch.language === 'ta' ? 'ta' : patch.language === 'en' ? 'en' : language;
    if (nextLang !== language) {
      setLanguage(nextLang);
    }

    const nextMode = resolveMode(nextPref, systemScheme);
    const persisted = {
      mode: nextMode,
      themePreference: nextPref,
      language: nextLang
    };
    void Promise.resolve(effectiveStorage.setItem('preferences', JSON.stringify(persisted))).catch(
      () => undefined
    );
  }

  const display: Display = {
    mode: resolvedMode,
    themePreference,
    language
  };

  const activeTheme =
    resolvedMode === 'dark' ? (customDarkTheme ?? darkTheme) : (customLightTheme ?? lightTheme);

  return (
    <Preferences.Provider value={{ display, change, t: key => translate(key, language) }}>
      <ThemeContext.Provider value={activeTheme}>
        <TabMeasurementProvider>{children}</TabMeasurementProvider>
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
