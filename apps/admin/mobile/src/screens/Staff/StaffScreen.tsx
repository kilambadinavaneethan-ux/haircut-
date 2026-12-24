import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { Barber, Shop } from '@quickcut/shared';
import {
  AppText,
  Button,
  EmptyState,
  ErrorBanner,
  FilterChips,
  Screen,
  SearchBar,
  useTabBarHeight,
  useTheme
} from '@quickcut/ui';
import { AdminBarberItem, AdminShopStaffItem } from '../../constants/admin';
import { StaffBarberCard } from './StaffBarberCard';

export interface StaffScreenProps {
  barbers: AdminBarberItem[];
  shopStaff: AdminShopStaffItem[];
  shops: Shop[];
  referralCounts: Record<string, number>;
  loading: boolean;
  refreshing: boolean;
  dataError: string | null;
  bottomInset: number;
  onBack?: () => void;
  onRetry: () => void;
  onRefresh: () => void;
  onToggleBarberActive: (barber: Barber) => Promise<void>;
}

export function StaffScreen({
  barbers,
  shopStaff,
  shops,
  referralCounts,
  loading,
  refreshing,
  dataError,
  bottomInset,
  onBack,
  onRetry,
  onRefresh,
  onToggleBarberActive
}: StaffScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const [filter, setFilter] = useState<'all' | 'serving' | 'break'>('all');
  const [search, setSearch] = useState('');

  const servingCount = useMemo(() => barbers.filter(b => b.is_active).length, [barbers]);
  const breakCount = barbers.length - servingCount;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return barbers.filter(b => {
      if (filter === 'serving' && !b.is_active) return false;
      if (filter === 'break' && b.is_active) return false;
      if (!q) return true;
      const assignedShop = b.shop || shops.find(s => s.id === b.shop_id);
      return (
        b.name.toLowerCase().includes(q) ||
        (assignedShop?.name || '').toLowerCase().includes(q) ||
        (b.referral_code || '').toLowerCase().includes(q)
      );
    });
  }, [barbers, filter, search, shops]);

  const filterOptions = [
    { key: 'all' as const, label: 'All', count: barbers.length },
    { key: 'serving' as const, label: 'Serving', count: servingCount },
    { key: 'break' as const, label: 'On Break', count: breakCount }
  ];

  return (
    <Screen
      scroll
      refreshing={refreshing}
      onRefresh={onRefresh}
      bottomPadding={tabBarHeight + bottomInset}
      edges={['left', 'right']}
    >
      {onBack ? (
        <Button
          label="Back to More"
          icon="arrow-back"
          variant="outline"
          size="sm"
          onPress={onBack}
          style={styles.backBtn}
        />
      ) : null}

      {dataError ? (
        <ErrorBanner message={dataError} onRetry={onRetry} style={styles.errorBanner} />
      ) : null}

      <AppText variant="heading" weight="800" color="primary">
        Platform Staff ({barbers.length})
      </AppText>
      <AppText variant="caption" color="secondary" style={styles.pageSub}>
        {servingCount} Serving • {breakCount} On Break
      </AppText>

      <SearchBar
        value={search}
        onChangeText={setSearch}
        placeholder="Search barber name, shop, or code..."
        style={styles.searchBar}
      />

      <FilterChips
        options={filterOptions}
        value={filter}
        onChange={setFilter}
        style={styles.filterRow}
      />

      {loading && !refreshing ? (
        <ActivityIndicator size="small" color={theme.colors.ink} style={styles.loader} />
      ) : null}

      {filtered.length === 0 ? (
        <EmptyState
          title="No Staff Barbers Found"
          subtitle="No barbers match the current filter or search query."
          icon="cut-outline"
        />
      ) : (
        filtered.map(barber => (
          <StaffBarberCard
            key={barber.id}
            barber={barber}
            linkedStaff={shopStaff.find(s => s.user_id === barber.user_id)}
            assignedShop={barber.shop}
            shops={shops}
            referralCounts={referralCounts}
            onToggleBarberActive={onToggleBarberActive}
          />
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  backBtn: {
    alignSelf: 'flex-start',
    marginBottom: 12
  },
  errorBanner: {
    marginBottom: 12
  },
  pageSub: {
    marginTop: 2,
    marginBottom: 12
  },
  searchBar: {
    marginBottom: 10
  },
  filterRow: {
    marginBottom: 14
  },
  loader: {
    marginBottom: 12
  }
});
