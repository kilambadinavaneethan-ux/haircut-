import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  filterServicesByAudience,
  type SalonType,
  Service,
  type ServiceAudience
} from '@quickcut/shared';
import {
  AppText,
  Card,
  EmptyState,
  FilterChips,
  LoadingState,
  StatusPill,
  useTheme
} from '@quickcut/ui';

interface ShopServicesSectionProps {
  loading: boolean;
  salonType?: SalonType | string | null;
  services: Service[];
  selectedServiceIds: string[];
  audienceFilter: 'all' | ServiceAudience | 'common';
  onChangeAudienceFilter: (next: 'all' | ServiceAudience | 'common') => void;
  onToggleService: (id: string) => void;
}

const AUDIENCE_FILTER_OPTIONS = [
  { key: 'all' as const, label: 'All Services' },
  { key: 'men' as const, label: "Men's" },
  { key: 'women' as const, label: "Women's" },
  { key: 'common' as const, label: 'Common' }
];

export function ShopServicesSection({
  loading,
  salonType,
  services,
  selectedServiceIds,
  audienceFilter,
  onChangeAudienceFilter,
  onToggleService
}: ShopServicesSectionProps) {
  const theme = useTheme();

  if (loading) {
    return <LoadingState message="Loading salon menu..." />;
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

  const showAudienceFilter = salonType === 'unisex';
  const displayedServices = showAudienceFilter
    ? filterServicesByAudience(services, audienceFilter)
    : services;

  return (
    <View style={styles.sectionGap}>
      <View style={styles.headerRow}>
        <AppText variant="subheading" weight="700">
          Select Services
        </AppText>
        <AppText variant="micro" color="muted">
          Tap to add multiple services
        </AppText>
      </View>

      {showAudienceFilter ? (
        <FilterChips
          scrollable
          options={AUDIENCE_FILTER_OPTIONS}
          value={audienceFilter}
          onChange={onChangeAudienceFilter}
        />
      ) : null}

      {displayedServices.length === 0 ? (
        <EmptyState
          icon="filter-outline"
          title="No Matching Services"
          subtitle="No services match the selected audience filter."
        />
      ) : (
        displayedServices.map(service => {
          const isSelected = selectedServiceIds.includes(service.id);
          const audienceLabel =
            service.service_audience === 'men'
              ? 'Men'
              : service.service_audience === 'women'
                ? 'Women'
                : 'Common';

          return (
            <Card
              key={service.id}
              highlighted={isSelected}
              onPress={() => onToggleService(service.id)}
              accessibilityLabel={`${service.name}, ₹${service.price}, ${service.avg_minutes} minutes`}
              style={[
                styles.serviceCard,
                isSelected && { borderColor: theme.colors.accent, borderWidth: 1.5 }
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
                  <Ionicons name="checkmark" size={14} color={theme.colors.accent} />
                ) : null}
              </View>

              <View style={styles.serviceDetails}>
                <View style={styles.titleRow}>
                  <AppText variant="body" weight="700" style={styles.serviceName}>
                    {service.name}
                  </AppText>
                  {salonType === 'unisex' ? (
                    <StatusPill
                      label={audienceLabel}
                      tone={
                        service.service_audience === 'men'
                          ? 'info'
                          : service.service_audience === 'women'
                            ? 'accent'
                            : 'neutral'
                      }
                    />
                  ) : null}
                </View>

                {service.service_description ? (
                  <AppText variant="micro" color="secondary" numberOfLines={2}>
                    {service.service_description}
                  </AppText>
                ) : null}

                <View style={styles.durationRow}>
                  <Ionicons name="time-outline" size={12} color={theme.colors.textMuted} />
                  <AppText variant="caption" color="muted">
                    {service.avg_minutes} mins
                  </AppText>
                  {service.supports_live_queue === false ? (
                    <StatusPill label="Appointment only" tone="warning" icon="calendar-outline" />
                  ) : null}
                </View>
              </View>

              <AppText variant="subheading" color="accent" weight="800">
                ₹{service.price}
              </AppText>
            </Card>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    gap: 10
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  serviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14
  },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  serviceDetails: {
    flex: 1,
    gap: 4
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6
  },
  serviceName: {
    flex: 1
  },
  durationRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6
  }
});
