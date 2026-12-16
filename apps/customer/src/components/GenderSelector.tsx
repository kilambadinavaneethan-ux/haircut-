import React from 'react';
import { LayoutChangeEvent, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { CustomerGender, UI_ERROR_COLORS } from '@quickcut/shared';
import { AppText, FieldError, usePreferences, useTheme } from '@quickcut/ui';

interface GenderSelectorProps {
  value: CustomerGender | string | null | undefined;
  onChange: (next: 'male' | 'female') => void;
  errorText?: string;
  onWrapperLayout?: (e: LayoutChangeEvent) => void;
  required?: boolean;
}

const GENDER_OPTIONS: Array<{
  value: 'male' | 'female';
  labelKey: 'gender.male' | 'gender.female';
  icon: 'male-outline' | 'female-outline';
}> = [
  { value: 'male', labelKey: 'gender.male', icon: 'male-outline' },
  { value: 'female', labelKey: 'gender.female', icon: 'female-outline' }
];

/**
 * Mandatory binary gender selector (Male / Female) shared between registration and profile editing.
 * Never clears a previously completed selection back to null.
 */
export function GenderSelector({
  value,
  onChange,
  errorText,
  onWrapperLayout,
  required = true
}: GenderSelectorProps) {
  const theme = useTheme();
  const { t } = usePreferences();
  const hasError = Boolean(errorText);

  return (
    <View style={styles.container} onLayout={onWrapperLayout}>
      <AppText variant="caption" weight="700" color="secondary" style={styles.label}>
        {required ? `${t('gender.label')} *` : t('gender.label')}
      </AppText>

      <View style={styles.optionsRow}>
        {GENDER_OPTIONS.map(option => {
          const selected = value === option.value;
          const label = t(option.labelKey);
          return (
            <TouchableOpacity
              key={option.value}
              onPress={() => onChange(option.value)}
              activeOpacity={0.8}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={label}
              style={[
                styles.optionBtn,
                {
                  backgroundColor: selected
                    ? theme.colors.ink
                    : hasError
                      ? UI_ERROR_COLORS.background
                      : theme.colors.surface,
                  borderColor: selected
                    ? theme.colors.ink
                    : hasError
                      ? UI_ERROR_COLORS.border
                      : theme.colors.accentBorder
                }
              ]}
            >
              <Ionicons
                name={option.icon}
                size={16}
                color={selected ? theme.colors.surface : theme.colors.ink}
              />
              <AppText
                variant="caption"
                weight="600"
                numberOfLines={1}
                style={[
                  styles.optionText,
                  { color: selected ? theme.colors.surface : theme.colors.ink }
                ]}
              >
                {label}
              </AppText>
            </TouchableOpacity>
          );
        })}
      </View>

      <FieldError message={errorText} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 8
  },
  label: {
    letterSpacing: 0.2,
    marginBottom: 6
  },
  optionsRow: {
    flexDirection: 'row',
    gap: 10
  },
  optionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.2
  },
  optionText: {
    flexShrink: 1,
    textAlign: 'center'
  }
});
