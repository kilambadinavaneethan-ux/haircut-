import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  calculateMultiServiceSummary,
  getSupabaseClient,
  type CustomerLookupMatch,
  PRIVATE_CUSTOMER_LABEL,
  searchShopCustomersByCode,
  type Service
} from '@quickcut/shared';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { Card } from './Card';
import { EmptyState } from './EmptyState';
import { ErrorBanner } from './ErrorBanner';
import { Input } from './Input';
import { ModalSheet } from './ModalSheet';
import { StatusPill } from './StatusPill';

export interface WalkinSubmission {
  guestName: string;
  serviceId: string;
  serviceIds?: string[];
  customerId?: string | null;
}

export interface WalkinCustomerModalProps {
  visible: boolean;
  shopId: string;
  services: Service[];
  onClose: () => void;
  onAddWalkin: (submission: WalkinSubmission) => Promise<void>;
}

export function WalkinCustomerModal({
  visible,
  shopId,
  services,
  onClose,
  onAddWalkin
}: WalkinCustomerModalProps) {
  const theme = useTheme();
  const [fee, setFee] = useState<number | null>(null);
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
        if (live && data && Number.isInteger(data.walkin_paise)) setFee(data.walkin_paise);
      } catch {
        if (live) setErrorNotice('Unable to load fee. Reopen to retry.');
      }
    })();
    return () => {
      live = false;
    };
  }, [visible]);
  const activeServices = services.filter(s => s.is_active !== false);
  const serviceOptions = activeServices.length > 0 ? activeServices : services;

  const [lookupQuery, setLookupQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [matches, setMatches] = useState<CustomerLookupMatch[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerLookupMatch | null>(null);

  const [guestName, setGuestName] = useState('');
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setLookupQuery('');
      setMatches([]);
      setLookupError(null);
      setSelectedCustomer(null);
      setGuestName('');
      setErrorNotice(null);
      setSelectedServiceIds(serviceOptions[0]?.id ? [serviceOptions[0].id] : []);
    }
    // Reset only when modal opens or services list first populates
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
          if (cancelled) return;
          setMatches(results);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setMatches([]);
          setLookupError(err instanceof Error ? err.message : 'Customer search failed.');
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

  const handleSelectCustomer = (match: CustomerLookupMatch) => {
    if (match.has_active_ticket) {
      setErrorNotice(
        `${match.full_name} (${match.customer_code}) already holds an active queue ticket.`
      );
      return;
    }
    setSelectedCustomer(match);
    setLookupQuery('');
    setMatches([]);
    setGuestName('');
    setErrorNotice(null);
  };

  const handleSubmit = async () => {
    if (!activeServiceId) {
      setErrorNotice('No active service is available.');
      return;
    }
    if (!selectedCustomer && !guestName.trim()) {
      setErrorNotice('Search by Customer ID or enter a walk-in guest name.');
      return;
    }

    setLoading(true);
    setErrorNotice(null);
    try {
      await onAddWalkin({
        guestName: selectedCustomer
          ? selectedCustomer.hide_name_from_shop
            ? PRIVATE_CUSTOMER_LABEL
            : selectedCustomer.full_name
          : guestName.trim(),
        serviceId: activeServiceId,
        serviceIds: activeServiceIds,
        customerId: selectedCustomer?.id ?? null
      });
      onClose();
    } catch (err: unknown) {
      setErrorNotice(err instanceof Error ? err.message : 'Could not add walk-in customer.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Add Walk-in"
      subtitle="Search by Customer ID or enter a guest name"
      footer={
        <View style={styles.footerActions}>
          <Button
            label="Cancel"
            variant="outline"
            disabled={loading}
            onPress={onClose}
            style={styles.footerBtn}
          />
          <Button
            label="Add to Queue"
            variant="primary"
            icon="checkmark"
            loading={loading}
            disabled={!canSubmit}
            onPress={() => {
              void handleSubmit();
            }}
            style={styles.footerBtn}
          />
        </View>
      }
    >
      <View style={styles.contentGap}>
        {errorNotice ? <ErrorBanner message={errorNotice} /> : null}

        {selectedCustomer ? (
          <Card
            highlighted
            style={[
              styles.selectedCard,
              {
                backgroundColor: theme.colors.surfaceMuted,
                borderColor: theme.colors.accent
              }
            ]}
          >
            <View style={styles.selectedInfo}>
              <View style={styles.selectedHeaderRow}>
                <StatusPill
                  label={selectedCustomer.customer_code}
                  tone="accent"
                  icon="id-card-outline"
                />
                <StatusPill label="Verified Account" tone="success" icon="checkmark-circle" />
              </View>
              <AppText variant="subheading" weight="800" color="primary">
                {selectedCustomer.full_name}
              </AppText>
              {selectedCustomer.phone ? (
                <AppText variant="caption" color="secondary">
                  {selectedCustomer.phone}
                </AppText>
              ) : null}
            </View>
            <TouchableOpacity
              onPress={() => {
                setSelectedCustomer(null);
                setErrorNotice(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Clear selected customer"
              style={[
                styles.clearBtn,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radius.full
                }
              ]}
            >
              <Ionicons name="close" size={16} color={theme.colors.text} />
              <AppText variant="caption" weight="700" color="primary">
                Change
              </AppText>
            </TouchableOpacity>
          </Card>
        ) : (
          <View style={styles.lookupSection}>
            <Input
              label="Search by Customer ID"
              placeholder="e.g. QC-482910, name, or phone"
              value={lookupQuery}
              onChangeText={text => {
                setLookupQuery(text);
                if (errorNotice) setErrorNotice(null);
              }}
              autoCapitalize="characters"
              autoCorrect={false}
              leftIcon="search-outline"
              containerStyle={styles.compactInput}
            />

            {searching ? (
              <View style={styles.searchStatusRow}>
                <ActivityIndicator size="small" color={theme.colors.ink} />
                <AppText variant="caption" color="muted">
                  Searching customer accounts...
                </AppText>
              </View>
            ) : null}

            {lookupError ? (
              <AppText variant="caption" color="danger">
                {lookupError}
              </AppText>
            ) : null}

            {!searching &&
            lookupQuery.trim().length >= 2 &&
            matches.length === 0 &&
            !lookupError ? (
              <AppText variant="caption" color="muted">
                No registered customer matched &ldquo;{lookupQuery.trim()}&rdquo;. You can enter a
                guest name below instead.
              </AppText>
            ) : null}

            {matches.length > 0 ? (
              <View style={styles.matchList}>
                {matches.map(match => (
                  <Card
                    key={match.id}
                    onPress={() => handleSelectCustomer(match)}
                    style={[
                      styles.matchCard,
                      match.has_active_ticket && {
                        opacity: 0.72,
                        borderColor: theme.colors.status.warning.border
                      }
                    ]}
                  >
                    <View style={styles.matchLeft}>
                      <View style={styles.matchTitleRow}>
                        <StatusPill label={match.customer_code} tone="accent" />
                        {match.has_active_ticket ? (
                          <StatusPill label="Already in Queue" tone="warning" />
                        ) : null}
                      </View>
                      <AppText variant="body" weight="700" color="primary">
                        {match.full_name}
                      </AppText>
                      {match.phone ? (
                        <AppText variant="caption" color="secondary">
                          {match.phone}
                        </AppText>
                      ) : null}
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
                  </Card>
                ))}
              </View>
            ) : null}

            <Input
              label="Or Walk-in Guest Name"
              placeholder="e.g. David Miller (if no Customer ID)"
              value={guestName}
              onChangeText={text => {
                setGuestName(text);
                if (errorNotice) setErrorNotice(null);
              }}
              autoCapitalize="words"
              leftIcon="person-outline"
              returnKeyType="done"
              containerStyle={styles.compactInput}
            />
          </View>
        )}

        <Card muted>
          <AppText variant="caption" weight="700">
            {fee === null
              ? 'Fee unavailable. Reopen to retry.'
              : fee === 0
                ? `${summary.serviceCount} ${summary.serviceCount === 1 ? 'Service' : 'Services'} (${summary.totalDurationMinutes} min) · Amount: ₹${summary.finalServicePaise / 100} · Convenience Fee: FREE · Total Payable: ₹${summary.customerTotalPaise / 100}`
                : `${summary.serviceCount} ${summary.serviceCount === 1 ? 'Service' : 'Services'} (${summary.totalDurationMinutes} min) · Amount: ₹${summary.finalServicePaise / 100} · Convenience Fee: ₹${fee / 100} · Total Payable: ₹${summary.customerTotalPaise / 100}`}
          </AppText>
        </Card>
        <View style={styles.serviceList}>
          <AppText variant="micro" color="muted" weight="700" style={styles.sectionLabel}>
            SELECT ONE OR MORE SERVICES
          </AppText>

          {serviceOptions.length === 0 ? (
            <EmptyState
              icon="cut-outline"
              title="No Services Configured"
              subtitle="Add active services before adding walk-in customers."
            />
          ) : (
            serviceOptions.map(svc => {
              const isSelected = activeServiceIds.includes(svc.id);
              return (
                <Card
                  key={svc.id}
                  highlighted={isSelected}
                  onPress={() => {
                    setSelectedServiceIds(prev => {
                      if (prev.includes(svc.id)) {
                        return prev.length > 1 ? prev.filter(id => id !== svc.id) : prev;
                      }
                      return [...prev, svc.id];
                    });
                    if (errorNotice) setErrorNotice(null);
                  }}
                  style={[
                    styles.serviceCard,
                    isSelected && { borderColor: theme.colors.accent, borderWidth: 1.5 }
                  ]}
                >
                  <View
                    style={[
                      styles.radioIndicator,
                      {
                        borderColor: isSelected ? theme.colors.ink : theme.colors.borderStrong,
                        backgroundColor: isSelected ? theme.colors.ink : theme.colors.surface
                      }
                    ]}
                  >
                    {isSelected ? (
                      <View
                        style={[styles.radioInnerDot, { backgroundColor: theme.colors.accent }]}
                      />
                    ) : null}
                  </View>

                  <View style={styles.serviceDetails}>
                    <AppText variant="body" weight="700">
                      {svc.name}
                    </AppText>
                    <View style={styles.durationRow}>
                      <Ionicons name="time-outline" size={12} color={theme.colors.textMuted} />
                      <AppText variant="caption" color="muted">
                        {svc.avg_minutes} mins
                      </AppText>
                    </View>
                  </View>

                  <AppText variant="subheading" color="accent" weight="800">
                    ₹{svc.price}
                  </AppText>
                </Card>
              );
            })
          )}
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  contentGap: {
    gap: 16
  },
  lookupSection: {
    gap: 10
  },
  compactInput: {
    marginBottom: 0
  },
  searchStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  matchList: {
    gap: 8
  },
  matchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12
  },
  matchLeft: {
    flex: 1,
    gap: 3
  },
  matchTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6
  },
  selectedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 14,
    borderWidth: 1.5
  },
  selectedInfo: {
    flex: 1,
    gap: 4
  },
  selectedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: 12,
    borderWidth: 1
  },
  serviceList: {
    gap: 10
  },
  sectionLabel: {
    letterSpacing: 0.6
  },
  serviceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14
  },
  radioIndicator: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  radioInnerDot: {
    width: 10,
    height: 10,
    borderRadius: 5
  },
  serviceDetails: {
    flex: 1,
    gap: 3
  },
  durationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  footerActions: {
    flexDirection: 'row',
    gap: 10
  },
  footerBtn: {
    flex: 1
  }
});
