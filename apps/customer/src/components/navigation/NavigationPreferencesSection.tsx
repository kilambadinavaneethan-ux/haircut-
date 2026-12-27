import React from 'react';
import { Switch } from 'react-native';
import { Button, useTheme } from '@quickcut/ui';
import { SettingsRow, SettingsSection } from '../../screens/Profile/SettingsPrimitives';
import { useSmartNavigation } from './SmartNavigationContext';

/**
 * 10 — Smart Navigation Preferences inside Profile → Settings → Appearance & Motion.
 */
export function NavigationPreferencesSection() {
  const theme = useTheme();
  const { preferences, updatePreferences, resetPreferences } = useSmartNavigation();
  const trackColor = {
    false: theme.colors.borderStrong,
    true: theme.colors.ink
  };

  return (
    <SettingsSection title="Smart Navigation">
      <SettingsRow
        icon="sparkles-outline"
        title="Animated Navigation"
        subtitle="Golden sliding pill & expanding labels"
        trailing={
          <Switch
            value={preferences.animatedNavigation}
            onValueChange={val => updatePreferences({ animatedNavigation: val })}
            accessibilityLabel="Animated Navigation"
            trackColor={trackColor}
            thumbColor={theme.colors.surface}
          />
        }
      />
      <SettingsRow
        icon="contract-outline"
        title="Compact Navigation on Scroll"
        subtitle="Shrinks bar to icons while scrolling down"
        trailing={
          <Switch
            value={preferences.compactOnScroll}
            onValueChange={val => updatePreferences({ compactOnScroll: val })}
            accessibilityLabel="Compact Navigation on Scroll"
            trackColor={trackColor}
            thumbColor={theme.colors.surface}
          />
        }
      />
      <SettingsRow
        icon="swap-horizontal-outline"
        title="Swipe Between Tabs"
        subtitle="Swipe horizontally across Home, Queue, History & Profile"
        trailing={
          <Switch
            value={preferences.swipeBetweenTabs}
            onValueChange={val => updatePreferences({ swipeBetweenTabs: val })}
            accessibilityLabel="Swipe Between Tabs"
            trackColor={trackColor}
            thumbColor={theme.colors.surface}
          />
        }
      />
      <SettingsRow
        icon="shapes-outline"
        title="Animated Icons"
        subtitle="Subtle unique motion for each tab icon"
        trailing={
          <Switch
            value={preferences.animatedIcons}
            onValueChange={val => updatePreferences({ animatedIcons: val })}
            accessibilityLabel="Animated Icons"
            trackColor={trackColor}
            thumbColor={theme.colors.surface}
          />
        }
      />
      <SettingsRow
        icon="apps-outline"
        title="Long-Press Shortcuts"
        subtitle="Hold any bottom icon for quick shortcuts"
        trailing={
          <Switch
            value={preferences.longPressShortcuts}
            onValueChange={val => updatePreferences({ longPressShortcuts: val })}
            accessibilityLabel="Long-Press Shortcuts"
            trackColor={trackColor}
            thumbColor={theme.colors.surface}
          />
        }
      />
      <SettingsRow
        icon="text-outline"
        title="Collapsing Titles"
        subtitle="Smoothly shrinks headers while scrolling"
        trailing={
          <Switch
            value={preferences.collapsingTitles}
            onValueChange={val => updatePreferences({ collapsingTitles: val })}
            accessibilityLabel="Collapsing Titles"
            trackColor={trackColor}
            thumbColor={theme.colors.surface}
          />
        }
      />
      <SettingsRow
        icon="hand-left-outline"
        title="Navigation Haptics"
        subtitle="Subtle vibration on tab taps and shortcuts"
        trailing={
          <Switch
            value={preferences.navigationHaptics}
            onValueChange={val => updatePreferences({ navigationHaptics: val })}
            accessibilityLabel="Navigation Haptics"
            trackColor={trackColor}
            thumbColor={theme.colors.surface}
          />
        }
      />
      <SettingsRow icon="refresh-outline" title="Reset Navigation Defaults" isLast>
        <Button
          label="Reset to Defaults"
          variant="outline"
          size="sm"
          onPress={resetPreferences}
        />
      </SettingsRow>
    </SettingsSection>
  );
}
