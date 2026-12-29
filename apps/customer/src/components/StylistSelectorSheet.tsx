import { ProfessionalAvatar } from './SalonMedia';
import React, { useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type Barber,
  type Service,
  type StaffService,
  type StylistPreferenceGender
} from '@quickcut/shared';
import { AppText, ModalSheet, useTheme } from '@quickcut/ui';
import { getStylistPreferenceLabel } from '../utils/salonBookingUi';

interface StylistSelectorSheetProps {
  barbers: Barber[];
  qualifiedStylists: Barber[];
  staffServices: StaffService[];
  selectedServices: Service[];
  barberId: string | null;
  preferredGender: StylistPreferenceGender;
  estimatedWaitMinutes: number;
  onSelectBarber: (barberId: string | null) => void;
  onSelectGender: (gender: StylistPreferenceGender) => void;
}

const GENERAL_PREFERENCES: readonly {
  key: StylistPreferenceGender;
  title: string;
  subtitle: string;
}[] = [
  {
    key: 'any',
    title: 'Any qualified stylist',
    subtitle: 'Assigns the earliest available qualified stylist'
  },
  {
    key: 'male',
    title: 'Male stylist',
    subtitle: 'Prefer an available male stylist'
  },
  {
    key: 'female',
    title: 'Female stylist',
    subtitle: 'Prefer an available female stylist'
  }
];

export function StylistSelectorSheet({
  barbers,
  qualifiedStylists,
  staffServices,
  selectedServices,
  barberId,
  preferredGender,
  estimatedWaitMinutes,
  onSelectBarber,
  onSelectGender
}: StylistSelectorSheetProps) {
  const theme = useTheme();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [multiSpecialistExpanded, setMultiSpecialistExpanded] = useState(false);

  const selectedLabel = useMemo(
    () => getStylistPreferenceLabel({ barberId, preferredGender, barbers }),
    [barberId, barbers, preferredGender]
  );

  const eligibleStylists = useMemo(() => {
    if (selectedServices.length === 0) {
      return barbers;
    }
    if (preferredGender === 'any') {
      return qualifiedStylists;
    }
    return qualifiedStylists.filter(
      stylist => !stylist.gender || stylist.gender === preferredGender
    );
  }, [barbers, preferredGender, qualifiedStylists, selectedServices.length]);

  const multiServiceSpecialistRequired =
    selectedServices.length > 1 && qualifiedStylists.length === 0;

  if (barbers.length === 0) {
    return null;
  }

  const handleSelectGeneral = (gender: StylistPreferenceGender) => {
    onSelectBarber(null);
    onSelectGender(gender);
    setSheetOpen(false);
  };

  const handleSelectSpecific = (stylistId: string) => {
    onSelectGender('any');
    onSelectBarber(stylistId);
    setSheetOpen(false);
  };

  const getStylistsForService = (serviceId: string): string => {
    const mapped = staffServices.filter(item => item.service_id === serviceId && item.is_active);
    if (mapped.length === 0) {
      return 'Any available stylist';
    }
    const names = mapped
      .map(item => barbers.find(b => b.id === item.barber_id))
      .filter((b): b is Barber => Boolean(b))
      .map(b => b.display_name || b.name);
    return names.length > 0 ? names.join(', ') : 'Assigned at salon';
  };

  const waitLabel =
    estimatedWaitMinutes < 0
      ? null
      : estimatedWaitMinutes < 5
        ? '< 5 min wait'
        : `~${estimatedWaitMinutes} min wait`;

  return (
    <View style={styles.container}>
      <AppText variant="body" weight="700">
        Stylist Preference
      </AppText>

      <TouchableOpacity
        activeOpacity={0.75}
        onPress={() => setSheetOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Stylist preference: ${selectedLabel}. Tap to choose your stylist.`}
        style={[
          styles.selectorButton,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border
          }
        ]}
      >
        <AppText variant="body" weight="600" numberOfLines={1} style={styles.selectorText}>
          {selectedLabel}
        </AppText>
        <Ionicons name="chevron-down" size={16} color={theme.colors.textSecondary} />
      </TouchableOpacity>

      {multiServiceSpecialistRequired ? (
        <View
          style={[
            styles.multiSpecialistCard,
            {
              backgroundColor: theme.colors.surfaceMuted,
              borderColor: theme.colors.border
            }
          ]}
        >
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => setMultiSpecialistExpanded(prev => !prev)}
            accessibilityRole="button"
            style={styles.multiSpecialistHeader}
          >
            <AppText variant="caption" weight="600" style={styles.multiSpecialistTitle}>
              Different specialists handle your selected services
            </AppText>
            <Ionicons
              name={multiSpecialistExpanded ? 'chevron-up' : 'chevron-down'}
              size={15}
              color={theme.colors.textSecondary}
            />
          </TouchableOpacity>

          {multiSpecialistExpanded ? (
            <View style={styles.specialistList}>
              {selectedServices.map(service => (
                <View key={service.id} style={styles.specialistRow}>
                  <AppText variant="caption" weight="600" style={styles.serviceCol}>
                    {service.name}
                  </AppText>
                  <AppText variant="caption" color="secondary" style={styles.stylistCol}>
                    {getStylistsForService(service.id)}
                  </AppText>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      <ModalSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Choose your stylist"
      >
        <View style={styles.sheetSection}>
          {GENERAL_PREFERENCES.map(option => {
            const active = barberId === null && preferredGender === option.key;
            return (
              <TouchableOpacity
                key={option.key}
                activeOpacity={0.75}
                onPress={() => handleSelectGeneral(option.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[
                  styles.optionRow,
                  {
                    backgroundColor: active ? theme.colors.accentSoft : theme.colors.surface,
                    borderColor: active ? theme.colors.accent : theme.colors.border
                  }
                ]}
              >
                <View style={styles.optionBody}>
                  <AppText variant="body" weight="700">
                    {option.title}
                  </AppText>
                  <AppText variant="caption" color="secondary">
                    {option.subtitle}
                  </AppText>
                </View>
                {active ? (
                  <Ionicons name="checkmark-circle" size={20} color={theme.colors.ink} />
                ) : null}
              </TouchableOpacity>
            );
          })}

          {eligibleStylists.length > 0 ? (
            <View style={styles.specificGroup}>
              <AppText variant="caption" weight="700" color="muted" style={styles.groupHeading}>
                SELECT A SPECIFIC STYLIST
              </AppText>

              {eligibleStylists.map(stylist => {
                const name = stylist.display_name || stylist.name;
                const active = barberId === stylist.id;
                const specialization =
                  stylist.specialization ||
                  (stylist.years_experience
                    ? `${stylist.years_experience} yrs experience`
                    : 'Stylist');
                const availability = stylist.is_active !== false ? 'Available' : 'Unavailable';
                const statusMeta = waitLabel ? `${availability} · ${waitLabel}` : availability;

                return (
                  <TouchableOpacity
                    key={stylist.id}
                    activeOpacity={0.75}
                    onPress={() => handleSelectSpecific(stylist.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[
                      styles.optionRow,
                      {
                        backgroundColor: active ? theme.colors.accentSoft : theme.colors.surface,
                        borderColor: active ? theme.colors.accent : theme.colors.border
                      }
                    ]}
                  >
                    <ProfessionalAvatar stylist={stylist} size="sm" />
                    <View style={styles.optionBody}>
                      <AppText variant="body" weight="700">
                        {name}
                      </AppText>
                      <AppText variant="caption" color="secondary">
                        {specialization}
                      </AppText>
                      <AppText variant="micro" color="muted">
                        {statusMeta}
                      </AppText>
                    </View>
                    {active ? (
                      <Ionicons name="checkmark-circle" size={20} color={theme.colors.ink} />
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}
        </View>
      </ModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8
  },
  selectorButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 46
  },
  selectorText: {
    flex: 1
  },
  multiSpecialistCard: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8
  },
  multiSpecialistHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  multiSpecialistTitle: {
    flex: 1
  },
  specialistList: {
    gap: 6
  },
  specialistRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10
  },
  serviceCol: {
    flex: 1
  },
  stylistCol: {
    flex: 1,
    textAlign: 'right'
  },
  sheetSection: {
    gap: 8,
    paddingBottom: 8
  },
  specificGroup: {
    gap: 8,
    marginTop: 6
  },
  groupHeading: {
    letterSpacing: 0.4
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 54
  },
  optionBody: {
    flex: 1,
    gap: 2
  }
});
