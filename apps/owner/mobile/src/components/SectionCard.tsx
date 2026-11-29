import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { ownerTheme } from '../theme';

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
          <View style={styles.titleWrap}>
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
    backgroundColor: ownerTheme.surface,
    borderRadius: ownerTheme.radii.lg,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    paddingHorizontal: 16,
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
  titleWrap: {
    flex: 1,
    minWidth: 0
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: ownerTheme.textPrimary
  },
  subtitle: {
    fontSize: 12,
    color: ownerTheme.textSecondary,
    marginTop: 2
  }
});
