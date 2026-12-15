import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Button, Chip, ModalSheet } from '@quickcut/ui';
import {
  DEFAULT_DISCOVERY_FILTERS,
  type DiscoveryDistanceKm,
  type DiscoveryFiltersState,
  type DiscoveryMaxWaitMinutes,
  type DiscoverySortKey,
  filterAndSortDiscoveryShops
} from '../utils/discoveryFilters';
import type { ShopWithQueueInfo } from '../utils/geo';
import type { SalonFilterCategory } from '@quickcut/shared';

interface FilterSortSheetProps {
  visible: boolean;
  initialFilters: DiscoveryFiltersState;
  shops: readonly ShopWithQueueInfo[];
  salonCategory: SalonFilterCategory;
  searchQuery: string;
  favourites: readonly string[];
  distancesMap: Record<string, number>;
  hasLocation: boolean;
  priceCapOptions: readonly number[];
  onClose: () => void;
  onApply: (next: DiscoveryFiltersState) => void;
}

const SORT_OPTIONS: readonly { key: DiscoverySortKey; label: string }[] = [
  { key: 'recommended', label: 'Recommended' },
  { key: 'nearest', label: 'Nearest' },
  { key: 'wait', label: 'Shortest waiting time' },
  { key: 'fastest', label: 'Travel + Waiting time' },
  { key: 'price', label: 'Lowest price' }
];

const DISTANCE_OPTIONS: readonly { value: DiscoveryDistanceKm; label: string }[] = [
  { value: null, label: 'Any distance' },
  { value: 1, label: 'Within 1 km' },
  { value: 3, label: 'Within 3 km' },
  { value: 5, label: 'Within 5 km' },
  { value: 10, label: 'Within 10 km' }
];

const WAIT_OPTIONS: readonly { value: DiscoveryMaxWaitMinutes; label: string }[] = [
  { value: null, label: 'Any wait' },
  { value: 0, label: 'No waiting' },
  { value: 15, label: 'Under 15 minutes' },
  { value: 30, label: 'Under 30 minutes' },
  { value: 60, label: 'Under 60 minutes' }
];

export function FilterSortSheet({
  visible,
  initialFilters,
  shops,
  salonCategory,
  searchQuery,
  favourites,
  distancesMap,
  hasLocation,
  priceCapOptions,
  onClose,
  onApply
}: FilterSortSheetProps) {
  const [draft, setDraft] = useState<DiscoveryFiltersState>(initialFilters);

  useEffect(() => {
    if (visible) {
      setDraft(initialFilters);
    }
  }, [visible, initialFilters]);

  const previewCount = useMemo(
    () =>
      filterAndSortDiscoveryShops({
        shops,
        salonCategory,
        searchQuery,
        filters: draft,
        favourites,
        distancesMap,
        hasLocation
      }).length,
    [shops, salonCategory, searchQuery, draft, favourites, distancesMap, hasLocation]
  );

  const handleReset = () => {
    setDraft(DEFAULT_DISCOVERY_FILTERS);
  };

  const handleApply = () => {
    onApply(draft);
    onClose();
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Filters & Sort"
      subtitle="Refine nearby salons by travel, waiting time, booking mode and price."
      footer={
        <View style={styles.footerRow}>
          <Button label="Reset" variant="outline" onPress={handleReset} style={styles.resetBtn} />
          <Button
            label={`Apply Filters (${previewCount})`}
            variant="primary"
            onPress={handleApply}
            style={styles.applyBtn}
          />
        </View>
      }
    >
      <View style={styles.content}>
        <View style={styles.section}>
          <AppText variant="micro" weight="800" color="muted" style={styles.sectionTitle}>
            SORT BY
          </AppText>
          <View style={styles.chipsWrap}>
            {SORT_OPTIONS.map(option => (
              <Chip
                key={option.key}
                label={option.label}
                selected={draft.sortBy === option.key}
                onPress={() => setDraft(prev => ({ ...prev, sortBy: option.key }))}
              />
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <AppText variant="micro" weight="800" color="muted" style={styles.sectionTitle}>
            FILTERS
          </AppText>
          <View style={styles.chipsWrap}>
            <Chip
              label="Open now"
              icon="time-outline"
              selected={draft.openNow}
              onPress={() => setDraft(prev => ({ ...prev, openNow: !prev.openNow }))}
            />
            <Chip
              label="Favourites"
              icon="heart-outline"
              selected={draft.favouritesOnly}
              onPress={() => setDraft(prev => ({ ...prev, favouritesOnly: !prev.favouritesOnly }))}
            />
            <Chip
              label="Available now"
              icon="flash-outline"
              selected={draft.availableNow}
              onPress={() => setDraft(prev => ({ ...prev, availableNow: !prev.availableNow }))}
            />
            <Chip
              label="Appointment available"
              icon="calendar-outline"
              selected={draft.appointmentsOnly}
              onPress={() =>
                setDraft(prev => ({ ...prev, appointmentsOnly: !prev.appointmentsOnly }))
              }
            />
            <Chip
              label="Walk-in available"
              icon="walk-outline"
              selected={draft.walkinsOnly}
              onPress={() => setDraft(prev => ({ ...prev, walkinsOnly: !prev.walkinsOnly }))}
            />
          </View>
        </View>

        <View style={styles.section}>
          <AppText variant="micro" weight="800" color="muted" style={styles.sectionTitle}>
            DISTANCE
          </AppText>
          {!hasLocation ? (
            <AppText variant="caption" color="muted">
              Enable GPS location to filter salons by exact radius.
            </AppText>
          ) : null}
          <View style={styles.chipsWrap}>
            {DISTANCE_OPTIONS.map(option => (
              <Chip
                key={String(option.value)}
                label={option.label}
                selected={draft.distanceKm === option.value}
                onPress={() => setDraft(prev => ({ ...prev, distanceKm: option.value }))}
              />
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <AppText variant="micro" weight="800" color="muted" style={styles.sectionTitle}>
            WAITING TIME
          </AppText>
          <View style={styles.chipsWrap}>
            {WAIT_OPTIONS.map(option => (
              <Chip
                key={String(option.value)}
                label={option.label}
                selected={draft.maxWaitMinutes === option.value}
                onPress={() => setDraft(prev => ({ ...prev, maxWaitMinutes: option.value }))}
              />
            ))}
          </View>
        </View>

        {priceCapOptions.length > 0 ? (
          <View style={styles.section}>
            <AppText variant="micro" weight="800" color="muted" style={styles.sectionTitle}>
              PRICE RANGE
            </AppText>
            <View style={styles.chipsWrap}>
              <Chip
                label="Any price"
                selected={draft.maxPrice === null}
                onPress={() => setDraft(prev => ({ ...prev, maxPrice: null }))}
              />
              {priceCapOptions.map(cap => (
                <Chip
                  key={cap}
                  label={`Up to ₹${cap}`}
                  selected={draft.maxPrice === cap}
                  onPress={() => setDraft(prev => ({ ...prev, maxPrice: cap }))}
                />
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 18,
    paddingBottom: 8
  },
  section: {
    gap: 8
  },
  sectionTitle: {
    letterSpacing: 0.6
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10
  },
  resetBtn: {
    minWidth: 100
  },
  applyBtn: {
    flex: 1
  }
});
