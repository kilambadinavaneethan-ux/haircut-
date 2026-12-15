import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Service } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  LoadingState,
  ModalSheet,
  Screen,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import {
  countActiveServiceFilters,
  DEFAULT_SERVICES_FILTER,
  ServicesFilterSheet,
  type ServicesFilterState
} from '../../components/ServicesFilterSheet';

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
  onManageStylists?: () => void;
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
  onDeleteService,
  onManageStylists
}: ServicesScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [searchQuery, setSearchQuery] = useState('');
  const [filterState, setFilterState] = useState<ServicesFilterState>(DEFAULT_SERVICES_FILTER);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [menuService, setMenuService] = useState<Service | null>(null);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const s of services) {
      if (s.category && s.category.trim()) set.add(s.category.trim());
    }
    return Array.from(set).sort();
  }, [services]);

  const activeFilterCount = useMemo(() => countActiveServiceFilters(filterState), [filterState]);

  const filteredAndSortedServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = services.filter(svc => {
      if (filterState.audience !== 'all') {
        const aud = svc.service_audience || 'all';
        const normalizedAud = aud === 'all' ? 'common' : aud;
        if (normalizedAud !== filterState.audience) return false;
      }
      if (filterState.status === 'active' && !svc.is_active) return false;
      if (filterState.status === 'inactive' && svc.is_active) return false;
      if (filterState.category !== 'all') {
        if ((svc.category || '').trim() !== filterState.category) return false;
      }
      if (filterState.bookingType !== 'all') {
        const qOk = svc.supports_live_queue !== false;
        const aOk = svc.supports_appointments !== false;
        if (filterState.bookingType === 'live_queue' && (!qOk || aOk)) return false;
        if (filterState.bookingType === 'appointment' && (!aOk || qOk)) return false;
        if (filterState.bookingType === 'both' && (!qOk || !aOk)) return false;
      }
      if (!q) return true;
      return (
        svc.name.toLowerCase().includes(q) || (svc.category || '').toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      switch (filterState.sortBy) {
        case 'name_desc':
          return b.name.localeCompare(a.name);
        case 'price_asc':
          return a.price - b.price;
        case 'price_desc':
          return b.price - a.price;
        case 'duration_asc':
          return a.avg_minutes - b.avg_minutes;
        case 'duration_desc':
          return b.avg_minutes - a.avg_minutes;
        case 'name_asc':
        default:
          return a.name.localeCompare(b.name);
      }
    });
  }, [filterState, searchQuery, services]);

  const activeCount = useMemo(() => services.filter(s => s.is_active).length, [services]);
  const serviceWord = services.length === 1 ? 'service' : 'services';

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + Math.max(insets.bottom, 12) + 20}
      edges={['left', 'right']}
    >
      {/* Header */}
      <View style={[styles.headerRow, styles.sectionGap]}>
        <View style={styles.headerText}>
          <AppText variant="heading" weight="800">
            Services
          </AppText>
          <AppText variant="caption" color="secondary">
            {activeCount} active of {services.length} {serviceWord}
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

      {/* Search Bar with Inline Filter Icon & Count Badge */}
      <View
        style={[
          styles.searchBarWrap,
          styles.sectionGap,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: theme.radius.md
          }
        ]}
      >
        <Ionicons name="search-outline" size={18} color={theme.colors.textMuted} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search services..."
          placeholderTextColor={theme.colors.textMuted}
          style={[styles.searchInput, { color: theme.colors.text }]}
          accessibilityLabel="Search services"
        />
        {searchQuery.length > 0 ? (
          <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={theme.colors.textMuted} />
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => setFilterSheetOpen(true)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Filter and sort services"
          style={[
            styles.filterBtn,
            activeFilterCount > 0 && { backgroundColor: theme.colors.accentSoft }
          ]}
        >
          <Ionicons
            name="options-outline"
            size={18}
            color={activeFilterCount > 0 ? theme.colors.accent : theme.colors.textSecondary}
          />
          {activeFilterCount > 0 ? (
            <View style={[styles.filterBadge, { backgroundColor: theme.colors.ink }]}>
              <AppText variant="micro" color="onInk" weight="800">
                {activeFilterCount}
              </AppText>
            </View>
          ) : null}
        </Pressable>
      </View>

      {loadingData && !refreshing ? (
        <View style={styles.sectionGap}>
          <LoadingState message="Loading services..." size="small" />
        </View>
      ) : dataError ? (
        <Card style={styles.stateCard}>
          <Ionicons name="cloud-offline-outline" size={28} color={theme.colors.status.danger.solid} />
          <AppText variant="body" weight="700">
            Unable to load services.
          </AppText>
          <AppText variant="caption" color="secondary" style={styles.stateSubtitle}>
            {dataError}
          </AppText>
          <Button label="Retry" variant="primary" size="sm" onPress={onRetry} />
        </Card>
      ) : services.length === 0 ? (
        <Card style={styles.stateCard}>
          <Ionicons name="cut-outline" size={28} color={theme.colors.textMuted} />
          <AppText variant="body" weight="700">
            No services added yet
          </AppText>
          <AppText variant="caption" color="secondary" style={styles.stateSubtitle}>
            Add your first salon service to start accepting customers.
          </AppText>
          <Button
            label="Add Service"
            variant="primary"
            icon="add"
            onPress={onOpenAddService}
          />
        </Card>
      ) : filteredAndSortedServices.length === 0 ? (
        <Card style={styles.stateCard}>
          <Ionicons name="search-outline" size={26} color={theme.colors.textMuted} />
          <AppText variant="body" weight="700">
            No matching services found.
          </AppText>
          <Button
            label="Clear Filters"
            variant="outline"
            size="sm"
            onPress={() => {
              setSearchQuery('');
              setFilterState(DEFAULT_SERVICES_FILTER);
            }}
          />
        </Card>
      ) : (
        <View style={styles.cardsGap}>
          {filteredAndSortedServices.map(service => {
            const audLabel =
              service.service_audience === 'men'
                ? 'Men'
                : service.service_audience === 'women'
                  ? 'Women'
                  : 'Common';

            return (
              <Card
                key={service.id}
                onPress={() => onOpenEditService(service)}
                muted={!service.is_active}
                padding={12}
                style={styles.serviceCard}
              >
                <View style={styles.topLine}>
                  <AppText variant="body" weight="700" style={styles.serviceName}>
                    {service.name}
                  </AppText>
                  <View style={styles.rightCluster}>
                    <AppText variant="subheading" color="accent" weight="800">
                      ₹{service.price}
                    </AppText>
                    <Pressable
                      onPress={() => setMenuService(service)}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel={`Actions for ${service.name}`}
                      style={styles.moreBtn}
                    >
                      <Ionicons name="ellipsis-vertical" size={18} color={theme.colors.text} />
                    </Pressable>
                  </View>
                </View>

                <View style={styles.bottomLine}>
                  <AppText variant="caption" color="secondary" style={styles.flexText}>
                    {service.avg_minutes} min · {audLabel}
                    {service.category ? ` · ${service.category}` : ''}
                  </AppText>
                  <StatusPill
                    label={service.is_active ? 'Active' : 'Inactive'}
                    tone={service.is_active ? 'success' : 'neutral'}
                  />
                </View>
              </Card>
            );
          })}
        </View>
      )}

      {/* Filter & Sort Bottom Sheet */}
      <ServicesFilterSheet
        visible={filterSheetOpen}
        value={filterState}
        availableCategories={availableCategories}
        onClose={() => setFilterSheetOpen(false)}
        onApply={setFilterState}
      />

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
                onOpenEditService(target);
              }}
            >
              <Ionicons name="cash-outline" size={20} color={theme.colors.text} />
              <AppText variant="body" weight="600" style={styles.flexText}>
                Change price
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>

            {onManageStylists ? (
              <Pressable
                style={[styles.sheetActionRow, { borderColor: theme.colors.border }]}
                onPress={() => {
                  setMenuService(null);
                  onManageStylists();
                }}
              >
                <Ionicons name="people-outline" size={20} color={theme.colors.text} />
                <AppText variant="body" weight="600" style={styles.flexText}>
                  Manage eligible stylists
                </AppText>
                <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
              </Pressable>
            ) : null}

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
                {menuService.is_active ? 'Deactivate' : 'Activate'}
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
  searchBarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: 48,
    gap: 8
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 8
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    minHeight: 36
  },
  filterBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4
  },
  stateCard: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 24
  },
  stateSubtitle: {
    textAlign: 'center'
  },
  cardsGap: {
    gap: 8
  },
  serviceCard: {
    gap: 6
  },
  topLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8
  },
  serviceName: {
    flex: 1
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  moreBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -6
  },
  bottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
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
