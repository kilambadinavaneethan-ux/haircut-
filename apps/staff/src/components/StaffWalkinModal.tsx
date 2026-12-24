import { useResponsiveLayout } from '@quickcut/ui';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type Barber,
  calculateMultiServiceSummary,
  type CustomerLookupMatch,
  formatCurrencyINR,
  getSupabaseClient,
  PRIVATE_CUSTOMER_LABEL,
  searchShopCustomersByCode,
  type Service
} from '@quickcut/shared';
import {
  AppText,
  Button,
  ErrorBanner,
  Input,
  ModalSheet,
  StatusPill,
  useTheme
} from '@quickcut/ui';

export interface StaffWalkinSubmission {
  guestName: string;
  serviceId: string;
  serviceIds?: string[];
  customerId?: string | null;
  barberId?: string | null;
}

interface StaffWalkinModalProps {
  visible: boolean;
  shopId: string;
  services: Service[];
  shopStylists: Barber[];
  defaultBarberId?: string | null;
  onClose: () => void;
  onAddWalkin: (submission: StaffWalkinSubmission) => Promise<void>;
}

export function StaffWalkinModal({
  visible,
  shopId,
  services,
  shopStylists,
  defaultBarberId = null,
  onClose,
  onAddWalkin
}: StaffWalkinModalProps) {
  const theme = useTheme();
  const layout = useResponsiveLayout();
  const activeServices = services.filter(s => s.is_active !== false);
  const serviceOptions = activeServices.length > 0 ? activeServices : services;

  const [fee, setFee] = useState<number | null>(null);
  const [lookupQuery, setLookupQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [matches, setMatches] = useState<CustomerLookupMatch[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerLookupMatch | null>(null);

  const [guestName, setGuestName] = useState('');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [selectedBarberId, setSelectedBarberId] = useState<string | null>(defaultBarberId);
  const [stylistDropdownOpen, setStylistDropdownOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let live = true;
    setFee(null);
    void (async () => {
      try {
        const { data } = await (
          getSupabaseClient() as unknown as {
            rpc: (name: string) => Promise<{ data: { walkin_paise: number } | null }>;
          }
        ).rpc('get_fee_policy');
        if (live && data && Number.isInteger(data.walkin_paise)) {
          setFee(data.walkin_paise);
        }
      } catch {
        if (live) setErrorNotice('Unable to load fee policy. Reopen to retry.');
      }
    })();
    return () => {
      live = false;
    };
  }, [visible]);

  useEffect(() => {
    if (visible) {
      setLookupQuery('');
      setMatches([]);
      setLookupError(null);
      setSelectedCustomer(null);
      setGuestName('');
      setErrorNotice(null);
      setStylistDropdownOpen(false);
      setSelectedBarberId(defaultBarberId);
      setSelectedServiceIds(serviceOptions[0]?.id ? [serviceOptions[0].id] : []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (!visible || !shopId || selectedCustomer) {
      setSearching(false);
      return;
    }

    const trimmed = lookupQuery.trim();
    if (trimmed.length < 2) {
      setMatches([]);
      setLookupError(null);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    setLookupError(null);

    const timer = setTimeout(() => {
      void searchShopCustomersByCode(shopId, trimmed)
        .then(results => {
          if (!cancelled) setMatches(results);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setMatches([]);
            setLookupError(err instanceof Error ? err.message : 'Customer search failed.');
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [lookupQuery, selectedCustomer, shopId, visible]);

  const activeServiceIds =
    selectedServiceIds.length > 0
      ? selectedServiceIds
      : serviceOptions[0]?.id
        ? [serviceOptions[0].id]
        : [];
  const activeServiceId = activeServiceIds[0] || '';
  const selectedServiceObjects = serviceOptions.filter(s => activeServiceIds.includes(s.id));
  const summary = calculateMultiServiceSummary(selectedServiceObjects, fee ?? 0);
  const canSubmit =
    fee !== null && Boolean((selectedCustomer || guestName.trim()) && activeServiceId);

  const toggleService = (serviceId: string) => {
    setSelectedServiceIds(prev => {
      if (prev.includes(serviceId)) {
        if (prev.length === 1) return prev;
        return prev.filter(id => id !== serviceId);
      }
      return [...prev, serviceId];
    });
  };

  const handleSelectCustomer = (match: CustomerLookupMatch) => {
    if (match.has_active_ticket) {
      setErrorNotice(
        `${match.full_name} (${match.customer_code}) already holds an active queue ticket.`
      );
      return;
    }
    setErrorNotice(null);
    setSelectedCustomer(match);
    setLookupQuery('');
    setMatches([]);
  };

  const handleSubmit = async () => {
    if (!canSubmit || loading) return;
    setLoading(true);
    setErrorNotice(null);
    try {
      const resolvedName = selectedCustomer
        ? selectedCustomer.hide_name_from_shop
          ? selectedCustomer.customer_code
          : selectedCustomer.full_name
        : guestName.trim();
      await onAddWalkin({
        guestName: resolvedName,
        serviceId: activeServiceId,
        serviceIds: activeServiceIds,
        customerId: selectedCustomer?.id || null,
        barberId: selectedBarberId
      });
      onClose();
    } catch (err: unknown) {
      setErrorNotice(err instanceof Error ? err.message : 'Could not add walk-in customer.');
    } finally {
      setLoading(false);
    }
  };

  const selectedStylistLabel =
    selectedBarberId && shopStylists.length > 0
      ? shopStylists.find(b => b.id === selectedBarberId)?.display_name ||
        shopStylists.find(b => b.id === selectedBarberId)?.name ||
        'Any available stylist'
      : 'Any available stylist';

  const serviceAmountPaise = summary.finalServicePaise;
  const feePaise = fee ?? 0;
  const totalPaise = serviceAmountPaise + feePaise;

  return (
    <ModalSheet visible={visible} onClose={onClose} title="Add Walk-in" subtitle="Fast check-in">
      {errorNotice ? (
        <View style={styles.sectionGap}>
          <ErrorBanner message={errorNotice} />
        </View>
      ) : null}

      {/* 1. Customer ID or Guest Customer */}
      <View style={styles.sectionGap}>
        <AppText variant="caption" weight="700" color="secondary" style={styles.fieldLabel}>
          1. Customer ID or Guest
        </AppText>
        {selectedCustomer ? (
          <View
            style={[
              styles.selectedCustomerCard,
              {
                backgroundColor: theme.colors.surfaceMuted,
                borderColor: theme.colors.accentBorder,
                borderRadius: theme.radius.md
              }
            ]}
          >
            <View style={styles.selectedInfo}>
              <AppText variant="body" weight="700">
                {selectedCustomer.hide_name_from_shop
                  ? PRIVATE_CUSTOMER_LABEL
                  : selectedCustomer.full_name}
              </AppText>
              <AppText variant="caption" color="secondary">
                {selectedCustomer.customer_code}
              </AppText>
            </View>
            <Button
              label="Change"
              variant="ghost"
              size="sm"
              onPress={() => setSelectedCustomer(null)}
            />
          </View>
        ) : (
          <>
            <Input
              value={lookupQuery}
              onChangeText={setLookupQuery}
              placeholder="Search Customer ID (e.g. QC-104) or name"
              autoCapitalize="characters"
            />
            {searching ? (
              <View style={styles.searchingRow}>
                <ActivityIndicator size="small" color={theme.colors.accent} />
                <AppText variant="caption" color="secondary">
                  Searching registered customers...
                </AppText>
              </View>
            ) : null}
            {lookupError ? (
              <AppText variant="caption" color="danger">
                {lookupError}
              </AppText>
            ) : null}
            {matches.length > 0 ? (
              <View style={styles.matchList}>
                {matches.slice(0, 4).map(match => (
                  <Pressable
                    key={match.id}
                    onPress={() => handleSelectCustomer(match)}
                    style={[
                      styles.matchRow,
                      {
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surfaceMuted,
                        borderRadius: theme.radius.sm
                      }
                    ]}
                  >
                    <View style={styles.selectedInfo}>
                      <AppText variant="body" weight="600">
                        {match.hide_name_from_shop ? PRIVATE_CUSTOMER_LABEL : match.full_name}
                      </AppText>
                      <AppText variant="micro" color="secondary">
                        {match.customer_code}
                      </AppText>
                    </View>
                    {match.has_active_ticket ? (
                      <StatusPill label="In Queue" tone="warning" />
                    ) : (
                      <Ionicons name="add-circle-outline" size={20} color={theme.colors.ink} />
                    )}
                  </Pressable>
                ))}
              </View>
            ) : null}

            {/* 2. Guest Customer Name */}
            <AppText
              variant="caption"
              weight="700"
              color="secondary"
              style={[styles.fieldLabel, { marginTop: 10 }]}
            >
              2. Guest Name
            </AppText>
            <Input
              value={guestName}
              onChangeText={setGuestName}
              placeholder="Enter walk-in guest name"
              autoCapitalize="words"
            />
          </>
        )}
      </View>

      {/* 3. Select Services */}
      <View style={styles.sectionGap}>
        <AppText variant="caption" weight="700" color="secondary" style={styles.fieldLabel}>
          3. Select Services ({activeServiceIds.length})
        </AppText>
        <View style={styles.servicesGrid}>
          {serviceOptions.map(svc => {
            const selected = activeServiceIds.includes(svc.id);
            return (
              <Pressable
                key={svc.id}
                onPress={() => toggleService(svc.id)}
                style={[
                  styles.serviceChip,
                  layout.stack && { width: '100%' },
                  {
                    backgroundColor: selected ? theme.colors.ink : theme.colors.surfaceMuted,
                    borderColor: selected ? theme.colors.ink : theme.colors.border,
                    borderRadius: theme.radius.md
                  }
                ]}
              >
                <AppText variant="caption" weight="700" color={selected ? 'onInk' : 'primary'}>
                  {svc.name}
                </AppText>
                <AppText variant="micro" color={selected ? 'accent' : 'secondary'} weight="600">
                  {formatCurrencyINR(Math.round((svc.price ?? 0) * 100))} · {svc.avg_minutes}m
                </AppText>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* 4. Assign Stylist (Single Dropdown) */}
      {shopStylists.length > 0 ? (
        <View style={styles.sectionGap}>
          <AppText variant="caption" weight="700" color="secondary" style={styles.fieldLabel}>
            4. Assign Stylist
          </AppText>
          <Pressable
            onPress={() => setStylistDropdownOpen(prev => !prev)}
            style={[
              styles.dropdownTrigger,
              {
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surfaceMuted,
                borderRadius: theme.radius.md
              }
            ]}
          >
            <Ionicons name="person-outline" size={18} color={theme.colors.textSecondary} />
            <AppText variant="body" weight="600" style={styles.selectedInfo}>
              {selectedStylistLabel}
            </AppText>
            <Ionicons
              name={stylistDropdownOpen ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={theme.colors.textSecondary}
            />
          </Pressable>

          {stylistDropdownOpen ? (
            <View
              style={[
                styles.dropdownMenu,
                {
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface,
                  borderRadius: theme.radius.md
                }
              ]}
            >
              <Pressable
                onPress={() => {
                  setSelectedBarberId(null);
                  setStylistDropdownOpen(false);
                }}
                style={[styles.dropdownOption, { borderBottomColor: theme.colors.borderSubtle }]}
              >
                <AppText variant="body" weight={selectedBarberId === null ? '700' : '500'}>
                  Any available stylist
                </AppText>
                {selectedBarberId === null ? (
                  <Ionicons name="checkmark" size={18} color={theme.colors.ink} />
                ) : null}
              </Pressable>
              {shopStylists.map(stylist => (
                <Pressable
                  key={stylist.id}
                  onPress={() => {
                    setSelectedBarberId(stylist.id);
                    setStylistDropdownOpen(false);
                  }}
                  style={[styles.dropdownOption, { borderBottomColor: theme.colors.borderSubtle }]}
                >
                  <AppText variant="body" weight={selectedBarberId === stylist.id ? '700' : '500'}>
                    {stylist.display_name || stylist.name}
                  </AppText>
                  {selectedBarberId === stylist.id ? (
                    <Ionicons name="checkmark" size={18} color={theme.colors.ink} />
                  ) : null}
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* 5. Price Summary */}
      <View
        style={[
          styles.summaryBox,
          {
            backgroundColor: theme.colors.surfaceMuted,
            borderColor: theme.colors.border,
            borderRadius: theme.radius.md
          }
        ]}
      >
        <View style={styles.summaryRow}>
          <AppText variant="caption" color="secondary">
            Service amount
          </AppText>
          <AppText variant="caption" weight="700">
            {formatCurrencyINR(serviceAmountPaise)}
          </AppText>
        </View>
        <View style={styles.summaryRow}>
          <AppText variant="caption" color="secondary">
            Convenience fee
          </AppText>
          <AppText variant="caption" weight="700" color={fee === 0 ? 'success' : 'primary'}>
            {fee === null ? 'Loading...' : fee === 0 ? 'FREE' : formatCurrencyINR(feePaise)}
          </AppText>
        </View>
        <View
          style={[
            styles.summaryRow,
            styles.summaryTotalRow,
            { borderTopColor: theme.colors.border }
          ]}
        >
          <AppText variant="body" weight="800">
            Total
          </AppText>
          <AppText variant="body" weight="800">
            {fee === null ? '—' : formatCurrencyINR(totalPaise)}
          </AppText>
        </View>
      </View>

      {/* 6. Add to Queue */}
      <Button
        label="Add to Queue"
        variant="accent"
        icon="person-add-outline"
        fullWidth
        loading={loading}
        disabled={!canSubmit || loading}
        onPress={() => void handleSubmit()}
      />
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  sectionGap: {
    marginBottom: 14
  },
  fieldLabel: {
    marginBottom: 6
  },
  selectedCustomerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8
  },
  selectedInfo: {
    flex: 1,
    gap: 2
  },
  searchingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6
  },
  matchList: {
    gap: 6,
    marginTop: 8
  },
  matchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8
  },
  servicesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  serviceChip: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
    minWidth: '46%',
    maxWidth: '100%',
    minHeight: 48,
    flexGrow: 1
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    minHeight: 48
  },
  dropdownMenu: {
    borderWidth: 1,
    marginTop: 6,
    overflow: 'hidden'
  },
  dropdownOption: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  summaryBox: {
    borderWidth: 1,
    padding: 12,
    gap: 6,
    marginBottom: 14
  },
  summaryRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  summaryTotalRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 6,
    marginTop: 2
  }
});
