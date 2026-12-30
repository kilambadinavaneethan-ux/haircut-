import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  DEFAULT_FAVOURITE_FILTERS,
  type FavouriteAvailabilityFilter,
  type FavouriteFiltersState,
  type FavouriteSalonTypeFilter,
  type FavouriteSortKey
} from '@quickcut/shared';
import { AppText, Button, useTheme } from '@quickcut/ui';

interface FavouritesFilterSheetProps {
  visible: boolean;
  filters: FavouriteFiltersState;
  onClose: () => void;
  onApply: (next: FavouriteFiltersState) => void;
}

const SALON_TYPE_OPTIONS: Array<{ key: FavouriteSalonTypeFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'men', label: 'Men' },
  { key: 'women', label: 'Women' },
  { key: 'unisex', label: 'Unisex' },
  { key: 'unclassified', label: 'Unclassified' }
];

const AVAILABILITY_OPTIONS: Array<{ key: FavouriteAvailabilityFilter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'open_now', label: 'Open now' },
  { key: 'accepting_queue', label: 'Accepting queue' },
  { key: 'appointment_available', label: 'Appointment available' },
  { key: 'no_waiting', label: 'No waiting' }
];

const SORT_OPTIONS: Array<{ key: FavouriteSortKey; label: string }> = [
  { key: 'recently_saved', label: 'Recently saved' },
  { key: 'nearest', label: 'Nearest' },
  { key: 'shortest_wait', label: 'Shortest waiting time' },
  { key: 'highest_rated', label: 'Highest rated' },
  { key: 'lowest_price', label: 'Lowest starting price' },
  { key: 'name_az', label: 'Name A–Z' }
];

export function FavouritesFilterSheet({
  visible,
  filters,
  onClose,
  onApply
}: FavouritesFilterSheetProps) {
  const theme = useTheme();
  const [draft, setDraft] = useState<FavouriteFiltersState>(filters);

  useEffect(() => {
    if (visible) setDraft(filters);
  }, [filters, visible]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={styles.dismissArea} activeOpacity={1} onPress={onClose} />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />
          <View style={styles.headerRow}>
            <AppText variant="heading" weight="800" color="primary">
              Filter & Sort Favourites
            </AppText>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollBody}
          >
            <AppText variant="caption" weight="700" color="secondary" style={styles.groupTitle}>
              SALON TYPE
            </AppText>
            <View style={styles.chipRow}>
              {SALON_TYPE_OPTIONS.map(opt => {
                const selected = draft.salonType === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => setDraft(prev => ({ ...prev, salonType: opt.key }))}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected ? theme.colors.ink : theme.colors.background,
                        borderColor: selected ? theme.colors.ink : theme.colors.border
                      }
                    ]}
                  >
                    <AppText
                      variant="caption"
                      weight="700"
                      style={{ color: selected ? '#FFFFFF' : theme.colors.text }}
                    >
                      {opt.label}
                    </AppText>
                  </TouchableOpacity>
                );
              })}
            </View>

            <AppText variant="caption" weight="700" color="secondary" style={styles.groupTitle}>
              AVAILABILITY
            </AppText>
            <View style={styles.chipRow}>
              {AVAILABILITY_OPTIONS.map(opt => {
                const selected = draft.availability === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => setDraft(prev => ({ ...prev, availability: opt.key }))}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected ? theme.colors.ink : theme.colors.background,
                        borderColor: selected ? theme.colors.ink : theme.colors.border
                      }
                    ]}
                  >
                    <AppText
                      variant="caption"
                      weight="700"
                      style={{ color: selected ? '#FFFFFF' : theme.colors.text }}
                    >
                      {opt.label}
                    </AppText>
                  </TouchableOpacity>
                );
              })}
            </View>

            <AppText variant="caption" weight="700" color="secondary" style={styles.groupTitle}>
              SORT BY
            </AppText>
            <View style={styles.chipRow}>
              {SORT_OPTIONS.map(opt => {
                const selected = draft.sortBy === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => setDraft(prev => ({ ...prev, sortBy: opt.key }))}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected ? theme.colors.ink : theme.colors.background,
                        borderColor: selected ? theme.colors.ink : theme.colors.border
                      }
                    ]}
                  >
                    <AppText
                      variant="caption"
                      weight="700"
                      style={{ color: selected ? '#FFFFFF' : theme.colors.text }}
                    >
                      {opt.label}
                    </AppText>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>

          <View style={styles.footerRow}>
            <Button
              label="Reset"
              variant="outline"
              onPress={() => setDraft(DEFAULT_FAVOURITE_FILTERS)}
              style={styles.footerBtn}
            />
            <Button
              label="Apply Filters"
              variant="primary"
              onPress={() => {
                onApply(draft);
                onClose();
              }}
              style={styles.footerBtn}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(33, 28, 24, 0.56)',
    justifyContent: 'flex-end'
  },
  dismissArea: {
    flex: 1
  },
  sheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
    maxHeight: '82%'
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12
  },
  scrollBody: {
    paddingBottom: 12
  },
  groupTitle: {
    letterSpacing: 0.6,
    marginTop: 10,
    marginBottom: 8
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 12
  },
  footerBtn: {
    flex: 1
  }
});
