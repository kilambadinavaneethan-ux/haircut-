import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, ModalSheet, useTheme } from '@quickcut/ui';
import type { BookingMode } from '../utils/salonBookingUi';

interface BookingTypeSheetProps {
  bookingMode: BookingMode;
  onChangeBookingMode: (mode: BookingMode) => void;
  supportsLiveQueue: boolean;
  supportsAppointments: boolean;
}

const BOOKING_OPTIONS: readonly {
  mode: BookingMode;
  title: string;
  subtitle: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}[] = [
  {
    mode: 'live_queue',
    title: 'Join Live Queue',
    subtitle: 'Join the current shop queue right now',
    icon: 'flash-outline'
  },
  {
    mode: 'appointment',
    title: 'Book Appointment',
    subtitle: 'Reserve a scheduled date and time slot',
    icon: 'calendar-outline'
  }
];

export function BookingTypeSheet({
  bookingMode,
  onChangeBookingMode,
  supportsLiveQueue,
  supportsAppointments
}: BookingTypeSheetProps) {
  const theme = useTheme();
  const [sheetOpen, setSheetOpen] = useState(false);

  if (!supportsLiveQueue || !supportsAppointments) {
    return null;
  }

  const currentLabel = bookingMode === 'appointment' ? 'Book Appointment' : 'Live Queue';

  const handleSelect = (mode: BookingMode) => {
    onChangeBookingMode(mode);
    setSheetOpen(false);
  };

  return (
    <>
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={() => setSheetOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Booking Type: ${currentLabel}. Tap to change.`}
        style={[
          styles.selectorRow,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border
          }
        ]}
      >
        <View style={styles.leftGroup}>
          <AppText variant="caption" color="muted">
            Booking Type:
          </AppText>
          <AppText variant="body" weight="700">
            {currentLabel}
          </AppText>
        </View>
        <Ionicons name="chevron-down" size={16} color={theme.colors.textSecondary} />
      </TouchableOpacity>

      <ModalSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Select Booking Type"
      >
        <View style={styles.sheetList}>
          {BOOKING_OPTIONS.map(option => {
            const active = bookingMode === option.mode;
            return (
              <TouchableOpacity
                key={option.mode}
                activeOpacity={0.75}
                onPress={() => handleSelect(option.mode)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[
                  styles.sheetOption,
                  {
                    backgroundColor: active ? theme.colors.accentSoft : theme.colors.surface,
                    borderColor: active ? theme.colors.accent : theme.colors.border
                  }
                ]}
              >
                <View style={styles.optionLeft}>
                  <View
                    style={[
                      styles.iconWrap,
                      {
                        backgroundColor: active ? theme.colors.ink : theme.colors.surfaceMuted
                      }
                    ]}
                  >
                    <Ionicons
                      name={option.icon}
                      size={18}
                      color={active ? theme.colors.onInk : theme.colors.textSecondary}
                    />
                  </View>
                  <View style={styles.optionText}>
                    <AppText variant="body" weight="700">
                      {option.title}
                    </AppText>
                    <AppText variant="caption" color="secondary">
                      {option.subtitle}
                    </AppText>
                  </View>
                </View>

                {active ? (
                  <Ionicons name="checkmark-circle" size={20} color={theme.colors.ink} />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </ModalSheet>
    </>
  );
}

const styles = StyleSheet.create({
  selectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 46
  },
  leftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  sheetList: {
    gap: 10,
    paddingBottom: 8
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1
  },
  optionLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  optionText: {
    flex: 1,
    gap: 2
  }
});
