import React, { useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, usePreferences, useTheme, useResponsiveLayout } from '@quickcut/ui';

interface Props {
  kind: 'date' | 'time';
  options: { key: string; label: string }[];
  value: string;
  onChange: (key: string) => void;
}

// The booking hook owns eligibility, local time and selection. Only render the
// already eligible entries, retaining their exact ISO keys, even across DST.
export function AppointmentChoices({ kind, options, value, onChange }: Props) {
  const theme = useTheme(),
    ta = usePreferences().display.language === 'ta';
  const [expanded, setExpanded] = useState(false);
  const { fontScale } = useResponsiveLayout();
  const dates = kind === 'date';
  const fold = !dates && options.length > 9 && options.findIndex(item => item.key === value) < 9;
  const items = (fold && !expanded ? options.slice(0, 9) : options).map(item => {
    const selected = value === item.key;
    return (
      <TouchableOpacity
        key={item.key}
        activeOpacity={0.75}
        onPress={() => onChange(item.key)}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={item.label}
        style={[
          styles.pill,
          dates
            ? styles.date
            : { flexBasis: Math.ceil(98 * Math.max(1, fontScale)), flexGrow: 1, flexShrink: 1 },
          {
            borderColor: selected ? theme.colors.ink : theme.colors.border,
            backgroundColor: selected ? theme.colors.ink : theme.colors.surface
          }
        ]}
      >
        {dates || selected ? (
          <Ionicons
            name={selected ? 'checkmark-circle' : 'calendar-outline'}
            size={16}
            color={selected ? theme.colors.onInk : theme.colors.textSecondary}
          />
        ) : null}
        <AppText
          variant="caption"
          weight={selected ? '700' : '500'}
          color={selected ? 'onInk' : 'primary'}
          style={{ flexShrink: 1 }}
          align="center"
        >
          {item.label}
        </AppText>
      </TouchableOpacity>
    );
  });
  return (
    <View style={styles.group}>
      <AppText variant="caption" weight="600" color="secondary">
        {dates ? (ta ? 'தேதி' : 'Date') : ta ? 'கிடைக்கும் நேரங்கள்' : 'Available times'}
      </AppText>
      {dates ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rail}
        >
          {items}
        </ScrollView>
      ) : (
        <View style={styles.grid}>{items}</View>
      )}
      {fold ? (
        <TouchableOpacity
          style={styles.more}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded(x => !x)}
        >
          <AppText weight="700" color="ink" variant="caption">
            {expanded
              ? ta
                ? 'குறைவாகக் காட்டு'
                : 'Show fewer times'
              : ta
                ? 'அனைத்து நேரங்களும்'
                : 'View all times'}
          </AppText>
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={theme.colors.ink}
          />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  group: { gap: 8 },
  pill: {
    minHeight: 48,
    paddingVertical: 10,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    gap: 5
  },
  date: { minHeight: 60, paddingHorizontal: 14 },
  rail: { gap: 8, paddingRight: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  more: {
    flexDirection: 'row',
    gap: 6,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
