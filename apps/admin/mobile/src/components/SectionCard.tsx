import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { adminTheme } from '../theme';

export interface SectionCardProps {
  title?: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
  style?: ViewStyle;
}

export function SectionCard({
  title,
  subtitle,
  rightSlot,
  children,
  style
}: SectionCardProps) {
  return (
    <View style={[styles.card, style]}>
      {title || rightSlot ? (
        <View style={styles.header}>
          <View style={styles.titleCol}>
            {title ? <Text style={styles.title}>{title}</Text> : null}
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
          {rightSlot ? <View>{rightSlot}</View> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.lg,
    borderWidth: 1,
    borderColor: adminTheme.border,
    paddingHorizontal: 15,
    paddingVertical: 14,
    marginBottom: 14
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10
  },
  titleCol: {
    flex: 1,
    minWidth: 0
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  subtitle: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    marginTop: 2
  }
});
