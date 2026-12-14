import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SALON_TYPE_BADGES, type SalonType } from '@quickcut/shared';
import { AppText, useTheme } from '@quickcut/ui';

interface SalonTypeSelectorProps {
  value: SalonType | null;
  onChange: (next: SalonType) => void;
  disabled?: boolean;
  title?: string;
}

const SALON_TYPE_ORDER: readonly SalonType[] = ['men', 'women', 'unisex'];

export function SalonTypeSelector({
  value,
  onChange,
  disabled = false,
  title = 'Select Your Salon Type *'
}: SalonTypeSelectorProps) {
  const theme = useTheme();

  return (
    <View style={styles.wrap}>
      <AppText variant="caption" weight="800" color="secondary">
        {title}
      </AppText>
      <View style={styles.cardsStack}>
        {SALON_TYPE_ORDER.map(type => {
          const meta = SALON_TYPE_BADGES[type];
          const isSelected = value === type;
          return (
            <TouchableOpacity
              key={type}
              activeOpacity={0.85}
              disabled={disabled}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected, disabled }}
              onPress={() => onChange(type)}
              style={[
                styles.card,
                {
                  backgroundColor: isSelected ? theme.colors.surface : theme.colors.surfaceMuted,
                  borderColor: isSelected ? meta.color : theme.colors.border,
                  borderWidth: isSelected ? 2 : 1
                }
              ]}
            >
              <View style={[styles.iconBox, { backgroundColor: meta.bgColor }]}>
                <Ionicons name={meta.icon} size={22} color={meta.color} />
              </View>
              <View style={styles.textCol}>
                <AppText variant="body" weight="800">
                  {meta.label}
                </AppText>
                <AppText variant="micro" color="secondary">
                  {meta.description}
                </AppText>
              </View>
              <Ionicons
                name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={isSelected ? meta.color : theme.colors.textMuted}
              />
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8
  },
  cardsStack: {
    gap: 8
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    padding: 12
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  textCol: {
    flex: 1,
    gap: 2
  }
});
