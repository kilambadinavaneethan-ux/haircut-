import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText } from '../components/AppText';
import { useTheme } from '../theme';
import { useReducedMotion } from './useMotionPreferences';

export interface AnimatedCounterProps {
  value: number;
  label?: string;
}

/**
 * Animated selected-count badge that gently pops when the count changes.
 */
export function AnimatedCounter({ value, label }: AnimatedCounterProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const prevRef = useRef(value);

  useEffect(() => {
    if (prevRef.current === value) return;
    prevRef.current = value;
    if (reduced) return;
    scale.setValue(0.82);
    Animated.spring(scale, {
      toValue: 1,
      speed: 28,
      bounciness: 6,
      useNativeDriver: true
    }).start();
  }, [value, reduced, scale]);

  return (
    <Animated.View
      style={[
        styles.counterPill,
        {
          backgroundColor: theme.colors.accent,
          transform: [{ scale }]
        }
      ]}
    >
      <AppText variant="micro" weight="800" style={styles.counterText}>
        {value}
        {label ? ` ${label}` : ''}
      </AppText>
    </Animated.View>
  );
}

export interface SelectionStackItem {
  id: string;
  label: string;
}

export interface AnimatedSelectionStackProps {
  items: readonly SelectionStackItem[];
  onRemove?: (id: string) => void;
  onSelectAll?: () => void;
  onClear?: () => void;
  totalLabel?: string;
}

/**
 * 10. Multi-Selection Stacking feedback.
 * Shows stacked golden chip icons, selected count badge, and quick Select All / Clear controls.
 */
export function AnimatedSelectionStack({
  items,
  onRemove,
  onSelectAll,
  onClear,
  totalLabel
}: AnimatedSelectionStackProps) {
  const theme = useTheme();
  if (items.length === 0) return null;

  const stackPreview = items.slice(0, 3);

  return (
    <View
      style={[
        styles.stackCard,
        {
          backgroundColor: theme.mode === 'dark' ? '#2B221E' : '#FBF4E6',
          borderColor: theme.colors.accent
        }
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.stackVisual}>
          {stackPreview.map((item, idx) => (
            <View
              key={item.id}
              style={[
                styles.stackDot,
                {
                  marginLeft: idx === 0 ? 0 : -10,
                  zIndex: 3 - idx,
                  backgroundColor: theme.mode === 'dark' ? '#241914' : '#3B2118',
                  borderColor: theme.colors.accent
                }
              ]}
            >
              <Ionicons name="checkmark" size={12} color="#E4BA68" />
            </View>
          ))}
          <AnimatedCounter
            value={items.length}
            label={items.length === 1 ? 'selected' : 'selected'}
          />
        </View>

        <View style={styles.controls}>
          {totalLabel ? (
            <AppText variant="caption" weight="800" color="primary">
              {totalLabel}
            </AppText>
          ) : null}
          {onSelectAll ? (
            <TouchableOpacity onPress={onSelectAll} hitSlop={8}>
              <AppText variant="micro" weight="700" style={{ color: theme.colors.link }}>
                Select all
              </AppText>
            </TouchableOpacity>
          ) : null}
          {onClear ? (
            <TouchableOpacity onPress={onClear} hitSlop={8}>
              <AppText variant="micro" weight="700" color="secondary">
                Clear
              </AppText>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {onRemove ? (
        <View style={styles.chipsRow}>
          {items.map(item => (
            <TouchableOpacity
              key={item.id}
              onPress={() => onRemove(item.id)}
              activeOpacity={0.8}
              style={[
                styles.chip,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border
                }
              ]}
            >
              <AppText variant="micro" weight="600" color="primary">
                {item.label}
              </AppText>
              <Ionicons name="close" size={12} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  counterPill: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3
  },
  counterText: {
    color: '#21130D'
  },
  stackCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 8
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap'
  },
  stackVisual: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  stackDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4
  }
});
