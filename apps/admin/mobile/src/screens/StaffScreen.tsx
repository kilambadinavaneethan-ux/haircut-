import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Barber, Shop } from '@quickcut/shared';
import { adminTheme } from '../theme';
import { FLOATING_TAB_BAR_HEIGHT } from '../components/FloatingTabBar';
import {
  AdminBarberItem,
  AdminShopStaffItem
} from '../hooks/useAdminData';

export interface StaffScreenProps {
  barbers: AdminBarberItem[];
  shopStaff: AdminShopStaffItem[];
  shops: Shop[];
  referralCounts: Record<string, number>;
  loading: boolean;
  refreshing: boolean;
  dataError: string | null;
  bottomInset: number;
  onBack: () => void;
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
  const [filter, setFilter] = useState<'all' | 'serving' | 'break'>('all');
  const [search, setSearch] = useState('');

  const servingCount = useMemo(
    () => barbers.filter((b) => b.is_active).length,
    [barbers]
  );
  const breakCount = barbers.length - servingCount;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return barbers.filter((b) => {
      if (filter === 'serving' && !b.is_active) return false;
      if (filter === 'break' && b.is_active) return false;
      if (!q) return true;
      const assignedShop = b.shop || shops.find((s) => s.id === b.shop_id);
      return (
        b.name.toLowerCase().includes(q) ||
        (assignedShop?.name || '').toLowerCase().includes(q) ||
        (b.referral_code || '').toLowerCase().includes(q)
      );
    });
  }, [barbers, filter, search, shops]);

  return (
    <ScrollView
      style={styles.container}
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
      <TouchableOpacity style={styles.backBar} onPress={onBack}>
        <Ionicons name="arrow-back" size={16} color={adminTheme.accent} />
        <Text style={styles.backText}>Back to More</Text>
      </TouchableOpacity>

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

      <Text style={styles.pageTitle}>Platform Staff ({barbers.length})</Text>
      <Text style={styles.pageSub}>
        {servingCount} Serving • {breakCount} On Break
      </Text>

      <View style={styles.searchWrap}>
        <Ionicons
          name="search-outline"
          size={16}
          color={adminTheme.textMuted}
        />
        <TextInput
          style={styles.searchInput}
          placeholder="Search barber name, shop, or code..."
          placeholderTextColor={adminTheme.textMuted}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      <View style={styles.filterRow}>
        {(
          [
            { key: 'all', label: `All (${barbers.length})` },
            { key: 'serving', label: `Serving (${servingCount})` },
            { key: 'break', label: `On Break (${breakCount})` }
          ] as const
        ).map((item) => {
          const active = filter === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setFilter(item.key)}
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

      {filtered.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No Staff Barbers Found</Text>
          <Text style={styles.emptySub}>
            No barbers match the current filter or search query.
          </Text>
        </View>
      ) : (
        filtered.map((b) => {
          const linkedStaff = shopStaff.find((s) => s.user_id === b.user_id);
          const staffProfile = linkedStaff?.profile;
          const assignedShop = b.shop || shops.find((s) => s.id === b.shop_id);
          const refCode =
            b.referral_code ||
            `STF-${b.name
              .replace(/[^a-zA-Z0-9 ]/g, '')
              .split(' ')[0]
              .toUpperCase()}`;
          const refCount =
            (b.user_id && referralCounts[b.user_id]) ||
            referralCounts[b.id] ||
            referralCounts[refCode] ||
            0;

          return (
            <View key={b.id} style={styles.card}>
              <View style={styles.cardTop}>
                <View style={styles.avatar}>
                  <Ionicons
                    name="cut-outline"
                    size={18}
                    color={adminTheme.accent}
                  />
                </View>

                <View style={styles.infoCol}>
                  <View style={styles.nameRow}>
                    <Text style={styles.name}>{b.name}</Text>
                    <View style={styles.rolePill}>
                      <Text style={styles.roleText}>
                        {(linkedStaff?.role || 'barber')
                          .replace('_', ' ')
                          .toUpperCase()}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.shopText}>
                    {assignedShop?.name || 'Unassigned Shop'}
                  </Text>
                </View>

                <View
                  style={[
                    styles.statusPill,
                    b.is_active ? styles.statusOn : styles.statusOff
                  ]}
                >
                  <Text
                    style={[
                      styles.statusText,
                      {
                        color: b.is_active
                          ? adminTheme.success
                          : adminTheme.textMuted
                      }
                    ]}
                  >
                    {b.is_active ? 'Serving' : 'On Break'}
                  </Text>
                </View>
              </View>

              <View style={styles.detailBox}>
                <Text style={styles.detailLine}>
                  Phone: {staffProfile?.phone || 'Not set'} • User ID:{' '}
                  {b.user_id ? b.user_id.slice(0, 8) : 'Station only'}
                </Text>
                <Text style={styles.refLine}>
                  Referral: {refCode} ({refCount} referred)
                </Text>
              </View>

              <TouchableOpacity
                style={styles.toggleBtn}
                onPress={() => void onToggleBarberActive(b)}
              >
                <Text style={styles.toggleBtnText}>
                  {b.is_active ? 'Set On Break' : 'Set Serving'}
                </Text>
              </TouchableOpacity>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: adminTheme.background
  },
  content: {
    paddingHorizontal: 14,
    paddingTop: 12
  },
  backBar: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.accentSoft,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder,
    marginBottom: 12
  },
  backText: {
    fontSize: 12,
    fontWeight: '700',
    color: adminTheme.accent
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
    paddingHorizontal: 10,
    paddingVertical: 5,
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
    borderRadius: adminTheme.radii.lg,
    borderWidth: 1,
    borderColor: adminTheme.border,
    padding: 28,
    alignItems: 'center',
    gap: 4
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: adminTheme.textPrimary
  },
  emptySub: {
    fontSize: 12,
    color: adminTheme.textSecondary
  },
  card: {
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.lg,
    borderWidth: 1,
    borderColor: adminTheme.border,
    padding: 13,
    marginBottom: 10
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: adminTheme.background,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  infoCol: {
    flex: 1,
    minWidth: 0
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  name: {
    fontSize: 14,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  rolePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.accentSoft
  },
  roleText: {
    fontSize: 9,
    fontWeight: '800',
    color: adminTheme.accent
  },
  shopText: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    marginTop: 2
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: adminTheme.radii.pill,
    borderWidth: 1
  },
  statusOn: {
    backgroundColor: adminTheme.successBg,
    borderColor: adminTheme.successBorder
  },
  statusOff: {
    backgroundColor: adminTheme.surface2,
    borderColor: adminTheme.border
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800'
  },
  detailBox: {
    marginTop: 10,
    padding: 9,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.background,
    borderWidth: 1,
    borderColor: adminTheme.borderSubtle,
    gap: 3
  },
  detailLine: {
    fontSize: 11,
    color: adminTheme.textMuted
  },
  refLine: {
    fontSize: 12,
    fontWeight: '700',
    color: adminTheme.accent
  },
  toggleBtn: {
    alignSelf: 'flex-end',
    marginTop: 10,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.surface2,
    borderWidth: 1,
    borderColor: adminTheme.borderStrong
  },
  toggleBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: adminTheme.textPrimary
  }
});
