import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Button, FilterChips, ModalSheet } from '@quickcut/ui';

export type ServiceSortKey =
  | 'name_asc'
  | 'name_desc'
  | 'price_asc'
  | 'price_desc'
  | 'duration_asc'
  | 'duration_desc';

export type BookingTypeFilter = 'all' | 'live_queue' | 'appointment' | 'both';

export interface ServicesFilterState {
  audience: 'all' | 'men' | 'women' | 'common';
  status: 'all' | 'active' | 'inactive';
  category: string;
  bookingType: BookingTypeFilter;
  sortBy: ServiceSortKey;
}

export const DEFAULT_SERVICES_FILTER: ServicesFilterState = {
  audience: 'all',
  status: 'all',
  category: 'all',
  bookingType: 'all',
  sortBy: 'name_asc'
};

export function countActiveServiceFilters(f: ServicesFilterState): number {
  let count = 0;
  if (f.audience !== 'all') count++;
  if (f.status !== 'all') count++;
  if (f.category !== 'all') count++;
  if (f.bookingType !== 'all') count++;
  if (f.sortBy !== 'name_asc') count++;
  return count;
}

interface ServicesFilterSheetProps {
  visible: boolean;
  value: ServicesFilterState;
  availableCategories: string[];
  onClose: () => void;
  onApply: (next: ServicesFilterState) => void;
}

export function ServicesFilterSheet({
  visible,
  value,
  availableCategories,
  onClose,
  onApply
}: ServicesFilterSheetProps) {
  const [draft, setDraft] = useState<ServicesFilterState>(value);

  useEffect(() => {
    if (visible) setDraft(value);
  }, [value, visible]);

  const categoryOptions = [
    { key: 'all', label: 'All' },
    ...availableCategories.map(c => ({ key: c, label: c }))
  ];

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Filters & Sort"
      footer={
        <View style={styles.footerRow}>
          <Button
            label="Reset"
            variant="outline"
            onPress={() => {
              setDraft(DEFAULT_SERVICES_FILTER);
              onApply(DEFAULT_SERVICES_FILTER);
              onClose();
            }}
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
      }
    >
      <View style={styles.groups}>
        <View style={styles.group}>
          <AppText variant="micro" weight="800" color="secondary">
            AUDIENCE
          </AppText>
          <FilterChips
            options={[
              { key: 'all', label: 'All' },
              { key: 'men', label: 'Men' },
              { key: 'women', label: 'Women' },
              { key: 'common', label: 'Common' }
            ]}
            value={draft.audience}
            onChange={v => setDraft(prev => ({ ...prev, audience: v }))}
          />
        </View>

        <View style={styles.group}>
          <AppText variant="micro" weight="800" color="secondary">
            STATUS
          </AppText>
          <FilterChips
            options={[
              { key: 'all', label: 'All' },
              { key: 'active', label: 'Active' },
              { key: 'inactive', label: 'Inactive' }
            ]}
            value={draft.status}
            onChange={v => setDraft(prev => ({ ...prev, status: v }))}
          />
        </View>

        {availableCategories.length > 0 ? (
          <View style={styles.group}>
            <AppText variant="micro" weight="800" color="secondary">
              SERVICE CATEGORY
            </AppText>
            <FilterChips
              scrollable
              options={categoryOptions}
              value={draft.category}
              onChange={v => setDraft(prev => ({ ...prev, category: v }))}
            />
          </View>
        ) : null}

        <View style={styles.group}>
          <AppText variant="micro" weight="800" color="secondary">
            BOOKING TYPE
          </AppText>
          <FilterChips
            scrollable
            options={[
              { key: 'all', label: 'All' },
              { key: 'live_queue', label: 'Live Queue' },
              { key: 'appointment', label: 'Appointment' },
              { key: 'both', label: 'Both' }
            ]}
            value={draft.bookingType}
            onChange={v => setDraft(prev => ({ ...prev, bookingType: v as BookingTypeFilter }))}
          />
        </View>

        <View style={styles.group}>
          <AppText variant="micro" weight="800" color="secondary">
            SORT BY
          </AppText>
          <FilterChips
            scrollable
            options={[
              { key: 'name_asc', label: 'Name A–Z' },
              { key: 'name_desc', label: 'Name Z–A' },
              { key: 'price_asc', label: 'Price Low–High' },
              { key: 'price_desc', label: 'Price High–Low' },
              { key: 'duration_asc', label: 'Shortest' },
              { key: 'duration_desc', label: 'Longest' }
            ]}
            value={draft.sortBy}
            onChange={v => setDraft(prev => ({ ...prev, sortBy: v as ServiceSortKey }))}
          />
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  groups: {
    gap: 14
  },
  group: {
    gap: 6
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10
  },
  footerBtn: {
    flex: 1
  }
});
