import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { type Language, type Shop } from '@quickcut/shared';
import { AppText, Button, Chip, ModalSheet, useTheme } from '@quickcut/ui';
import {
  DEFAULT_SHOP_FILTERS,
  type ShopApprovalFilter,
  type ShopFilterState,
  type ShopLocationFilter,
  type ShopQueueFilter,
  type ShopSalonTypeFilter,
  type ShopSortKey,
  tShops
} from './shopFilters';

interface ShopFilterSheetProps {
  visible: boolean;
  filters: ShopFilterState;
  shops: readonly Shop[];
  hasUserLocation: boolean;
  lang: Language;
  onClose: () => void;
  onApply: (next: ShopFilterState) => void;
}

export function ShopFilterSheet({
  visible,
  filters,
  shops,
  hasUserLocation,
  lang,
  onClose,
  onApply
}: ShopFilterSheetProps) {
  const theme = useTheme();
  const [draft, setDraft] = useState<ShopFilterState>(filters);

  useEffect(() => {
    if (visible) {
      setDraft(filters);
    }
  }, [filters, visible]);

  const counts = useMemo(() => {
    const approval = {
      all: shops.length,
      pending: shops.filter(s => s.status === 'pending').length,
      approved: shops.filter(s => s.status === 'approved').length,
      suspended: shops.filter(s => s.status === 'suspended').length,
      rejected: shops.filter(s => (s.status as string) === 'rejected').length
    };
    const salonType = {
      all: shops.length,
      men: shops.filter(s => s.salon_type === 'men').length,
      women: shops.filter(s => s.salon_type === 'women').length,
      unisex: shops.filter(s => s.salon_type === 'unisex').length,
      unclassified: shops.filter(s => !s.salon_type).length
    };
    return { approval, salonType };
  }, [shops]);

  const districts = useMemo(
    () => Array.from(new Set(shops.map(s => (s.district || '').trim()).filter(Boolean))).sort(),
    [shops]
  );

  const cities = useMemo(
    () =>
      Array.from(
        new Set(
          shops
            .filter(s => draft.district === 'all' || (s.district || '').trim() === draft.district)
            .map(s => (s.city || '').trim())
            .filter(Boolean)
        )
      ).sort(),
    [draft.district, shops]
  );

  const approvalOptions: { key: ShopApprovalFilter; label: string }[] = [
    { key: 'all', label: `${tShops('all', lang)} (${counts.approval.all})` },
    { key: 'pending', label: `${tShops('pending', lang)} (${counts.approval.pending})` },
    { key: 'approved', label: `${tShops('approved', lang)} (${counts.approval.approved})` },
    { key: 'suspended', label: `${tShops('suspended', lang)} (${counts.approval.suspended})` }
  ];
  if (counts.approval.rejected > 0) {
    approvalOptions.push({
      key: 'rejected',
      label: `${tShops('rejected', lang)} (${counts.approval.rejected})`
    });
  }

  const salonTypeOptions: { key: ShopSalonTypeFilter; label: string }[] = [
    { key: 'all', label: `${tShops('all_salons', lang)} (${counts.salonType.all})` },
    { key: 'men', label: `${tShops('mens_salons', lang)} (${counts.salonType.men})` },
    { key: 'women', label: `${tShops('womens_salons', lang)} (${counts.salonType.women})` },
    { key: 'unisex', label: `${tShops('unisex_salons', lang)} (${counts.salonType.unisex})` },
    {
      key: 'unclassified',
      label: `${tShops('unclassified_salons', lang)} (${counts.salonType.unclassified})`
    }
  ];

  const queueOptions: { key: ShopQueueFilter; label: string }[] = [
    { key: 'all', label: tShops('all', lang) },
    { key: 'accepting', label: tShops('accepting_customers', lang) },
    { key: 'paused', label: tShops('queue_paused', lang) },
    { key: 'closed', label: tShops('closed', lang) }
  ];

  const locationOptions: { key: ShopLocationFilter; label: string }[] = [
    { key: 'all', label: tShops('all_salons', lang) },
    { key: 'configured', label: tShops('gps_configured', lang) },
    { key: 'missing', label: tShops('missing_gps', lang) }
  ];

  const sortOptions: { key: ShopSortKey; label: string }[] = [
    { key: 'newest', label: tShops('recently_registered', lang) },
    { key: 'oldest', label: tShops('oldest_registered', lang) },
    { key: 'name_asc', label: tShops('name_az', lang) },
    { key: 'name_desc', label: tShops('name_za', lang) }
  ];
  if (hasUserLocation) {
    sortOptions.push({ key: 'nearest', label: tShops('nearest_salons', lang) });
  }

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={tShops('filter_salons', lang)}
      footer={
        <View style={styles.footerRow}>
          <Button
            label={tShops('reset_filters', lang)}
            variant="outline"
            onPress={() => {
              setDraft(DEFAULT_SHOP_FILTERS);
              onApply(DEFAULT_SHOP_FILTERS);
              onClose();
            }}
            style={styles.footerBtn}
          />
          <Button
            label={tShops('apply_filters', lang)}
            variant="accent"
            onPress={() => {
              onApply(draft);
              onClose();
            }}
            style={styles.footerBtn}
          />
        </View>
      }
    >
      <View style={styles.section}>
        <AppText variant="caption" weight="700" color="secondary" style={styles.sectionLabel}>
          {tShops('approval_status', lang)}
        </AppText>
        <View style={styles.chipWrap}>
          {approvalOptions.map(opt => (
            <Chip
              key={opt.key}
              label={opt.label}
              selected={draft.approval === opt.key}
              onPress={() => setDraft(prev => ({ ...prev, approval: opt.key }))}
            />
          ))}
        </View>
      </View>

      <View style={[styles.section, { borderTopColor: theme.colors.borderSubtle }]}>
        <AppText variant="caption" weight="700" color="secondary" style={styles.sectionLabel}>
          {tShops('salon_type', lang)}
        </AppText>
        <View style={styles.chipWrap}>
          {salonTypeOptions.map(opt => (
            <Chip
              key={opt.key}
              label={opt.label}
              selected={draft.salonType === opt.key}
              onPress={() => setDraft(prev => ({ ...prev, salonType: opt.key }))}
            />
          ))}
        </View>
      </View>

      <View style={[styles.section, { borderTopColor: theme.colors.borderSubtle }]}>
        <AppText variant="caption" weight="700" color="secondary" style={styles.sectionLabel}>
          {tShops('queue_status', lang)}
        </AppText>
        <View style={styles.chipWrap}>
          {queueOptions.map(opt => (
            <Chip
              key={opt.key}
              label={opt.label}
              selected={draft.queueStatus === opt.key}
              onPress={() => setDraft(prev => ({ ...prev, queueStatus: opt.key }))}
            />
          ))}
        </View>
      </View>

      <View style={[styles.section, { borderTopColor: theme.colors.borderSubtle }]}>
        <AppText variant="caption" weight="700" color="secondary" style={styles.sectionLabel}>
          {tShops('location_status', lang)}
        </AppText>
        <View style={styles.chipWrap}>
          {locationOptions.map(opt => (
            <Chip
              key={opt.key}
              label={opt.label}
              selected={draft.locationStatus === opt.key}
              onPress={() => setDraft(prev => ({ ...prev, locationStatus: opt.key }))}
            />
          ))}
        </View>
      </View>

      {districts.length > 0 || cities.length > 0 ? (
        <View style={[styles.section, { borderTopColor: theme.colors.borderSubtle }]}>
          <AppText variant="caption" weight="700" color="secondary" style={styles.sectionLabel}>
            {tShops('location_filters', lang)}
          </AppText>
          {districts.length > 0 ? (
            <View style={styles.subGroup}>
              <AppText variant="micro" weight="600" color="muted" style={styles.subLabel}>
                {tShops('district', lang)}
              </AppText>
              <View style={styles.chipWrap}>
                <Chip
                  label={tShops('all', lang)}
                  selected={draft.district === 'all'}
                  onPress={() => setDraft(prev => ({ ...prev, district: 'all', city: 'all' }))}
                />
                {districts.map(d => (
                  <Chip
                    key={d}
                    label={d}
                    selected={draft.district === d}
                    onPress={() => setDraft(prev => ({ ...prev, district: d, city: 'all' }))}
                  />
                ))}
              </View>
            </View>
          ) : null}

          {cities.length > 0 ? (
            <View style={styles.subGroup}>
              <AppText variant="micro" weight="600" color="muted" style={styles.subLabel}>
                {tShops('city', lang)}
              </AppText>
              <View style={styles.chipWrap}>
                <Chip
                  label={tShops('all', lang)}
                  selected={draft.city === 'all'}
                  onPress={() => setDraft(prev => ({ ...prev, city: 'all' }))}
                />
                {cities.map(c => (
                  <Chip
                    key={c}
                    label={c}
                    selected={draft.city === c}
                    onPress={() => setDraft(prev => ({ ...prev, city: c }))}
                  />
                ))}
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={[styles.section, { borderTopColor: theme.colors.borderSubtle }]}>
        <AppText variant="caption" weight="700" color="secondary" style={styles.sectionLabel}>
          {tShops('sort_by', lang)}
        </AppText>
        <View style={styles.chipWrap}>
          {sortOptions.map(opt => (
            <Chip
              key={opt.key}
              label={opt.label}
              selected={draft.sortBy === opt.key}
              onPress={() => setDraft(prev => ({ ...prev, sortBy: opt.key }))}
            />
          ))}
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  section: {
    paddingTop: 12,
    paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth
  },
  sectionLabel: {
    marginBottom: 8
  },
  subGroup: {
    marginTop: 6
  },
  subLabel: {
    marginBottom: 6
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10
  },
  footerBtn: {
    flex: 1,
    minHeight: 48
  }
});
