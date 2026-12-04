import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Card } from './Card';

export interface SectionCardProps {
  title: string;
  subtitle?: string;
  rightAction?: React.ReactNode;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function SectionCard({ title, subtitle, rightAction, children, style }: SectionCardProps) {
  const theme = useTheme();

  return (
    <Card style={style}>
      <View style={[styles.headerRow, { marginBottom: theme.spacing.md }]}>
        <View style={styles.titleCol}>
          <AppText variant="subheading" weight="700" color="primary">
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="caption" color="secondary" style={styles.subtitle}>
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {rightAction ? <View>{rightAction}</View> : null}
      </View>
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  titleCol: {
    flex: 1,
    minWidth: 0
  },
  subtitle: {
    marginTop: 2
  }
});
