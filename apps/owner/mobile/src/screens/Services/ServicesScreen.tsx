import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Service } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FilterChips,
  LoadingState,
  ModalSheet,
  Screen,
  SearchBar,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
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
  const theme = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [audienceFilter, setAudienceFilter] = useState<'all' | 'men' | 'women' | 'common'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [menuService, setMenuService] = useState<Service | null>(null);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return services.filter(svc => {
      if (audienceFilter !== 'all') {
        const aud = svc.service_audience || 'common';
        if (aud !== audienceFilter) return false;
      }
      if (statusFilter === 'active' && !svc.is_active) return false;
      if (statusFilter === 'inactive' && svc.is_active) return false;
      if (!q) return true;
      return (
        svc.name.toLowerCase().includes(q) ||
        (svc.category || '').toLowerCase().includes(q)
      );
    });
  }, [audienceFilter, searchQuery, services, statusFilter]);

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 28}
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
            Services
          </AppText>
          <AppText variant="caption" color="secondary">
            {services.filter(s => s.is_active).length} active of {services.length}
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

      <SearchBar
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder="Search services..."
        style={styles.sectionGap}
      />

      <View style={styles.filtersWrap}>
        <FilterChips
          scrollable
          options={[
            { key: 'all', label: 'All' },
            { key: 'men', label: 'Men' },
            { key: 'women', label: 'Women' },
            { key: 'common', label: 'Common' }
          ]}
          value={audienceFilter}
          onChange={v => setAudienceFilter(v as 'all' | 'men' | 'women' | 'common')}
        />
        <FilterChips
          scrollable
          options={[
            { key: 'all', label: 'All Status' },
            { key: 'active', label: 'Active' },
            { key: 'inactive', label: 'Inactive' }
          ]}
          value={statusFilter}
          onChange={v => setStatusFilter(v as 'all' | 'active' | 'inactive')}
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
      ) : filteredServices.length === 0 ? (
        <EmptyState
          icon="search-outline"
          title="No Matching Services"
          subtitle="Try clearing your search or filters."
        />
      ) : (
        <View style={styles.cardsGap}>
          {filteredServices.map(service => (
            <Card key={service.id} muted={!service.is_active} padding={12} style={styles.serviceCard}>
              <View style={styles.cardRow}>
                <View style={styles.infoCol}>
                  <AppText variant="body" weight="700" numberOfLines={1}>
                    {service.name}
                  </AppText>
                  <AppText variant="caption" color="secondary">
                    {service.avg_minutes} min ·{' '}
                    {service.service_audience === 'men'
                      ? 'Men'
                      : service.service_audience === 'women'
                        ? 'Women'
                        : 'Common'}
                  </AppText>
                </View>

                <View style={styles.priceCol}>
                  <AppText variant="subheading" color="accent" weight="800">
                    ₹{service.price}
                  </AppText>
                  <StatusPill
                    label={service.is_active ? 'Active' : 'Inactive'}
                    tone={service.is_active ? 'success' : 'neutral'}
                  />
                </View>

                <Pressable
                  onPress={() => setMenuService(service)}
                  accessibilityLabel={`Actions for ${service.name}`}
                  style={[
                    styles.moreBtn,
                    {
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.surfaceMuted,
                      borderRadius: theme.radius.sm
                    }
                  ]}
                >
                  <Ionicons name="ellipsis-vertical" size={18} color={theme.colors.text} />
                </Pressable>
              </View>
            </Card>
          ))}
        </View>
      )}

      {/* Service Three-dot Menu */}
      <ModalSheet
        visible={!!menuService}
        onClose={() => setMenuService(null)}
        title={menuService?.name || 'Service'}
        subtitle={
          menuService ? `₹${menuService.price} · ${menuService.avg_minutes} min` : undefined
        }
      >
        {menuService ? (
          <View style={styles.sheetList}>
            <Pressable
              style={[styles.sheetActionRow, { borderColor: theme.colors.border }]}
              onPress={() => {
                const target = menuService;
                setMenuService(null);
                onOpenEditService(target);
              }}
            >
              <Ionicons name="create-outline" size={20} color={theme.colors.text} />
              <AppText variant="body" weight="600" style={styles.flexText}>
                Edit service
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>

            <Pressable
              style={[styles.sheetActionRow, { borderColor: theme.colors.border }]}
              onPress={() => {
                const target = menuService;
                setMenuService(null);
                onToggleServiceActive(target);
              }}
            >
              <Ionicons
                name={menuService.is_active ? 'pause-outline' : 'play-outline'}
                size={20}
                color={theme.colors.text}
              />
              <AppText variant="body" weight="600" style={styles.flexText}>
                {menuService.is_active ? 'Deactivate service' : 'Activate service'}
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>

            <Pressable
              style={[styles.sheetActionRow, { borderColor: theme.colors.border }]}
              onPress={() => {
                const target = menuService;
                setMenuService(null);
                onDeleteService(target);
              }}
            >
              <Ionicons
                name="trash-outline"
                size={20}
                color={theme.colors.status.danger.solid}
              />
              <AppText variant="body" weight="600" color="danger" style={styles.flexText}>
                Archive service
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>
          </View>
        ) : null}
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    marginBottom: 12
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
  filtersWrap: {
    gap: 8,
    marginBottom: 12
  },
  cardsGap: {
    gap: 8
  },
  serviceCard: {
    gap: 4
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  infoCol: {
    flex: 1,
    gap: 2
  },
  priceCol: {
    alignItems: 'flex-end',
    gap: 4
  },
  moreBtn: {
    width: 40,
    height: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sheetList: {
    gap: 8
  },
  sheetActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48
  },
  flexText: {
    flex: 1
  }
});
