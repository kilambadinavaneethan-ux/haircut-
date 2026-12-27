import React, { useEffect, useState } from 'react';
import { Linking, Pressable, Share, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatShopLocalDate, Shop } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  Input,
  ModalSheet,
  Screen,
  SectionCard,
  StatusPill,
  useTabBarHeight,
  useTheme
} from '@quickcut/ui';
import { money, useFinance } from '../../../../src/utils/finance';
import {
  fetchOwnerEarningsBundle,
  type OwnerEarningsWalletRecord,
  type SalonMerchantAccountRecord
} from '../../services/ownerEarningsService';
import { OwnerEarningsWalletCard } from './OwnerEarningsWalletCard';

interface SettlementsScreenProps {
  activeShop: Shop;
  onBack: () => void;
}

export function SettlementsScreen({ activeShop, onBack }: SettlementsScreenProps) {
  const tabBarHeight = useTabBarHeight();
  const theme = useTheme();
  const finance = useFinance(activeShop.id, url => Linking.openURL(url));
  const shopTz = activeShop.timezone || 'Asia/Kolkata';
  const s = finance.data;

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [paySheetOpen, setPaySheetOpen] = useState(false);
  const [disputeSheetOpen, setDisputeSheetOpen] = useState(false);
  const [disputeDesc, setDisputeDesc] = useState('');
  const [disputeError, setDisputeError] = useState<string | null>(null);
  const [earningsWallet, setEarningsWallet] = useState<OwnerEarningsWalletRecord | null>(null);
  const [merchantAccount, setMerchantAccount] = useState<SalonMerchantAccountRecord | null>(null);
  const [combinedSummary, setCombinedSummary] = useState<{
    salonCount: number;
    availablePaise: number;
    pendingPaise: number;
  } | null>(null);

  useEffect(() => {
    let alive = true;
    void fetchOwnerEarningsBundle(activeShop.id)
      .then(res => {
        if (!alive) return;
        setEarningsWallet(res.wallet);
        setMerchantAccount(res.merchantAccount);
        setCombinedSummary({
          salonCount: res.combinedSummary.salonCount,
          availablePaise: res.combinedSummary.availablePaise,
          pendingPaise: res.combinedSummary.pendingPaise
        });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [activeShop.id]);

  const handleShareStatement = async () => {
    try {
      await Share.share({ message: `${finance.receiptText}\n\n${finance.statement}` });
    } catch {
      // Ignore user cancel
    }
  };

  const handleSubmitDispute = () => {
    if (!finance.reason.trim()) {
      setDisputeError('Please enter a dispute reason.');
      return;
    }
    setDisputeError(null);
    if (disputeDesc.trim()) {
      finance.setReason(`${finance.reason.trim()} — ${disputeDesc.trim()}`);
    }
    finance.dispute();
    setDisputeDesc('');
    setDisputeSheetOpen(false);
  };

  return (
    <Screen
      scroll
      refreshing={finance.busy}
      onRefresh={finance.refresh}
      bottomPadding={tabBarHeight + 28}
      edges={['left', 'right']}
    >
      <View style={styles.topHeader}>
        <Pressable onPress={onBack} hitSlop={8} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </Pressable>
        <AppText variant="heading" weight="800" style={styles.headerTitle}>
          Settlements
        </AppText>
      </View>

      {finance.message ? (
        <View style={styles.sectionGap}>
          <Card muted>
            <AppText variant="caption" color="secondary">
              {finance.message}
            </AppText>
          </Card>
        </View>
      ) : null}

      <OwnerEarningsWalletCard
        wallet={earningsWallet}
        merchantStatus={merchantAccount?.verification_status ?? 'not_configured'}
        salonCount={combinedSummary?.salonCount ?? 1}
        combinedAvailablePaise={combinedSummary?.availablePaise}
        combinedPendingPaise={combinedSummary?.pendingPaise}
      />

      {!s ? (
        <Card style={styles.emptyCard}>
          <Ionicons name="wallet-outline" size={28} color={theme.colors.textMuted} />
          <AppText variant="body" weight="700">
            {finance.message || 'Loading settlement summary...'}
          </AppText>
          <AppText variant="caption" color="secondary">
            Pull down to refresh balances.
          </AppText>
        </Card>
      ) : (
        <>
          {/* Compact Balance Card */}
          <Card style={[styles.balanceCard, styles.sectionGap]}>
            <View style={styles.rowBetween}>
              <AppText variant="caption" color="secondary" weight="700">
                Pending Settlement
              </AppText>
              <StatusPill
                label={(finance.settlementStatus ?? 'open').toUpperCase()}
                tone={s.balance_paise > 0 ? 'warning' : 'success'}
              />
            </View>

            {s.balance_paise > 0 ? (
              <AppText variant="title" weight="800">
                {money(s.balance_paise)}
              </AppText>
            ) : (
              <AppText variant="subheading" weight="800" color="success">
                No pending settlements
              </AppText>
            )}

            <View style={[styles.metaGrid, { borderTopColor: theme.colors.borderSubtle }]}>
              <View style={styles.metaRow}>
                <AppText variant="caption" color="secondary">
                  Next due date
                </AppText>
                <AppText variant="caption" weight="700">
                  {s.next_due || '—'}
                </AppText>
              </View>
              <View style={styles.metaRow}>
                <AppText variant="caption" color="secondary">
                  Collected fees
                </AppText>
                <AppText variant="caption" weight="700">
                  {money(s.collected_paise)}
                </AppText>
              </View>
              <View style={styles.metaRow}>
                <AppText variant="caption" color="secondary">
                  Settled fees
                </AppText>
                <AppText variant="caption" weight="700">
                  {money(s.settled_paise)}
                </AppText>
              </View>
              <View style={styles.metaRow}>
                <AppText variant="caption" color="secondary">
                  Uncollected fees
                </AppText>
                <AppText variant="caption" weight="700">
                  {money(s.uncollected_paise)}
                </AppText>
              </View>
            </View>

            <View style={styles.cardActions}>
              {s.balance_paise > 0 ? (
                <Button
                  label="Pay Now"
                  variant="accent"
                  icon="card-outline"
                  onPress={() => setPaySheetOpen(true)}
                  style={styles.flexBtn}
                />
              ) : null}
              <Button
                label="View Details"
                variant="outline"
                onPress={() => setDetailsOpen(true)}
                style={styles.flexBtn}
              />
            </View>
          </Card>

          {/* Settlement History */}
          <SectionCard title={`Settlement History (${finance.entries.length})`}>
            {finance.entries.length === 0 ? (
              <AppText variant="caption" color="muted">
                No settlement entries recorded yet.
              </AppText>
            ) : (
              finance.entries.slice(0, 20).map((e, idx) => (
                <Pressable
                  key={e.id || idx}
                  onPress={() => setDetailsOpen(true)}
                  style={[
                    styles.historyRow,
                    idx < finance.entries.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: theme.colors.borderSubtle
                    }
                  ]}
                >
                  <View style={styles.historyInfo}>
                    <AppText variant="body" weight="700">
                      {e.kind.replaceAll('_', ' ').toUpperCase()}
                    </AppText>
                    <AppText variant="caption" color="secondary">
                      {formatShopLocalDate(e.created_at, shopTz)}
                    </AppText>
                  </View>
                  <AppText variant="body" weight="800">
                    {money(e.amount_paise)}
                  </AppText>
                  <Ionicons name="chevron-forward" size={16} color={theme.colors.textMuted} />
                </Pressable>
              ))
            )}
          </SectionCard>

          {s.disputes.length > 0 ? (
            <View style={styles.sectionTopGap}>
              <SectionCard title={`Disputes (${s.disputes.length})`}>
                {s.disputes.map(d => (
                  <View key={d.id} style={styles.disputeRow}>
                    <StatusPill label={d.status.toUpperCase()} tone="warning" />
                    <AppText variant="caption" color="secondary" style={styles.flexLabel}>
                      {d.reason}
                    </AppText>
                  </View>
                ))}
              </SectionCard>
            </View>
          ) : null}
        </>
      )}

      {/* Settlement Details Sheet */}
      {s ? (
        <ModalSheet
          visible={detailsOpen}
          onClose={() => setDetailsOpen(false)}
          title="Settlement Details"
          subtitle={activeShop.name}
        >
          <View style={styles.sheetGap}>
            <View style={styles.metaRow}>
              <AppText variant="caption" color="secondary">
                Eligible walk-ins
              </AppText>
              <AppText variant="body" weight="700">
                {s.eligible_count}
              </AppText>
            </View>
            <View style={styles.metaRow}>
              <AppText variant="caption" color="secondary">
                Amount collected
              </AppText>
              <AppText variant="body" weight="700">
                {money(s.collected_paise)}
              </AppText>
            </View>
            <View style={styles.metaRow}>
              <AppText variant="caption" color="secondary">
                Amount settled
              </AppText>
              <AppText variant="body" weight="700">
                {money(s.settled_paise)}
              </AppText>
            </View>
            <View style={styles.metaRow}>
              <AppText variant="caption" color="secondary">
                Outstanding balance
              </AppText>
              <AppText variant="body" weight="800">
                {money(s.balance_paise)}
              </AppText>
            </View>

            <Button
              label="Share Statement"
              variant="primary"
              icon="share-social-outline"
              fullWidth
              onPress={() => void handleShareStatement()}
            />
            <Button
              label="Raise Dispute"
              variant="outline"
              icon="flag-outline"
              fullWidth
              onPress={() => {
                setDetailsOpen(false);
                setDisputeError(null);
                setDisputeSheetOpen(true);
              }}
            />
          </View>
        </ModalSheet>
      ) : null}

      {/* Pay Now Sheet */}
      {s ? (
        <ModalSheet
          visible={paySheetOpen}
          onClose={() => setPaySheetOpen(false)}
          title="Pay Settlement"
          subtitle={`Outstanding: ${money(s.balance_paise)}`}
        >
          <View style={styles.sheetGap}>
            <Button
              label={`Pay Full Balance (${money(s.balance_paise)})`}
              variant="accent"
              fullWidth
              loading={finance.busy}
              disabled={finance.busy}
              onPress={() => {
                setPaySheetOpen(false);
                finance.payFull();
              }}
            />
            <Input
              label="Or enter partial amount (₹)"
              value={finance.payment}
              onChangeText={finance.setPayment}
              keyboardType="decimal-pad"
              placeholder="e.g. 100"
            />
            <Button
              label="Pay Custom Amount"
              variant="primary"
              fullWidth
              loading={finance.busy}
              disabled={finance.busy || !finance.payment.trim()}
              onPress={() => {
                setPaySheetOpen(false);
                finance.pay();
              }}
            />
          </View>
        </ModalSheet>
      ) : null}

      {/* Raise Dispute Sheet */}
      <ModalSheet
        visible={disputeSheetOpen}
        onClose={() => setDisputeSheetOpen(false)}
        title="Raise Dispute"
        subtitle={activeShop.name}
      >
        <View style={styles.sheetGap}>
          {disputeError ? <ErrorBanner message={disputeError} /> : null}
          <Input
            label="Dispute reason"
            value={finance.reason}
            onChangeText={finance.setReason}
            placeholder="e.g. Walk-in fee discrepancy"
            maxLength={300}
          />
          <Input
            label="Additional details (optional)"
            value={disputeDesc}
            onChangeText={setDisputeDesc}
            placeholder="Ticket numbers or notes"
            maxLength={200}
          />
          <Button
            label="Submit Dispute"
            variant="primary"
            fullWidth
            loading={finance.busy}
            disabled={finance.busy}
            onPress={handleSubmitDispute}
          />
        </View>
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8
  },
  headerTitle: {
    flex: 1
  },
  sectionGap: {
    marginBottom: 14
  },
  sectionTopGap: {
    marginTop: 14
  },
  emptyCard: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 24
  },
  balanceCard: {
    gap: 10
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  metaGrid: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    gap: 4
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2
  },
  cardActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4
  },
  flexBtn: {
    flex: 1
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 8
  },
  historyInfo: {
    flex: 1,
    gap: 2
  },
  disputeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4
  },
  flexLabel: {
    flex: 1
  },
  sheetGap: {
    gap: 12
  }
});
