import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Shop, ShopStatus } from '@quickcut/shared';
import { adminTheme } from '../theme';
import { FLOATING_TAB_BAR_HEIGHT } from '../components/FloatingTabBar';
import { ShopDetailStats } from '../hooks/useAdminData';

export type ShopFilterKey = 'all' | ShopStatus;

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

function getStatusColors(status: ShopStatus) {
  if (status === 'approved') {
    return {
      color: adminTheme.success,
      bg: adminTheme.successBg,
      border: adminTheme.successBorder
    };
  }
  if (status === 'suspended') {
    return {
      color: adminTheme.danger,
      bg: adminTheme.dangerBg,
      border: adminTheme.dangerBorder
    };
  }
  return {
    color: adminTheme.warning,
    bg: adminTheme.warningBg,
    border: adminTheme.warningBorder
  };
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
  const [search, setSearch] = useState('');
  const [selectedShop, setSelectedShop] = useState<Shop | null>(null);
  const [detailStats, setDetailStats] = useState<ShopDetailStats | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const counts = useMemo(
    () => ({
      all: shops.length,
      pending: shops.filter((s) => s.status === 'pending').length,
      approved: shops.filter((s) => s.status === 'approved').length,
      suspended: shops.filter((s) => s.status === 'suspended').length
    }),
    [shops]
  );

  const filteredShops = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shops.filter((s) => {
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
    ? shops.find((s) => s.id === selectedShop.id) || selectedShop
    : null;

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: FLOATING_TAB_BAR_HEIGHT + bottomInset + 24 }
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={adminTheme.accent}
            colors={[adminTheme.accent]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {dataError ? (
          <View style={styles.errorBanner}>
            <Ionicons
              name="alert-circle-outline"
              size={16}
              color={adminTheme.danger}
            />
            <Text style={styles.errorBannerText}>{dataError}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={onRetry}>
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <Text style={styles.pageTitle}>Barbershops ({counts.all})</Text>
        <Text style={styles.pageSub}>
          Tap any shop for full owner, service, staff, and map status details.
        </Text>

        <View style={styles.searchWrap}>
          <Ionicons
            name="search-outline"
            size={16}
            color={adminTheme.textMuted}
          />
          <TextInput
            style={styles.searchInput}
            placeholder="Search shops by name, address, or phone..."
            placeholderTextColor={adminTheme.textMuted}
            value={search}
            onChangeText={setSearch}
          />
          {search ? (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons
                name="close-circle"
                size={16}
                color={adminTheme.textMuted}
              />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.filterRow}>
          {(
            [
              { key: 'all', label: `All (${counts.all})` },
              { key: 'pending', label: `Pending (${counts.pending})` },
              { key: 'approved', label: `Approved (${counts.approved})` },
              { key: 'suspended', label: `Suspended (${counts.suspended})` }
            ] as const
          ).map((item) => {
            const active = filter === item.key;
            return (
              <TouchableOpacity
                key={item.key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => onChangeFilter(item.key)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    active && styles.filterChipTextActive
                  ]}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading && !refreshing ? (
          <ActivityIndicator
            size="small"
            color={adminTheme.accent}
            style={styles.loader}
          />
        ) : null}

        {filteredShops.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons
              name="storefront-outline"
              size={34}
              color={adminTheme.textMuted}
            />
            <Text style={styles.emptyTitle}>No Barbershops Found</Text>
            <Text style={styles.emptySub}>
              No shops match the selected status filter or search query.
            </Text>
          </View>
        ) : (
          filteredShops.map((shop) => {
            const st = getStatusColors(shop.status);
            const hasCoords =
              shop.latitude != null && shop.longitude != null;

            return (
              <TouchableOpacity
                key={shop.id}
                style={styles.shopCard}
                onPress={() => void handleOpenDetail(shop)}
                activeOpacity={0.86}
              >
                <View style={styles.cardTop}>
                  <View style={styles.cardInfo}>
                    <Text style={styles.shopName} numberOfLines={1}>
                      {shop.name}
                    </Text>
                    <Text style={styles.shopAddress} numberOfLines={2}>
                      {shop.address}
                    </Text>
                    <Text style={styles.shopMetaLine}>
                      {shop.phone || 'No phone'} •{' '}
                      {hasCoords ? 'Coordinates set' : 'Location missing'}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.statusPill,
                      {
                        backgroundColor: st.bg,
                        borderColor: st.border
                      }
                    ]}
                  >
                    <Text style={[styles.statusText, { color: st.color }]}>
                      {shop.status.toUpperCase()}
                    </Text>
                  </View>
                </View>

                <View style={styles.metaRow}>
                  <Text style={styles.metaText}>
                    Hours: {shop.opening_time.slice(0, 5)} –{' '}
                    {shop.closing_time.slice(0, 5)}
                  </Text>
                  <Text
                    style={[
                      styles.metaText,
                      {
                        color: shop.is_queue_paused
                          ? adminTheme.warning
                          : adminTheme.success
                      }
                    ]}
                  >
                    Queue: {shop.is_queue_paused ? 'Paused' : 'Open'}
                  </Text>
                </View>

                <View style={styles.actionRow}>
                  {shop.status === 'pending' ? (
                    <TouchableOpacity
                      style={styles.approveBtn}
                      onPress={() => void onApproveShop(shop)}
                    >
                      <Text style={styles.approveBtnText}>Approve Shop</Text>
                    </TouchableOpacity>
                  ) : null}

                  {shop.status === 'approved' ? (
                    <TouchableOpacity
                      style={styles.suspendBtn}
                      onPress={() => onSuspendShop(shop)}
                    >
                      <Text style={styles.suspendBtnText}>Suspend</Text>
                    </TouchableOpacity>
                  ) : null}

                  {shop.status === 'suspended' ? (
                    <TouchableOpacity
                      style={styles.approveBtn}
                      onPress={() => void onApproveShop(shop)}
                    >
                      <Text style={styles.approveBtnText}>Reinstate</Text>
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity
                    style={styles.pauseBtn}
                    onPress={() => void onToggleEmergencyPause(shop)}
                  >
                    <Text style={styles.pauseBtnText}>
                      {shop.is_queue_paused ? 'Resume Queue' : 'Pause Queue'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Shop Detail Sheet */}
      <Modal
        visible={!!activeSelectedShop}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedShop(null)}
      >
        <View style={styles.sheetBackdrop}>
          <TouchableOpacity
            style={styles.sheetTouch}
            activeOpacity={1}
            onPress={() => setSelectedShop(null)}
          />
          {activeSelectedShop ? (
            <View style={styles.sheetCard}>
              <View style={styles.sheetHandle} />
              <View style={styles.sheetHeader}>
                <Text style={styles.sheetTitle} numberOfLines={1}>
                  {activeSelectedShop.name}
                </Text>
                <TouchableOpacity
                  style={styles.closeBtn}
                  onPress={() => setSelectedShop(null)}
                >
                  <Ionicons
                    name="close"
                    size={18}
                    color={adminTheme.textSecondary}
                  />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                style={styles.sheetScroll}
              >
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Status</Text>
                  <Text style={styles.detailValue}>
                    {activeSelectedShop.status.toUpperCase()}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Address</Text>
                  <Text style={styles.detailValue}>
                    {activeSelectedShop.address}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Shop Phone</Text>
                  <Text style={styles.detailValue}>
                    {activeSelectedShop.phone || 'Not set'}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Hours</Text>
                  <Text style={styles.detailValue}>
                    {activeSelectedShop.opening_time.slice(0, 5)} –{' '}
                    {activeSelectedShop.closing_time.slice(0, 5)}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Queue Status</Text>
                  <Text style={styles.detailValue}>
                    {activeSelectedShop.is_queue_paused ? 'Paused' : 'Open'}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Location</Text>
                  <Text
                    style={[
                      styles.detailValue,
                      {
                        color:
                          activeSelectedShop.latitude != null &&
                          activeSelectedShop.longitude != null
                            ? adminTheme.success
                            : adminTheme.warning
                      }
                    ]}
                  >
                    {activeSelectedShop.latitude != null &&
                    activeSelectedShop.longitude != null
                      ? `Coordinates set (${activeSelectedShop.latitude.toFixed(
                          4
                        )}, ${activeSelectedShop.longitude.toFixed(4)})`
                      : 'Location missing'}
                  </Text>
                </View>

                {loadingDetail ? (
                  <ActivityIndicator
                    size="small"
                    color={adminTheme.accent}
                    style={styles.detailLoader}
                  />
                ) : detailStats ? (
                  <>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Owner</Text>
                      <Text style={styles.detailValue}>
                        {detailStats.ownerName}
                        {detailStats.ownerPhone
                          ? ` • ${detailStats.ownerPhone}`
                          : ''}
                      </Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Menu Services</Text>
                      <Text style={styles.detailValue}>
                        {detailStats.servicesActive} active /{' '}
                        {detailStats.servicesTotal} total
                      </Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Staff Chairs</Text>
                      <Text style={styles.detailValue}>
                        {detailStats.staffCount}
                      </Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>
                        Completed (Last 30d)
                      </Text>
                      <Text style={styles.detailValue}>
                        {detailStats.completed30d}
                      </Text>
                    </View>
                  </>
                ) : null}
              </ScrollView>

              <View style={styles.sheetActions}>
                {activeSelectedShop.status !== 'approved' ? (
                  <TouchableOpacity
                    style={styles.approveBtn}
                    onPress={() => {
                      void onApproveShop(activeSelectedShop);
                      setSelectedShop(null);
                    }}
                  >
                    <Text style={styles.approveBtnText}>
                      {activeSelectedShop.status === 'suspended'
                        ? 'Reinstate Shop'
                        : 'Approve Shop'}
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.suspendBtn}
                    onPress={() => {
                      setSelectedShop(null);
                      onSuspendShop(activeSelectedShop);
                    }}
                  >
                    <Text style={styles.suspendBtnText}>Suspend Shop</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={styles.pauseBtn}
                  onPress={() => void onToggleEmergencyPause(activeSelectedShop)}
                >
                  <Text style={styles.pauseBtnText}>
                    {activeSelectedShop.is_queue_paused
                      ? 'Resume Queue'
                      : 'Pause Queue'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: adminTheme.background
  },
  content: {
    paddingHorizontal: 14,
    paddingTop: 14
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.dangerBg,
    borderWidth: 1,
    borderColor: adminTheme.dangerBorder,
    marginBottom: 12
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: adminTheme.danger
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.accent
  },
  retryBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: adminTheme.accentText
  },
  pageTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  pageSub: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    marginTop: 2,
    marginBottom: 12
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: adminTheme.surface,
    borderWidth: 1,
    borderColor: adminTheme.border,
    borderRadius: adminTheme.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: adminTheme.textPrimary
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 14
  },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: adminTheme.radii.pill,
    backgroundColor: adminTheme.surface,
    borderWidth: 1,
    borderColor: adminTheme.border
  },
  filterChipActive: {
    backgroundColor: adminTheme.accent,
    borderColor: adminTheme.accent
  },
  filterChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: adminTheme.textSecondary
  },
  filterChipTextActive: {
    color: adminTheme.accentText,
    fontWeight: '800'
  },
  loader: {
    marginBottom: 12
  },
  emptyCard: {
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.xl,
    borderWidth: 1,
    borderColor: adminTheme.border,
    paddingVertical: 34,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 8
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  emptySub: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    textAlign: 'center'
  },
  shopCard: {
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.lg,
    borderWidth: 1,
    borderColor: adminTheme.border,
    padding: 14,
    marginBottom: 12
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10
  },
  cardInfo: {
    flex: 1,
    minWidth: 0
  },
  shopName: {
    fontSize: 15,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  shopAddress: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    marginTop: 2
  },
  shopMetaLine: {
    fontSize: 11,
    color: adminTheme.textMuted,
    marginTop: 4
  },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: adminTheme.radii.pill,
    borderWidth: 1
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800'
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: adminTheme.borderSubtle
  },
  metaText: {
    fontSize: 11,
    fontWeight: '600',
    color: adminTheme.textSecondary
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10
  },
  approveBtn: {
    flex: 1,
    backgroundColor: adminTheme.success,
    paddingVertical: 9,
    borderRadius: adminTheme.radii.sm,
    alignItems: 'center'
  },
  approveBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: adminTheme.accentText
  },
  suspendBtn: {
    flex: 1,
    backgroundColor: adminTheme.danger,
    paddingVertical: 9,
    borderRadius: adminTheme.radii.sm,
    alignItems: 'center'
  },
  suspendBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF'
  },
  pauseBtn: {
    flex: 1,
    backgroundColor: adminTheme.surface2,
    borderWidth: 1,
    borderColor: adminTheme.borderStrong,
    paddingVertical: 9,
    borderRadius: adminTheme.radii.sm,
    alignItems: 'center'
  },
  pauseBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: adminTheme.textPrimary
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.74)',
    justifyContent: 'flex-end'
  },
  sheetTouch: {
    flex: 1
  },
  sheetCard: {
    backgroundColor: adminTheme.surface,
    borderTopLeftRadius: adminTheme.radii.xl,
    borderTopRightRadius: adminTheme.radii.xl,
    borderTopWidth: 1,
    borderColor: adminTheme.borderStrong,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 26,
    maxHeight: '80%'
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: adminTheme.borderStrong,
    marginBottom: 12
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12
  },
  sheetTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.surface2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sheetScroll: {
    maxHeight: 340
  },
  detailRow: {
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: adminTheme.borderSubtle
  },
  detailLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: adminTheme.textMuted,
    textTransform: 'uppercase',
    marginBottom: 2
  },
  detailValue: {
    fontSize: 13,
    fontWeight: '600',
    color: adminTheme.textPrimary
  },
  detailLoader: {
    marginVertical: 14
  },
  sheetActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14
  }
});
