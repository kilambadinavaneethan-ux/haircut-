import React, { useState } from 'react';
import { LayoutAnimation, Platform, Pressable, StyleSheet, UIManager, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../theme';
import { AppText } from '../AppText';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  try {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  } catch {
    // Fabric / new arch handles layout animations natively
  }
}

export interface ExpandableSectionProps {
  title: string;
  subtitle?: string;
  badgeText?: string;
  defaultExpanded?: boolean;
  children: React.ReactNode;
}

/**
 * Progressive Disclosure accordion card with >= 48dp accessible touch header.
 */
export function ExpandableSection({
  title,
  subtitle,
  badgeText,
  defaultExpanded = false,
  children
}: ExpandableSectionProps) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(defaultExpanded);

  const toggle = () => {
    try {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    } catch {
      // Safe fallback
    }
    setExpanded(prev => !prev);
  };

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border
        }
      ]}
    >
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={styles.header}
      >
        <View style={styles.titleCol}>
          <AppText variant="body" weight="700" color="primary">
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="micro" color="secondary">
              {subtitle}
            </AppText>
          ) : null}
        </View>
        <View style={styles.rightRow}>
          {badgeText ? (
            <View style={[styles.badge, { backgroundColor: theme.colors.surfaceMuted }]}>
              <AppText variant="micro" weight="700" color="secondary">
                {badgeText}
              </AppText>
            </View>
          ) : null}
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={theme.colors.textSecondary}
          />
        </View>
      </Pressable>

      {expanded ? (
        <View style={[styles.body, { borderTopColor: theme.colors.borderSubtle }]}>{children}</View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden'
  },
  header: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10
  },
  titleCol: { flex: 1, gap: 2 },
  rightRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  body: {
    borderTopWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 10
  }
});
