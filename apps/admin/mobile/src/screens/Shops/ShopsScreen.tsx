import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { Shop } from '@quickcut/shared';
import {
  AppText,
  EmptyState,
  ErrorBanner,
  FilterChips,
  Screen,
  SearchBar,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { ShopDetailStats, ShopFilterKey } from '../../constants/admin';
import { ShopCard } from './ShopCard';
import { ShopDetailModal } from './ShopDetailModal';

export interface ShopsScreenProps {
  shops: Shop[];
  filter: ShopFilterKey;
  onChangeFilter: (next: ShopFilterKey) => void;
  loading: boolean;
  refreshing: boolean;
  dataError: string | null;
  bottomInset: number;
  onRetry: () => void;
  onRefresh: () => void;
  onLoadShopDetail: (shop: Shop) => Promise<ShopDetailStats>;
  onApproveShop: (shop: Shop) => Promise<void>;
  onSuspendShop: (shop: Shop) => void;
  onToggleEmergencyPause: (shop: Shop) => Promise<void>;
}

export function ShopsScreen({
  shops,
  filter,
  onChangeFilter,
  loading,
  refreshing,
  dataError,
  bottomInset,
  onRetry,
  onRefresh,
  onLoadShopDetail,
  onApproveShop,
  onSuspendShop,
  onToggleEmergencyPause
}: ShopsScreenProps) {
  const theme = useTheme();
  const [search, setSearch] = useState('');
  const [selectedShop, setSelectedShop] = useState<Shop | null>(null);
  const [detailStats, setDetailStats] = useState<ShopDetailStats | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const counts = useMemo(
    () => ({
      all: shops.length,
      pending: shops.filter(s => s.status === 'pending').length,
      approved: shops.filter(s => s.status === 'approved').length,
      suspended: shops.filter(s => s.status === 'suspended').length
    }),
    [shops]
  );

  const filteredShops = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shops.filter(s => {
      if (filter !== 'all' && s.status !== filter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q)
      );
    });
  }, [filter, search, shops]);

  const handleOpenDetail = async (shop: Shop) => {
    setSelectedShop(shop);
    setDetailStats(null);
    setLoadingDetail(true);
    try {
      const stats = await onLoadShopDetail(shop);
      setDetailStats(stats);
    } finally {
      setLoadingDetail(false);
    }
  };

  const activeSelectedShop = selectedShop
    ? shops.find(s => s.id === selectedShop.id) || selectedShop
    : null;

  const filterOptions = [
    { key: 'all' as const, label: 'All', count: counts.all },
    { key: 'pending' as const, label: 'Pending', count: counts.pending },
    { key: 'approved' as const, label: 'Approved', count: counts.approved },
    { key: 'suspended' as const, label: 'Suspended', count: counts.suspended }
  ];

  return (
    <>
      <Screen
        scroll
        refreshing={refreshing}
        onRefresh={onRefresh}
        bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + bottomInset}
        edges={['left', 'right']}
      >
        {dataError ? (
          <ErrorBanner message={dataError} onRetry={onRetry} style={styles.errorBanner} />
        ) : null}

        <AppText variant="heading" weight="800" color="primary">
          Barbershops ({counts.all})
        </AppText>
        <AppText variant="caption" color="secondary" style={styles.pageSub}>
          Tap any shop for full owner, service, staff, and map status details.
        </AppText>

        <SearchBar
          value={search}
          onChangeText={setSearch}
          placeholder="Search shops by name, address, or phone..."
          style={styles.searchBar}
        />

        <FilterChips
          options={filterOptions}
          value={filter}
          onChange={onChangeFilter}
          scrollable
          style={styles.filterRow}
        />

        {loading && !refreshing ? (
          <ActivityIndicator size="small" color={theme.colors.ink} style={styles.loader} />
        ) : null}

        {filteredShops.length === 0 ? (
          <EmptyState
            title="No Barbershops Found"
            subtitle="No shops match the selected status filter or search query."
            icon="storefront-outline"
          />
        ) : (
          filteredShops.map(shop => (
            <ShopCard
              key={shop.id}
              shop={shop}
              onPress={() => void handleOpenDetail(shop)}
              onApproveShop={onApproveShop}
              onSuspendShop={onSuspendShop}
              onToggleEmergencyPause={onToggleEmergencyPause}
            />
          ))
        )}
      </Screen>

      <ShopDetailModal
        shop={activeSelectedShop}
        detailStats={detailStats}
        loadingDetail={loadingDetail}
        onClose={() => setSelectedShop(null)}
        onApproveShop={onApproveShop}
        onSuspendShop={onSuspendShop}
        onToggleEmergencyPause={onToggleEmergencyPause}
      />
    </>
  );
}

const styles = StyleSheet.create({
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
