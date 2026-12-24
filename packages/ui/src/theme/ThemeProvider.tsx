import { TabMeasurementProvider } from '../layout/responsive';
import React, { createContext, useContext, useState, useEffect } from 'react';
import { UITheme, lightTheme, darkTheme } from './tokens';
import { createExpoSupabaseStorage } from '../utils/supabaseStorage';
import { translate, type Language } from '@quickcut/shared';
const storage = createExpoSupabaseStorage('quickcut-display');
type Display = { mode: UITheme['mode']; language: Language };
const initial: Display = { mode: 'light', language: 'en' };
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
}
export function ThemeProvider({ children, mode = 'light' }: ThemeProviderProps) {
  const [display, setDisplay] = useState<Display>({ ...initial, mode });
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const raw = await storage.getItem('preferences');
        if (raw && alive) {
          const value = JSON.parse(raw);
          setDisplay({
            mode: value.mode === 'dark' ? 'dark' : 'light',
            language: value.language === 'ta' ? 'ta' : 'en'
          });
        }
      } catch {
        /* Use device defaults */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  function change(patch: Partial<Display>) {
    const next: Display = {
      ...display,
      ...patch,
      language: patch.language === 'ta' ? 'ta' : patch.language === 'en' ? 'en' : display.language
    };
    setDisplay(next);
    void Promise.resolve(storage.setItem('preferences', JSON.stringify(next))).catch(
      () => undefined
    );
  }
  return (
    <Preferences.Provider value={{ display, change, t: key => translate(key, display.language) }}>
      <ThemeContext.Provider value={display.mode === 'dark' ? darkTheme : lightTheme}>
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
