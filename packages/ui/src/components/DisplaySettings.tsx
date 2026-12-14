import React from 'react';
import { StyleSheet, View } from 'react-native';
import { usePreferences } from '../theme';
import { Button } from './Button';
import { Card } from './Card';

export function DisplaySettings() {
  const { display, change } = usePreferences();
  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View style={styles.col}>
          <Button
            variant="ghost"
            icon={display.mode === 'light' ? 'moon-outline' : 'sunny-outline'}
            label={display.mode === 'light' ? 'Dark mode' : 'Light mode'}
            onPress={() => change({ mode: display.mode === 'light' ? 'dark' : 'light' })}
            fullWidth
          />
        </View>
        <View style={styles.col}>
          <Button
            variant="ghost"
            icon="language-outline"
            label={display.language === 'ta' ? 'English' : 'தமிழ் (Tamil)'}
            onPress={() => change({ language: display.language === 'ta' ? 'en' : 'ta' })}
            fullWidth
          />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 12
  },
  row: {
    flexDirection: 'row',
    gap: 8
  },
  col: {
    flex: 1
  }
});
