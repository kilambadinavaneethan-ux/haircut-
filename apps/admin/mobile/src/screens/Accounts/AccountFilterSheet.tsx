import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { type Language } from '@quickcut/shared';
import { AppText, Button, Chip, Input, ModalSheet, useTheme } from '@quickcut/ui';
import {
  type AccountDateFilter,
  type AccountGenderFilter,
  type AccountLocationFilter,
  type AccountSortOrder,
  type AccountStatusFilter
} from '../../services/adminAccountsService';
import { type AccountAdvancedFilters, DEFAULT_ACCOUNT_FILTERS, tAccounts } from './accountFilters';

interface AccountFilterSheetProps {
  visible: boolean;
  filters: AccountAdvancedFilters;
  lang?: Language;
  onClose: () => void;
  onApply: (next: AccountAdvancedFilters) => void;
}

export function AccountFilterSheet({
  visible,
  filters,
  lang = 'en',
  onClose,
  onApply
}: AccountFilterSheetProps) {
  const theme = useTheme();
  const [draft, setDraft] = useState<AccountAdvancedFilters>(filters);

  useEffect(() => {
    if (visible) {
      setDraft(filters);
    }
  }, [filters, visible]);

  const genderOptions: { key: AccountGenderFilter; label: string }[] = [
    { key: 'all', label: tAccounts('all', lang) },
    { key: 'male', label: tAccounts('male', lang) },
    { key: 'female', label: tAccounts('female', lang) },
    { key: 'unspecified', label: tAccounts('unspecified', lang) }
  ];

  const statusOptions: { key: AccountStatusFilter; label: string }[] = [
    { key: 'all', label: tAccounts('all', lang) },
    { key: 'active', label: tAccounts('active', lang) },
    { key: 'suspended', label: tAccounts('suspended', lang) },
    { key: 'deactivated', label: tAccounts('deactivated', lang) }
  ];

  const locationOptions: { key: AccountLocationFilter; label: string }[] = [
    { key: 'all', label: tAccounts('all_accounts', lang) },
    { key: 'available', label: tAccounts('location_available', lang) },
    { key: 'unavailable', label: tAccounts('location_unavailable', lang) }
  ];

  const dateOptions: { key: AccountDateFilter; label: string }[] = [
    { key: 'all', label: tAccounts('all_time', lang) },
    { key: 'today', label: tAccounts('today', lang) },
    { key: '7d', label: tAccounts('last_7_days', lang) },
    { key: '30d', label: tAccounts('last_30_days', lang) },
    { key: 'custom', label: tAccounts('custom_range', lang) }
  ];

  const sortOptions: { key: AccountSortOrder; label: string }[] = [
    { key: 'newest', label: tAccounts('newest_first', lang) },
    { key: 'oldest', label: tAccounts('oldest_first', lang) },
    { key: 'name_az', label: tAccounts('name_az', lang) },
    { key: 'name_za', label: tAccounts('name_za', lang) }
  ];

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={tAccounts('filters', lang)}
      footer={
        <View style={styles.footerRow}>
          <Button
            label={tAccounts('reset', lang)}
            variant="outline"
            onPress={() => {
              const resetNext: AccountAdvancedFilters = {
                ...DEFAULT_ACCOUNT_FILTERS,
                role: draft.role
              };
              setDraft(resetNext);
              onApply(resetNext);
              onClose();
            }}
            style={styles.footerBtn}
          />
          <Button
            label={tAccounts('apply_filters', lang)}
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
          {tAccounts('gender', lang)}
        </AppText>
        <View style={styles.chipWrap}>
          {genderOptions.map(opt => (
            <Chip
              key={opt.key}
              label={opt.label}
              selected={draft.gender === opt.key}
              onPress={() => setDraft(prev => ({ ...prev, gender: opt.key }))}
            />
          ))}
        </View>
      </View>

      <View style={[styles.section, { borderTopColor: theme.colors.borderSubtle }]}>
        <AppText variant="caption" weight="700" color="secondary" style={styles.sectionLabel}>
          {tAccounts('account_status', lang)}
        </AppText>
        <View style={styles.chipWrap}>
          {statusOptions.map(opt => (
            <Chip
              key={opt.key}
              label={opt.label}
              selected={draft.status === opt.key}
              onPress={() => setDraft(prev => ({ ...prev, status: opt.key }))}
            />
          ))}
        </View>
      </View>

      <View style={[styles.section, { borderTopColor: theme.colors.borderSubtle }]}>
        <AppText variant="caption" weight="700" color="secondary" style={styles.sectionLabel}>
          {tAccounts('location', lang)}
        </AppText>
        <View style={styles.chipWrap}>
          {locationOptions.map(opt => (
            <Chip
              key={opt.key}
              label={opt.label}
              selected={draft.location === opt.key}
              onPress={() => setDraft(prev => ({ ...prev, location: opt.key }))}
            />
          ))}
        </View>
      </View>

      <View style={[styles.section, { borderTopColor: theme.colors.borderSubtle }]}>
        <AppText variant="caption" weight="700" color="secondary" style={styles.sectionLabel}>
          {tAccounts('registration_date', lang)}
        </AppText>
        <View style={styles.chipWrap}>
          {dateOptions.map(opt => (
            <Chip
              key={opt.key}
              label={opt.label}
              selected={draft.date === opt.key}
              onPress={() => setDraft(prev => ({ ...prev, date: opt.key }))}
            />
          ))}
        </View>

        {draft.date === 'custom' ? (
          <View style={styles.customDateRow}>
            <View style={styles.customDateField}>
              <Input
                label="From (YYYY-MM-DD)"
                value={draft.customDateFrom}
                onChangeText={val => setDraft(prev => ({ ...prev, customDateFrom: val }))}
                placeholder="2026-12-01"
                autoCapitalize="none"
              />
            </View>
            <View style={styles.customDateField}>
              <Input
                label="To (YYYY-MM-DD)"
                value={draft.customDateTo}
                onChangeText={val => setDraft(prev => ({ ...prev, customDateTo: val }))}
                placeholder="2026-12-31"
                autoCapitalize="none"
              />
            </View>
          </View>
        ) : null}
      </View>

      <View style={[styles.section, { borderTopColor: theme.colors.borderSubtle }]}>
        <AppText variant="caption" weight="700" color="secondary" style={styles.sectionLabel}>
          {tAccounts('sort_by', lang)}
        </AppText>
        <View style={styles.chipWrap}>
          {sortOptions.map(opt => (
            <Chip
              key={opt.key}
              label={opt.label}
              selected={draft.sort === opt.key}
              onPress={() => setDraft(prev => ({ ...prev, sort: opt.key }))}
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
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  customDateRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10
  },
  customDateField: {
    flex: 1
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
