import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  buildShopTimeFrom12h,
  formatShopTime12h,
  parseShopTime12hParts,
  TimePeriod
} from '@quickcut/shared';
import { AppText, Button, Card, Chip, SegmentedControl, useTheme } from '@quickcut/ui';

type ActiveField = 'opening' | 'closing' | null;

interface ShopHoursPickerProps {
  openingTime: string;
  closingTime: string;
  onChangeOpeningTime: (nextTimeHHMMSS: string) => void;
  onChangeClosingTime: (nextTimeHHMMSS: string) => void;
  disabled?: boolean;
}

const OPENING_PRESETS: readonly { label: string; value: string }[] = [
  { label: '7:00 AM', value: '07:00:00' },
  { label: '8:00 AM', value: '08:00:00' },
  { label: '9:00 AM', value: '09:00:00' },
  { label: '9:30 AM', value: '09:30:00' },
  { label: '10:00 AM', value: '10:00:00' },
  { label: '11:00 AM', value: '11:00:00' }
];

const CLOSING_PRESETS: readonly { label: string; value: string }[] = [
  { label: '6:00 PM', value: '18:00:00' },
  { label: '7:00 PM', value: '19:00:00' },
  { label: '8:00 PM', value: '20:00:00' },
  { label: '9:00 PM', value: '21:00:00' },
  { label: '9:30 PM', value: '21:30:00' },
  { label: '10:00 PM', value: '22:00:00' },
  { label: '11:00 PM', value: '23:00:00' }
];

const MINUTE_OPTIONS: readonly number[] = [0, 15, 30, 45];

const PERIOD_OPTIONS = [
  { key: 'AM' as const, label: 'AM' },
  { key: 'PM' as const, label: 'PM' }
];

export function ShopHoursPicker({
  openingTime,
  closingTime,
  onChangeOpeningTime,
  onChangeClosingTime,
  disabled = false
}: ShopHoursPickerProps) {
  const theme = useTheme();
  const [activeField, setActiveField] = useState<ActiveField>(null);

  const currentField = activeField;
  const currentValue = currentField === 'closing' ? closingTime : openingTime;
  const currentFallback = currentField === 'closing' ? '21:00:00' : '09:00:00';
  const currentParts = parseShopTime12hParts(currentValue, currentFallback);
  const presets = currentField === 'closing' ? CLOSING_PRESETS : OPENING_PRESETS;

  const commitParts = (hour12: number, minute: number, period: TimePeriod) => {
    const next = buildShopTimeFrom12h(hour12, minute, period);
    if (currentField === 'closing') {
      onChangeClosingTime(next);
    } else if (currentField === 'opening') {
      onChangeOpeningTime(next);
    }
  };

  const stepHour = (delta: number) => {
    const nextHour = ((currentParts.hour12 - 1 + delta + 12) % 12) + 1;
    commitParts(nextHour, currentParts.minute, currentParts.period);
  };

  const stepMinute = (delta: number) => {
    const nextMinute = (currentParts.minute + delta + 60) % 60;
    commitParts(currentParts.hour12, nextMinute, currentParts.period);
  };

  const toggleField = (field: 'opening' | 'closing') => {
    if (disabled) return;
    setActiveField(prev => (prev === field ? null : field));
  };

  return (
    <View style={styles.wrapper}>
      <AppText variant="micro" color="muted" weight="700" style={styles.sectionLabel}>
        OPERATING HOURS (AM / PM)
      </AppText>

      <View style={styles.tilesRow}>
        <TouchableOpacity
          activeOpacity={0.85}
          disabled={disabled}
          onPress={() => toggleField('opening')}
          accessibilityRole="button"
          accessibilityLabel={`Opening time ${formatShopTime12h(openingTime)}`}
          style={[
            styles.timeTile,
            {
              backgroundColor: theme.colors.surface,
              borderColor:
                activeField === 'opening' ? theme.colors.accent : theme.colors.borderStrong,
              borderRadius: theme.radius.md
            },
            activeField === 'opening' && styles.activeTileBorder
          ]}
        >
          <View style={styles.tileTopRow}>
            <Ionicons name="sunny-outline" size={14} color={theme.colors.accent} />
            <AppText variant="micro" color="secondary" weight="700">
              OPENING
            </AppText>
          </View>
          <AppText variant="subheading" weight="800">
            {formatShopTime12h(openingTime)}
          </AppText>
          <AppText variant="micro" color="accent" weight="600">
            {activeField === 'opening' ? 'Editing below' : 'Tap to set'}
          </AppText>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.85}
          disabled={disabled}
          onPress={() => toggleField('closing')}
          accessibilityRole="button"
          accessibilityLabel={`Closing time ${formatShopTime12h(closingTime)}`}
          style={[
            styles.timeTile,
            {
              backgroundColor: theme.colors.surface,
              borderColor:
                activeField === 'closing' ? theme.colors.accent : theme.colors.borderStrong,
              borderRadius: theme.radius.md
            },
            activeField === 'closing' && styles.activeTileBorder
          ]}
        >
          <View style={styles.tileTopRow}>
            <Ionicons name="moon-outline" size={14} color={theme.colors.accent} />
            <AppText variant="micro" color="secondary" weight="700">
              CLOSING
            </AppText>
          </View>
          <AppText variant="subheading" weight="800">
            {formatShopTime12h(closingTime)}
          </AppText>
          <AppText variant="micro" color="accent" weight="600">
            {activeField === 'closing' ? 'Editing below' : 'Tap to set'}
          </AppText>
        </TouchableOpacity>
      </View>

      {currentField ? (
        <Card muted style={[styles.pickerCard, { borderColor: theme.colors.accentBorder }]}>
          <View style={styles.pickerHeader}>
            <AppText variant="caption" weight="800">
              {currentField === 'opening' ? 'Set Opening Time' : 'Set Closing Time'}
            </AppText>
            <AppText variant="subheading" color="accent" weight="800">
              {formatShopTime12h(
                buildShopTimeFrom12h(currentParts.hour12, currentParts.minute, currentParts.period)
              )}
            </AppText>
          </View>

          <AppText variant="micro" color="muted" weight="700">
            QUICK PICK
          </AppText>
          <View style={styles.presetWrap}>
            {presets.map(preset => {
              const isSelected =
                buildShopTimeFrom12h(
                  currentParts.hour12,
                  currentParts.minute,
                  currentParts.period
                ) === preset.value;
              return (
                <Chip
                  key={preset.value}
                  label={preset.label}
                  selected={isSelected}
                  onPress={() => {
                    if (currentField === 'closing') {
                      onChangeClosingTime(preset.value);
                    } else {
                      onChangeOpeningTime(preset.value);
                    }
                  }}
                />
              );
            })}
          </View>

          <View style={styles.controlsGrid}>
            <View style={styles.controlBlock}>
              <AppText variant="micro" color="muted" weight="700">
                HOUR
              </AppText>
              <View style={styles.stepperRow}>
                <Button
                  label="-"
                  variant="outline"
                  size="sm"
                  onPress={() => stepHour(-1)}
                  style={styles.stepBtn}
                />
                <AppText variant="subheading" weight="800" style={styles.stepVal}>
                  {currentParts.hour12}
                </AppText>
                <Button
                  label="+"
                  variant="outline"
                  size="sm"
                  onPress={() => stepHour(1)}
                  style={styles.stepBtn}
                />
              </View>
            </View>

            <View style={styles.controlBlock}>
              <AppText variant="micro" color="muted" weight="700">
                MINUTE
              </AppText>
              <View style={styles.stepperRow}>
                <Button
                  label="-5"
                  variant="outline"
                  size="sm"
                  onPress={() => stepMinute(-5)}
                  style={styles.stepBtn}
                />
                <AppText variant="subheading" weight="800" style={styles.stepVal}>
                  {String(currentParts.minute).padStart(2, '0')}
                </AppText>
                <Button
                  label="+5"
                  variant="outline"
                  size="sm"
                  onPress={() => stepMinute(5)}
                  style={styles.stepBtn}
                />
              </View>
            </View>
          </View>

          <View style={styles.minuteChipsRow}>
            {MINUTE_OPTIONS.map(min => (
              <Chip
                key={min}
                label={`:${String(min).padStart(2, '0')}`}
                selected={currentParts.minute === min}
                onPress={() => commitParts(currentParts.hour12, min, currentParts.period)}
              />
            ))}
          </View>

          <SegmentedControl
            options={PERIOD_OPTIONS}
            value={currentParts.period}
            onChange={nextPeriod =>
              commitParts(currentParts.hour12, currentParts.minute, nextPeriod)
            }
          />

          <View style={styles.pickerFooter}>
            {currentField === 'opening' ? (
              <Button
                label="Next: Closing Time"
                variant="outline"
                size="sm"
                iconRight="arrow-forward"
                onPress={() => setActiveField('closing')}
                style={styles.footerActionBtn}
              />
            ) : null}
            <Button
              label="Done"
              variant="primary"
              size="sm"
              onPress={() => setActiveField(null)}
              style={styles.footerActionBtn}
            />
          </View>
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 8
  },
  sectionLabel: {
    letterSpacing: 0.6
  },
  tilesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  timeTile: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 154,
    minWidth: 0,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 3
  },
  activeTileBorder: {
    borderWidth: 1.5
  },
  tileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  pickerCard: {
    gap: 10,
    padding: 12
  },
  pickerHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  presetWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  controlsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  controlBlock: { flexGrow: 1, flexShrink: 1, flexBasis: 154, minWidth: 0, gap: 6 },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4
  },
  stepBtn: {
    minWidth: 42,
    paddingHorizontal: 10
  },
  stepVal: {
    minWidth: 28,
    textAlign: 'center'
  },
  minuteChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  pickerFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2
  },
  footerActionBtn: { flexGrow: 1, flexShrink: 1, flexBasis: 154, minWidth: 0 }
});
