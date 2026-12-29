import React, { useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatCurrencyINR,
  filterServicesByAudience,
  type SalonType,
  Service,
  type ServiceAudience
} from '@quickcut/shared';
import {
  AnimatedSelectionStack,
  AppText,
  EmptyState,
  ModalSheet,
  useResponsiveLayout,
  useTheme
} from '@quickcut/ui';
import { TrimlyLoader } from '../../components/loading';
import {
  type AudienceFilterOptionKey,
  getAvailableServiceAudiences
} from '../../utils/salonBookingUi';

interface ShopServicesSectionProps {
  loading: boolean;
  salonType?: SalonType | string | null;
  services: Service[];
  selectedServiceIds: string[];
  audienceFilter: 'all' | ServiceAudience | 'common';
  onChangeAudienceFilter: (next: 'all' | ServiceAudience | 'common') => void;
  onToggleService: (id: string) => void;
}

export function ShopServicesSection({
  loading,
  services,
  selectedServiceIds,
  audienceFilter,
  onChangeAudienceFilter,
  onToggleService
}: ShopServicesSectionProps) {
  const theme = useTheme();
  const { stack } = useResponsiveLayout();
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  const audienceOptions = useMemo(() => getAvailableServiceAudiences(services), [services]);
  const showAudienceDropdown = audienceOptions.length > 1;

  const activeAudienceLabel = useMemo(() => {
    const matched = audienceOptions.find(opt => opt.key === audienceFilter);
    return matched ? matched.label : 'All Services';
  }, [audienceFilter, audienceOptions]);

  const displayedServices = useMemo(() => {
    if (!showAudienceDropdown) {
      return services;
    }
    return filterServicesByAudience(services, audienceFilter);
  }, [audienceFilter, services, showAudienceDropdown]);

  if (loading) {
    return <TrimlyLoader type="section" context="salon_detail" message="Loading salon menu..." />;
  }

  if (services.length === 0) {
    return (
      <EmptyState
        icon="cut-outline"
        title="No Services Listed"
        subtitle="This salon has not published active services yet."
      />
    );
  }

  const handleSelectAudience = (key: AudienceFilterOptionKey) => {
    onChangeAudienceFilter(key);
    setFilterSheetOpen(false);
  };

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <AppText variant="body" weight="700">
          Select Services
        </AppText>

        {showAudienceDropdown ? (
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => setFilterSheetOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Filter services, currently ${activeAudienceLabel}`}
            style={[
              styles.dropdownTrigger,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderStrong
              }
            ]}
          >
            <AppText variant="caption" weight="600" color="secondary" style={{ flexShrink: 1 }}>
              {activeAudienceLabel}
            </AppText>
            <Ionicons name="chevron-down" size={14} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        ) : null}
      </View>

      {displayedServices.length === 0 ? (
        <EmptyState
          icon="filter-outline"
          title="No Matching Services"
          subtitle="No services match the selected category filter."
        />
      ) : (
        <View
          style={[
            styles.listContainer,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border
            }
          ]}
        >
          {displayedServices.map((service, index) => {
            const isSelected = selectedServiceIds.includes(service.id);
            const isLast = index === displayedServices.length - 1;
            const price = formatCurrencyINR(Math.round(service.price * 100), 2);
            const durationText = `${service.avg_minutes} minutes`;
            const metaLine =
              service.supports_live_queue === false
                ? `${durationText} · Appointment only`
                : durationText;

            return (
              <TouchableOpacity
                key={service.id}
                activeOpacity={0.75}
                onPress={() => onToggleService(service.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isSelected }}
                accessibilityLabel={`${service.name}, ${price}, ${durationText}`}
                style={[
                  styles.serviceRow,
                  {
                    backgroundColor: isSelected ? theme.colors.accentSoft : theme.colors.surface,
                    borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth,
                    borderBottomColor: theme.colors.border
                  }
                ]}
              >
                <View
                  style={[
                    styles.checkBox,
                    {
                      borderColor: isSelected ? theme.colors.ink : theme.colors.borderStrong,
                      backgroundColor: isSelected ? theme.colors.ink : theme.colors.surface
                    }
                  ]}
                >
                  {isSelected ? (
                    <Ionicons name="checkmark" size={13} color={theme.colors.onInk} />
                  ) : null}
                </View>

                <View style={styles.serviceDetails}>
                  <AppText variant="body" weight="600" style={styles.serviceName}>
                    {service.name}
                  </AppText>
                  {service.service_description?.trim() ? (
                    <AppText variant="caption" color="secondary">
                      {service.service_description}
                    </AppText>
                  ) : null}
                  <AppText variant="caption" color="secondary">
                    {metaLine}
                  </AppText>
                  {stack ? (
                    <AppText variant="caption" weight="700">
                      {price}
                    </AppText>
                  ) : null}
                </View>

                {!stack ? (
                  <AppText variant="body" weight="700" color={isSelected ? 'ink' : 'primary'}>
                    {price}
                  </AppText>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {selectedServiceIds.length > 0 ? (
        <AnimatedSelectionStack
          items={services
            .filter(s => selectedServiceIds.includes(s.id))
            .map(s => ({ id: s.id, label: s.name }))}
          onRemove={onToggleService}
        />
      ) : null}

      <ModalSheet
        visible={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Service Category"
      >
        <View style={styles.sheetList}>
          {audienceOptions.map(option => {
            const active = option.key === audienceFilter;
            return (
              <TouchableOpacity
                key={option.key}
                activeOpacity={0.75}
                onPress={() => handleSelectAudience(option.key)}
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
                <AppText variant="body" weight={active ? '700' : '500'}>
                  {option.label}
                </AppText>
                {active ? (
                  <Ionicons name="checkmark-circle" size={18} color={theme.colors.ink} />
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </ModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 8
  },
  headerRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    minHeight: 48
  },
  listContainer: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden'
  },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 11,
    minHeight: 64
  },
  checkBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  },
  serviceDetails: {
    flex: 1,
    gap: 2
  },
  serviceName: {
    lineHeight: 20
  },
  sheetList: {
    gap: 8,
    paddingBottom: 8
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 48
  }
});
