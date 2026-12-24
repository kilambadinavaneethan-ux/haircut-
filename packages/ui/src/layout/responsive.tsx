import React, { useState, useMemo, createContext, useContext } from 'react';
import { type ViewStyle, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layoutMetrics } from './metrics';
export function useResponsiveLayout() {
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return useMemo(() => {
    const layout = layoutMetrics(width, height, fontScale, insets);
    return {
      ...layout,
      tileStyle(max = 4): ViewStyle {
        const n = layout.stack ? 1 : layout.columns(158, 10, Math.min(4, max));
        return {
          flexGrow: 1,
          flexBasis: n === 1 ? '100%' : n === 2 ? '46%' : n === 3 ? '30%' : '22%',
          minWidth: 0
        };
      }
    };
  }, [width, height, fontScale, insets]);
}
// Use a conservative estimate only until the native bar reports its actual height.
export const UI_FLOATING_TAB_BAR_HEIGHT = 68;
const Height = createContext(UI_FLOATING_TAB_BAR_HEIGHT);
const Report = createContext<(height: number) => void>(() => undefined);
export function TabMeasurementProvider({ children }: { children: React.ReactNode }) {
  const [height, setHeight] = useState(UI_FLOATING_TAB_BAR_HEIGHT);
  return (
    <Report.Provider value={setHeight}>
      <Height.Provider value={height}>{children}</Height.Provider>
    </Report.Provider>
  );
}
export function useTabBarHeight() {
  return useContext(Height);
}
export function useReportTabHeight() {
  return useContext(Report);
}
