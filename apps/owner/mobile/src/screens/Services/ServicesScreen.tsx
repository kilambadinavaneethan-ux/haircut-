import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Service } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Screen,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT
} from '@quickcut/ui';

export interface ServicesScreenProps {
  services: Service[];
  loadingData: boolean;
  refreshing: boolean;
  dataError: string | null;
  onRetry: () => void;
  onRefresh: () => void;
  onOpenAddService: () => void;
  onOpenEditService: (service: Service) => void;
  onToggleServiceActive: (service: Service) => void;
  onDeleteService: (service: Service) => void;
}

export function ServicesScreen({
  services,
  loadingData,
  refreshing,
  dataError,
  onRetry,
  onRefresh,
  onOpenAddService,
  onOpenEditService,
  onToggleServiceActive,
  onDeleteService
}: ServicesScreenProps) {
  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 32}
      edges={['left', 'right']}
    >
      {dataError ? (
        <View style={styles.sectionGap}>
          <ErrorBanner message={dataError} onRetry={onRetry} />
        </View>
      ) : null}

      <View style={[styles.headerRow, styles.sectionGap]}>
        <View style={styles.headerText}>
          <AppText variant="heading" weight="800">
            Shop Services & Pricing
          </AppText>
          <AppText variant="caption" color="secondary">
            {services.filter(s => s.is_active).length} active of {services.length} menu items
          </AppText>
        </View>

        <Button
          label="Add Service"
          variant="primary"
          size="sm"
          icon="add"
          onPress={onOpenAddService}
        />
      </View>

      {loadingData && !refreshing ? (
        <View style={styles.sectionGap}>
          <LoadingState message="Loading services..." size="small" />
        </View>
      ) : null}

      {services.length === 0 ? (
        <EmptyState
          icon="cut-outline"
          title="No Services Added"
          subtitle="Add services so customers can see prices, durations, and join your queue."
          actionLabel="Add Service"
          onAction={onOpenAddService}
        />
      ) : (
        <View style={styles.cardsGap}>
          {services.map(service => (
            <Card key={service.id} muted={!service.is_active} style={styles.serviceCard}>
              <View style={styles.cardTop}>
                <View style={styles.infoCol}>
                  <View style={styles.nameRow}>
                    <AppText
                      variant="subheading"
                      weight="700"
                      numberOfLines={1}
                      style={styles.serviceName}
                    >
                      {service.name}
                    </AppText>
                    <StatusPill
                      label={
                        service.service_audience === 'men'
                          ? 'Men'
                          : service.service_audience === 'women'
                            ? 'Women'
                            : 'Common'
                      }
                      tone={
                        service.service_audience === 'men'
                          ? 'info'
                          : service.service_audience === 'women'
                            ? 'accent'
                            : 'neutral'
                      }
                    />
                    <StatusPill
                      label={service.is_active ? 'Active' : 'Inactive'}
                      tone={service.is_active ? 'success' : 'neutral'}
                    />
                  </View>

                  <AppText variant="caption" color="muted">
                    {service.avg_minutes} mins estimated
                    {service.supports_live_queue === false ? ' · Appointment only' : ''}
                  </AppText>
                </View>

                <AppText variant="heading" color="accent" weight="800">
                  ₹{service.price}
                </AppText>
              </View>

              <View style={styles.actionsRow}>
                <Button
                  label={service.is_active ? 'Deactivate' : 'Activate'}
                  variant="outline"
                  size="sm"
                  icon={service.is_active ? 'pause-outline' : 'play-outline'}
                  onPress={() => onToggleServiceActive(service)}
                  style={styles.flexBtn}
                />
                <Button
                  label="Edit"
                  variant="outline"
                  size="sm"
                  icon="create-outline"
                  onPress={() => onOpenEditService(service)}
                />
                <Button
                  label="Delete"
                  variant="danger"
                  size="sm"
                  icon="trash-outline"
                  onPress={() => onDeleteService(service)}
                />
              </View>
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    marginBottom: 14
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  headerText: {
    flex: 1,
    gap: 2
  },
  cardsGap: {
    gap: 12
  },
  serviceCard: {
    gap: 12
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  infoCol: {
    flex: 1,
    gap: 3
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  serviceName: {
    flexShrink: 1
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  flexBtn: {
    flex: 1
  }
});
