import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Service } from '@quickcut/shared';
import { AppText, Card, EmptyState, LoadingState, useTheme } from '@quickcut/ui';

interface ShopServicesSectionProps {
  loading: boolean;
  services: Service[];
  selectedServiceId: string | null;
  onSelectService: (id: string) => void;
}

export function ShopServicesSection({
  loading,
  services,
  selectedServiceId,
  onSelectService
}: ShopServicesSectionProps) {
  const theme = useTheme();

  if (loading) {
    return <LoadingState message="Loading shop menu..." />;
  }

  if (services.length === 0) {
    return (
      <EmptyState
        icon="cut-outline"
        title="No Services Listed"
        subtitle="This shop has not published active services yet."
      />
    );
  }

  return (
    <View style={styles.sectionGap}>
      <AppText variant="subheading" weight="700">
        Select Service for Cut
      </AppText>

      {services.map(service => {
        const isSelected = service.id === selectedServiceId;
        return (
          <Card
            key={service.id}
            highlighted={isSelected}
            onPress={() => onSelectService(service.id)}
            accessibilityLabel={`${service.name}, ₹${service.price}, ${service.avg_minutes} minutes`}
            style={[
              styles.serviceCard,
              isSelected && { borderColor: theme.colors.accent, borderWidth: 1.5 }
            ]}
          >
            <View
              style={[
                styles.radioCircle,
                {
                  borderColor: isSelected ? theme.colors.ink : theme.colors.borderStrong,
                  backgroundColor: isSelected ? theme.colors.ink : theme.colors.surface
                }
              ]}
            >
              {isSelected ? (
                <View style={[styles.radioDot, { backgroundColor: theme.colors.accent }]} />
              ) : null}
            </View>

            <View style={styles.serviceDetails}>
              <AppText variant="body" weight="700">
                {service.name}
              </AppText>
              <View style={styles.durationRow}>
                <Ionicons name="time-outline" size={12} color={theme.colors.textMuted} />
                <AppText variant="caption" color="muted">
                  {service.avg_minutes} mins
                </AppText>
              </View>
            </View>

            <AppText variant="subheading" color="accent" weight="800">
              ₹{service.price}
            </AppText>
          </Card>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    gap: 10
  },
  serviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14
  },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5
  },
  serviceDetails: {
    flex: 1,
    gap: 4
  },
  durationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  }
});
