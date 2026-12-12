import React from 'react';
import { usePreferences } from '../theme';
import { Button } from './Button';
import { Card } from './Card';
export function DisplaySettings() {
  const { display, change } = usePreferences();
  return (
    <Card>
      <Button
        variant="ghost"
        label={display.language === 'ta' ? 'English' : 'தமிழ்'}
        onPress={() => change({ language: display.language === 'ta' ? 'en' : 'ta' })}
      />
      <Button
        variant="ghost"
        label={display.mode === 'light' ? 'Dark mode' : 'Light mode'}
        onPress={() => change({ mode: display.mode === 'light' ? 'dark' : 'light' })}
      />
    </Card>
  );
}
