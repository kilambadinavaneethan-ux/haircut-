import React from 'react';
import { StyleSheet } from 'react-native';
import { usePreferences } from '../theme';
import { Button } from './Button';
import { Card } from './Card';

export function DisplaySettings() {
  const { display, change } = usePreferences();
  return (
    <Card style={styles.card}>
      <Button
        variant="ghost"
        icon={display.mode === 'light' ? 'moon-outline' : 'sunny-outline'}
        label={display.mode === 'light' ? 'Dark mode' : 'Light mode'}
        onPress={() => change({ mode: display.mode === 'light' ? 'dark' : 'light' })}
        fullWidth
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 12
  }
});
