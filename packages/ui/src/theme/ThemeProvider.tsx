import React, { createContext, useContext } from 'react';
import { UITheme, lightTheme } from './tokens';

const ThemeContext = createContext<UITheme>(lightTheme);

export interface ThemeProviderProps {
  children: React.ReactNode;
  /** Light white-mixed theme is forced as the single source of truth. */
  mode?: 'light';
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  return <ThemeContext.Provider value={lightTheme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): UITheme {
  return useContext(ThemeContext);
}
