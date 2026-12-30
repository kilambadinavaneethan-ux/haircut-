import { useResponsiveLayout } from '@quickcut/ui';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Share, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type Language, type Shop } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  DetailRow,
  EmptyState,
  Input,
  ModalSheet,
  SearchBar,
  StatusPill,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import type { SettlementOverview, SettlementShopRow } from '../../../../governance';
import { recordShopSettlementRpc } from '../../services/adminFeesService';
import {
  filterAndSortSettlements,
  formatInr,
  mapSettlementStatusMeta,
  type SettlementSortKey,
  type SettlementStatusFilter,
  tFees,
  validateSettlementForm
} from './feesUtils';

interface BalanceDetail {
  disputes: { id: string; status: string; reason: string; created_at?: string }[];
  online_paise: number;
  refunded_paise: number;
  reversed_paise: number;
  balance_paise: number;
  collected_paise: number;
  settled_paise: number;
  uncollected_paise: number;
  eligible_count: number;
  today_paise: number;
  next_due: string;
  frequency?: string;
  entries: { id: string; created_at: string; amount_paise: number; kind: string }[];
}

interface FeesSettlementsTabProps {
  lang: Language;
  overview: SettlementOverview | null;
  shops: Shop[];
  selectedShopId?: string;
  balance: BalanceDetail | null;
  balanceError: string;
  busy: boolean;
  statusFilter: SettlementStatusFilter;
  onChangeStatusFilter: (next: SettlementStatusFilter) => void;
  onSelectShop: (shopId: string) => void;
  onDecideDispute: (disputeId: string, decision: 'resolved' | 'rejected') => Promise<void>;
  onRefresh: () => void;
}

const STATUS_OPTIONS: Array<{ key: SettlementStatusFilter; label: string }> = [
  { key: 'all', label: 'All Settlements' },
  { key: 'pending', label: 'Pending' },
  { key: 'partially_paid', label: 'Partially Paid' },
  { key: 'paid', label: 'Settled' },
  { key: 'disputed', label: 'Disputed' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'no_balance', label: 'No Balance' }
];

const SORT_OPTIONS: Array<{ key: SettlementSortKey; label: string }> = [
  { key: 'highest_pending', label: 'Highest pending amount' },
  { key: 'lowest_pending', label: 'Lowest pending amount' },
  { key: 'oldest_balance', label: 'Oldest outstanding balance' },
  { key: 'salon_name', label: 'Salon name' }
];

export function FeesSettlementsTab({
  lang,
  overview,
  shops,
  balance,
  balanceError,
  busy,
  statusFilter,
  onChangeStatusFilter,
  onSelectShop,
  onDecideDispute,
  onRefresh
}: FeesSettlementsTabProps) {
  const layout = useResponsiveLayout();
  const tileSize = layout.tileStyle(4);
  const theme = useTheme();
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SettlementSortKey>('highest_pending');
  const [districtFilter, setDistrictFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [limit, setLimit] = useState(20);

  const [statusSheetOpen, setStatusSheetOpen] = useState(false);
  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [locationSheetOpen, setLocationSheetOpen] = useState(false);

  const [detailRow, setDetailRow] = useState<SettlementShopRow | null>(null);
  const [recordOpen, setRecordOpen] = useState(false);
  const [recordAmount, setRecordAmount] = useState('');
  const [recordMethod, setRecordMethod] = useState<'upi' | 'bank_transfer' | 'cash' | 'gateway'>(
    'upi'
  );
  const [recordRef, setRecordRef] = useState('');
  const [recordDate, setRecordDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [recordNotes, setRecordNotes] = useState('');
  const [recordErrors, setRecordErrors] = useState<Record<string, string>>({});
  const [recordConfirming, setRecordConfirming] = useState(false);
  const [submittingRecord, setSubmittingRecord] = useState(false);

  const [disputeTarget, setDisputeTarget] = useState<{
    id: string;
    reason: string;
    status: string;
    created_at?: string;
  } | null>(null);
  const [disputeNote, setDisputeNote] = useState('');

  const allRows = overview?.shops ?? [];
  const outstandingSalonsCount = useMemo(
    () => allRows.filter(r => r.balance_paise > 0).length,
    [allRows]
  );

  const districts = useMemo(
    () => Array.from(new Set(allRows.map(r => (r.district || '').trim()).filter(Boolean))).sort(),
    [allRows]
  );
  const cities = useMemo(
    () => Array.from(new Set(allRows.map(r => (r.city || '').trim()).filter(Boolean))).sort(),
    [allRows]
  );

  const filteredRows = useMemo(
    () =>
      filterAndSortSettlements(allRows, {
        search,
        statusFilter,
        district: districtFilter,
        city: cityFilter,
        sortBy
      }),
    [allRows, cityFilter, districtFilter, search, sortBy, statusFilter]
  );

  const visibleRows = filteredRows.slice(0, limit);
  const activeStatusLabel =
    STATUS_OPTIONS.find(o => o.key === statusFilter)?.label ?? 'All Settlements';

  const handleOpenDetail = (row: SettlementShopRow) => {
    setDetailRow(row);
    onSelectShop(row.shop_id);
  };

  const handleOpenRecordForm = () => {
    if (!detailRow) return;
    const outstanding = balance?.balance_paise ?? detailRow.balance_paise;
    setRecordAmount(outstanding > 0 ? (outstanding / 100).toFixed(2) : '');
    setRecordMethod('upi');
    setRecordRef('');
    setRecordDate(new Date().toISOString().slice(0, 10));
    setRecordNotes('');
    setRecordErrors({});
    setRecordConfirming(false);
    setRecordOpen(true);
  };

  const handleValidateAndPreviewSettlement = () => {
    if (!detailRow) return;
    const outstanding = balance?.balance_paise ?? detailRow.balance_paise;
    const check = validateSettlementForm({
      amountInr: recordAmount,
      outstandingPaise: outstanding,
      reference: recordRef,
      paymentDate: recordDate
    });
    setRecordErrors(check.errors);
    if (check.valid) {
      setRecordConfirming(true);
    }
  };

  const handleSubmitSettlement = async () => {
    if (!detailRow || submittingRecord) return;
    const outstanding = balance?.balance_paise ?? detailRow.balance_paise;
    const check = validateSettlementForm({
      amountInr: recordAmount,
      outstandingPaise: outstanding,
      reference: recordRef,
      paymentDate: recordDate
    });
    if (!check.valid) {
      setRecordErrors(check.errors);
      setRecordConfirming(false);
      return;
    }
    setSubmittingRecord(true);
    try {
      const res = await recordShopSettlementRpc({
        shopId: detailRow.shop_id,
        amountPaise: check.amountPaise,
        method: recordMethod,
        reference: recordRef,
        paymentDate: recordDate,
        notes: recordNotes
      });
      if (!res.ok) {
        trimlyAlert('Settlement Failed', res.error || 'Could not record settlement.');
        setRecordConfirming(false);
        return;
      }
      setRecordOpen(false);
      setRecordConfirming(false);
      trimlyAlert(
        'Settlement Recorded',
        `${formatInr(check.amountPaise)} recorded for ${detailRow.shop_name}.`
      );
      onSelectShop(detailRow.shop_id);
      onRefresh();
    } finally {
      setSubmittingRecord(false);
    }
  };

  const handleShareStatement = async () => {
    if (!detailRow) return;
    const b = balance;
    const msg = [
      `Trimmly Settlement Statement`,
      `Salon: ${detailRow.shop_name} (${detailRow.shop_id})`,
      `Owner: ${detailRow.owner_name || 'N/A'}`,
      `Collected Walk-in Fees: ${formatInr(b?.collected_paise ?? detailRow.collected_paise)}`,
      `Settled Amount: ${formatInr(b?.settled_paise ?? detailRow.settled_paise)}`,
      `Outstanding Balance: ${formatInr(b?.balance_paise ?? detailRow.balance_paise)}`,
      `Uncollected Fees: ${formatInr(b?.uncollected_paise ?? detailRow.uncollected_paise)}`,
      b?.next_due ? `Next Due: ${b.next_due}` : ''
    ]
      .filter(Boolean)
      .join('\n');
    await Share.share({
      title: `Settlement Statement - ${detailRow.shop_name}`,
      message: msg
    }).catch(() => undefined);
  };

  const matchedShop = detailRow ? shops.find(s => s.id === detailRow.shop_id) : undefined;

  return (
    <View style={styles.container}>
      {/* Compact 4-Metric Summary */}
      <View style={styles.summaryGrid}>
        <Card padding={10} style={[styles.summaryCard, tileSize]}>
          <AppText variant="micro" color="secondary" weight="600">
            Total Pending
          </AppText>
          <AppText
            variant="subheading"
            weight="800"
            style={{ color: theme.colors.status.warning.solid }}
          >
            {formatInr(overview?.total_pending_paise ?? 0)}
          </AppText>
        </Card>
        <Card padding={10} style={[styles.summaryCard, tileSize]}>
          <AppText variant="micro" color="secondary" weight="600">
            Total Settled
          </AppText>
          <AppText
            variant="subheading"
            weight="800"
            style={{ color: theme.colors.status.success.solid }}
          >
            {formatInr(overview?.total_settled_paise ?? 0)}
          </AppText>
        </Card>
        <Card padding={10} style={[styles.summaryCard, tileSize]}>
          <AppText variant="micro" color="secondary" weight="600">
            Outstanding Salons
          </AppText>
          <AppText variant="subheading" weight="800" color="primary">
            {outstandingSalonsCount}
          </AppText>
        </Card>
        <Card padding={10} style={[styles.summaryCard, tileSize]}>
          <AppText variant="micro" color="secondary" weight="600">
            Open Disputes
          </AppText>
          <AppText
            variant="subheading"
            weight="800"
            style={{
              color:
                (overview?.open_disputes_count ?? 0) > 0
                  ? theme.colors.status.danger.solid
                  : theme.colors.text
            }}
          >
            {overview?.open_disputes_count ?? 0}
          </AppText>
        </Card>
      </View>

      {/* Search + Compact Dropdowns */}
      <SearchBar
        value={search}
        onChangeText={setSearch}
        placeholder={tFees('search_salons', lang)}
        accessibilityLabel={tFees('search_salons', lang)}
        style={styles.noMargin}
      />

      <View style={styles.controlsRow}>
        <TouchableOpacity
          onPress={() => setStatusSheetOpen(true)}
          style={[
            styles.controlChip,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.borderStrong }
          ]}
        >
          <AppText
            variant="caption"
            weight="700"
            color="primary"
            numberOfLines={1}
            style={styles.flexShrink}
          >
            {activeStatusLabel}
          </AppText>
          <Ionicons name="chevron-down" size={14} color={theme.colors.textSecondary} />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setSortSheetOpen(true)}
          style={[
            styles.controlChip,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.borderStrong }
          ]}
        >
          <Ionicons name="swap-vertical-outline" size={14} color={theme.colors.text} />
          <AppText variant="caption" weight="700" color="primary" numberOfLines={1}>
            Sort
          </AppText>
        </TouchableOpacity>

        {districts.length > 0 || cities.length > 0 ? (
          <TouchableOpacity
            onPress={() => setLocationSheetOpen(true)}
            style={[
              styles.controlChip,
              styles.smallChip,
              {
                backgroundColor:
                  districtFilter !== 'all' || cityFilter !== 'all'
                    ? theme.colors.ink
                    : theme.colors.surface,
                borderColor:
                  districtFilter !== 'all' || cityFilter !== 'all'
                    ? theme.colors.ink
                    : theme.colors.borderStrong
              }
            ]}
          >
            <Ionicons
              name="location-outline"
              size={14}
              color={
                districtFilter !== 'all' || cityFilter !== 'all'
                  ? theme.colors.onInk
                  : theme.colors.text
              }
            />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Compact Salon Settlement Cards */}
      {visibleRows.length === 0 ? (
        <EmptyState
          icon="receipt-outline"
          title="No matching settlements"
          subtitle="Adjust your search or settlement status filter."
          actionLabel={statusFilter !== 'all' || search ? 'Clear Filters' : undefined}
          onAction={
            statusFilter !== 'all' || search
              ? () => {
                  setSearch('');
                  onChangeStatusFilter('all');
                  setDistrictFilter('all');
                  setCityFilter('all');
                }
              : undefined
          }
        />
      ) : (
        <View style={styles.cardsList}>
          {visibleRows.map(row => {
            const meta = mapSettlementStatusMeta(row);
            const loc = [row.owner_name, row.city || row.district].filter(Boolean).join(' · ');
            const isNoBalance = row.balance_paise === 0 && row.settled_paise === 0;
            return (
              <Card
                key={row.shop_id}
                onPress={() => handleOpenDetail(row)}
                padding={12}
                style={styles.settlementCard}
              >
                <View style={styles.cardTopRow}>
                  <View style={[styles.flexOne, styles.minWidthZero]}>
                    <AppText variant="body" weight="800" color="primary" numberOfLines={1}>
                      {row.shop_name}
                    </AppText>
                    <AppText variant="micro" color="secondary" numberOfLines={1}>
                      {loc || row.address}
                    </AppText>
                  </View>
                  <View style={styles.statusWrap}>
                    <StatusPill label={meta.label} tone={meta.tone} />
                  </View>
                </View>

                <View style={[styles.amountsRow, { borderTopColor: theme.colors.borderSubtle }]}>
                  <View style={styles.amountCol}>
                    <AppText variant="micro" color="muted">
                      Collected
                    </AppText>
                    <AppText variant="caption" weight="700" color="primary">
                      {formatInr(row.collected_paise)}
                    </AppText>
                  </View>
                  <View style={styles.amountCol}>
                    <AppText variant="micro" color="muted">
                      Settled
                    </AppText>
                    <AppText
                      variant="caption"
                      weight="700"
                      style={{ color: theme.colors.status.success.solid }}
                    >
                      {formatInr(row.settled_paise)}
                    </AppText>
                  </View>
                  <View style={styles.amountCol}>
                    <AppText variant="micro" color="muted">
                      Pending
                    </AppText>
                    <AppText
                      variant="caption"
                      weight="800"
                      style={{
                        color:
                          row.balance_paise > 0
                            ? theme.colors.status.warning.solid
                            : theme.colors.text
                      }}
                    >
                      {formatInr(row.balance_paise)}
                    </AppText>
                  </View>
                </View>

                <View style={styles.cardFooterRow}>
                  <AppText variant="micro" color="secondary">
                    {isNoBalance
                      ? tFees('no_balance_due', lang)
                      : `${overview?.frequency ? overview.frequency.toUpperCase() : 'WEEKLY'} schedule`}
                  </AppText>
                  <View style={styles.viewDetailsRow}>
                    <AppText variant="micro" weight="700" color="accent">
                      View Details
                    </AppText>
                    <Ionicons name="chevron-forward" size={14} color={theme.colors.accent} />
                  </View>
                </View>
              </Card>
            );
          })}

          {filteredRows.length > visibleRows.length ? (
            <Button
              label={`Load more (${filteredRows.length - visibleRows.length} remaining)`}
              variant="outline"
              onPress={() => setLimit(prev => prev + 20)}
              fullWidth
            />
          ) : null}
        </View>
      )}

      {/* Status Dropdown */}
      <ModalSheet
        visible={statusSheetOpen}
        onClose={() => setStatusSheetOpen(false)}
        title="Settlement Status"
      >
        {STATUS_OPTIONS.map((opt, idx) => {
          const active = opt.key === statusFilter;
          return (
            <TouchableOpacity
              key={opt.key}
              onPress={() => {
                onChangeStatusFilter(opt.key);
                setStatusSheetOpen(false);
              }}
              style={[
                styles.sheetRow,
                {
                  borderBottomColor: theme.colors.borderSubtle,
                  borderBottomWidth:
                    idx === STATUS_OPTIONS.length - 1 ? 0 : StyleSheet.hairlineWidth
                }
              ]}
            >
              <AppText
                variant="body"
                weight={active ? '800' : '600'}
                color={active ? 'accent' : 'primary'}
                style={styles.flexOne}
              >
                {opt.label}
              </AppText>
              {active ? (
                <Ionicons name="checkmark-circle" size={20} color={theme.colors.accent} />
              ) : null}
            </TouchableOpacity>
          );
        })}
      </ModalSheet>

      {/* Sort Dropdown */}
      <ModalSheet
        visible={sortSheetOpen}
        onClose={() => setSortSheetOpen(false)}
        title="Sort Salons"
      >
        {SORT_OPTIONS.map((opt, idx) => {
          const active = opt.key === sortBy;
          return (
            <TouchableOpacity
              key={opt.key}
              onPress={() => {
                setSortBy(opt.key);
                setSortSheetOpen(false);
              }}
              style={[
                styles.sheetRow,
                {
                  borderBottomColor: theme.colors.borderSubtle,
                  borderBottomWidth: idx === SORT_OPTIONS.length - 1 ? 0 : StyleSheet.hairlineWidth
                }
              ]}
            >
              <AppText
                variant="body"
                weight={active ? '800' : '600'}
                color={active ? 'accent' : 'primary'}
                style={styles.flexOne}
              >
                {opt.label}
              </AppText>
              {active ? (
                <Ionicons name="checkmark-circle" size={20} color={theme.colors.accent} />
              ) : null}
            </TouchableOpacity>
          );
        })}
      </ModalSheet>

      {/* District / City Filter Sheet */}
      <ModalSheet
        visible={locationSheetOpen}
        onClose={() => setLocationSheetOpen(false)}
        title="Location Filters"
      >
        <View style={styles.locSheetBody}>
          {districts.length > 0 ? (
            <>
              <AppText variant="caption" weight="700" color="secondary">
                DISTRICT
              </AppText>
              <View style={styles.chipWrap}>
                {['all', ...districts].map(d => (
                  <TouchableOpacity
                    key={d}
                    onPress={() => setDistrictFilter(d)}
                    style={[
                      styles.locChip,
                      {
                        backgroundColor:
                          districtFilter === d ? theme.colors.ink : theme.colors.surfaceMuted
                      }
                    ]}
                  >
                    <AppText
                      variant="micro"
                      weight="700"
                      color={districtFilter === d ? 'onInk' : 'primary'}
                    >
                      {d === 'all' ? 'All' : d}
                    </AppText>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}
          {cities.length > 0 ? (
            <>
              <AppText variant="caption" weight="700" color="secondary" style={{ marginTop: 8 }}>
                CITY
              </AppText>
              <View style={styles.chipWrap}>
                {['all', ...cities].map(c => (
                  <TouchableOpacity
                    key={c}
                    onPress={() => setCityFilter(c)}
                    style={[
                      styles.locChip,
                      {
                        backgroundColor:
                          cityFilter === c ? theme.colors.ink : theme.colors.surfaceMuted
                      }
                    ]}
                  >
                    <AppText
                      variant="micro"
                      weight="700"
                      color={cityFilter === c ? 'onInk' : 'primary'}
                    >
                      {c === 'all' ? 'All' : c}
                    </AppText>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}
        </View>
      </ModalSheet>

      {/* Individual Salon Settlement Details Sheet */}
      <ModalSheet
        visible={!!detailRow}
        onClose={() => setDetailRow(null)}
        title={detailRow?.shop_name || 'Settlement Details'}
        subtitle={detailRow ? `Status: ${mapSettlementStatusMeta(detailRow).label}` : undefined}
        footer={
          detailRow ? (
            <View style={styles.footerRow}>
              <Button
                label="Share Statement"
                variant="outline"
                onPress={() => void handleShareStatement()}
                style={styles.flexOne}
              />
              <Button
                label={tFees('record_settlement', lang)}
                variant="primary"
                disabled={(balance?.balance_paise ?? detailRow.balance_paise) <= 0}
                onPress={handleOpenRecordForm}
                style={styles.flexOne}
              />
            </View>
          ) : undefined
        }
      >
        {detailRow ? (
          <View style={styles.detailBody}>
            <AppText variant="caption" weight="700" color="secondary">
              SALON INFORMATION
            </AppText>
            <DetailRow label="Salon Name" value={detailRow.shop_name} />
            <DetailRow label="Salon ID" value={detailRow.shop_id} />
            <DetailRow label="Owner" value={detailRow.owner_name || 'Shop Owner'} />
            {matchedShop?.phone ? <DetailRow label="Contact" value={matchedShop.phone} /> : null}
            <DetailRow label="Address" value={detailRow.address} />
            <DetailRow
              label="Settlement Frequency"
              value={(balance?.frequency || overview?.frequency || 'weekly').toUpperCase()}
              isLast
            />

            <AppText variant="caption" weight="700" color="secondary" style={{ marginTop: 10 }}>
              FINANCIAL SUMMARY
            </AppText>
            {balanceError ? (
              <AppText variant="caption" color="danger">
                {balanceError}
              </AppText>
            ) : !balance ? (
              <ActivityIndicator
                size="small"
                color={theme.colors.accent}
                style={{ marginVertical: 10 }}
              />
            ) : (
              <>
                <DetailRow
                  label="Eligible Walk-in Bookings"
                  value={String(balance.eligible_count)}
                />
                <DetailRow
                  label="Convenience Fees Collected"
                  value={formatInr(balance.collected_paise)}
                />
                <DetailRow label="Uncollected Fees" value={formatInr(balance.uncollected_paise)} />
                <DetailRow
                  label="Payments Received (Settled)"
                  value={formatInr(balance.settled_paise)}
                />
                <DetailRow
                  label="Adjustments / Reversed"
                  value={formatInr(balance.reversed_paise)}
                />
                <DetailRow label="Refunds" value={formatInr(balance.refunded_paise)} />
                <DetailRow
                  label="Current Outstanding Balance"
                  value={formatInr(balance.balance_paise)}
                />
                <DetailRow label="Next Due Date" value={balance.next_due || '—'} isLast />
              </>
            )}

            {balance && balance.disputes.length > 0 ? (
              <>
                <AppText variant="caption" weight="700" color="secondary" style={{ marginTop: 10 }}>
                  DISPUTES ({balance.disputes.length})
                </AppText>
                {balance.disputes.map(d => (
                  <Card key={d.id} muted padding={10} style={styles.disputeCard}>
                    <View style={styles.cardTopRow}>
                      <AppText
                        variant="caption"
                        weight="700"
                        color="primary"
                        style={styles.flexOne}
                      >
                        {d.reason}
                      </AppText>
                      <StatusPill
                        label={d.status.toUpperCase()}
                        tone={
                          d.status === 'open'
                            ? 'danger'
                            : d.status === 'resolved'
                              ? 'success'
                              : 'neutral'
                        }
                      />
                    </View>
                    {d.status === 'open' ? (
                      <Button
                        label="Review Dispute"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onPress={() => {
                          setDisputeNote('');
                          setDisputeTarget(d);
                        }}
                      />
                    ) : null}
                  </Card>
                ))}
              </>
            ) : null}

            {balance && balance.entries.length > 0 ? (
              <>
                <AppText variant="caption" weight="700" color="secondary" style={{ marginTop: 10 }}>
                  SETTLEMENT &amp; LEDGER HISTORY
                </AppText>
                {balance.entries.slice(0, 20).map((e, idx) => (
                  <View
                    key={e.id || idx}
                    style={[styles.ledgerRow, { borderBottomColor: theme.colors.borderSubtle }]}
                  >
                    <View style={[styles.flexOne, styles.minWidthZero]}>
                      <AppText variant="caption" weight="700" color="primary">
                        {e.kind.toUpperCase()}
                      </AppText>
                      <AppText variant="micro" color="muted">
                        {new Date(e.created_at).toLocaleString('en-IN')}
                      </AppText>
                    </View>
                    <AppText
                      variant="caption"
                      weight="800"
                      color="primary"
                      style={styles.ledgerAmount}
                    >
                      {formatInr(Math.abs(e.amount_paise))}
                    </AppText>
                  </View>
                ))}
              </>
            ) : null}
          </View>
        ) : null}
      </ModalSheet>

      {/* Record Settlement Sheet */}
      <ModalSheet
        visible={recordOpen}
        onClose={() => (submittingRecord ? undefined : setRecordOpen(false))}
        title={tFees('record_settlement', lang)}
        subtitle={
          detailRow
            ? `Outstanding: ${formatInr(balance?.balance_paise ?? detailRow.balance_paise)}`
            : undefined
        }
        footer={
          <View style={styles.footerRow}>
            <Button
              label={recordConfirming ? 'Back' : 'Cancel'}
              variant="outline"
              disabled={submittingRecord}
              onPress={() => (recordConfirming ? setRecordConfirming(false) : setRecordOpen(false))}
              style={styles.flexOne}
            />
            <Button
              label={
                submittingRecord
                  ? 'Saving...'
                  : recordConfirming
                    ? 'Confirm & Record'
                    : 'Review Summary'
              }
              variant="accent"
              disabled={submittingRecord}
              onPress={
                recordConfirming
                  ? () => void handleSubmitSettlement()
                  : handleValidateAndPreviewSettlement
              }
              style={styles.flexOne}
            />
          </View>
        }
      >
        {recordConfirming && detailRow ? (
          <View style={styles.detailBody}>
            <AppText variant="body" weight="700" color="primary">
              Confirm Settlement Receipt
            </AppText>
            <DetailRow label="Salon" value={detailRow.shop_name} />
            <DetailRow
              label="Amount Received"
              value={formatInr(Math.round(Number(recordAmount) * 100))}
            />
            <DetailRow
              label="Payment Method"
              value={recordMethod.replace('_', ' ').toUpperCase()}
            />
            <DetailRow label="Transaction Ref" value={recordRef} />
            <DetailRow label="Payment Date" value={recordDate} isLast={!recordNotes.trim()} />
            {recordNotes.trim() ? (
              <DetailRow label="Notes" value={recordNotes.trim()} isLast />
            ) : null}
          </View>
        ) : (
          <View style={styles.detailBody}>
            <Input
              label="Amount Received (₹) *"
              value={recordAmount}
              onChangeText={setRecordAmount}
              keyboardType="decimal-pad"
              placeholder="200.00"
              errorText={recordErrors.amount}
            />
            <AppText variant="caption" weight="700" color="secondary">
              Payment Method
            </AppText>
            <View style={styles.chipWrap}>
              {(
                [
                  { key: 'upi', label: 'UPI' },
                  { key: 'bank_transfer', label: 'Bank Transfer' },
                  { key: 'cash', label: 'Cash' },
                  { key: 'gateway', label: 'Gateway' }
                ] as const
              ).map(m => (
                <TouchableOpacity
                  key={m.key}
                  onPress={() => setRecordMethod(m.key)}
                  style={[
                    styles.locChip,
                    {
                      backgroundColor:
                        recordMethod === m.key ? theme.colors.ink : theme.colors.surfaceMuted
                    }
                  ]}
                >
                  <AppText
                    variant="micro"
                    weight="700"
                    color={recordMethod === m.key ? 'onInk' : 'primary'}
                  >
                    {m.label}
                  </AppText>
                </TouchableOpacity>
              ))}
            </View>
            <Input
              label="Transaction Reference *"
              value={recordRef}
              onChangeText={setRecordRef}
              placeholder="UTR / UPI Ref No."
              autoCapitalize="characters"
              errorText={recordErrors.reference}
            />
            <Input
              label="Payment Date (YYYY-MM-DD) *"
              value={recordDate}
              onChangeText={setRecordDate}
              placeholder="2026-12-16"
              errorText={recordErrors.paymentDate}
            />
            <Input
              label="Notes (Optional)"
              value={recordNotes}
              onChangeText={setRecordNotes}
              placeholder="Settlement notes..."
              multiline
            />
          </View>
        )}
      </ModalSheet>

      {/* Dispute Management Sheet */}
      <ModalSheet
        visible={!!disputeTarget}
        onClose={() => setDisputeTarget(null)}
        title="Review Dispute"
        subtitle={disputeTarget ? `Dispute ID: ${disputeTarget.id.slice(0, 8)}…` : undefined}
      >
        {disputeTarget ? (
          <View style={styles.detailBody}>
            <DetailRow label="Dispute ID" value={disputeTarget.id} />
            <DetailRow label="Salon" value={detailRow?.shop_name || 'Salon'} />
            <DetailRow label="Status" value={disputeTarget.status.toUpperCase()} />
            <DetailRow label="Reason" value={disputeTarget.reason} isLast />
            <Input
              label="Admin Response / Note"
              value={disputeNote}
              onChangeText={setDisputeNote}
              placeholder="Enter review note..."
              multiline
            />
            <View style={styles.footerRow}>
              <Button
                label="Reject Dispute"
                variant="outline"
                disabled={busy}
                onPress={() => {
                  const id = disputeTarget.id;
                  setDisputeTarget(null);
                  void onDecideDispute(id, 'rejected');
                }}
                style={styles.flexOne}
              />
              <Button
                label="Resolve Dispute"
                variant="accent"
                disabled={busy}
                onPress={() => {
                  const id = disputeTarget.id;
                  setDisputeTarget(null);
                  void onDecideDispute(id, 'resolved');
                }}
                style={styles.flexOne}
              />
            </View>
          </View>
        ) : null}
      </ModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12
  },
  flexOne: {
    flex: 1
  },
  minWidthZero: {
    minWidth: 0
  },
  statusWrap: {
    flexShrink: 0
  },
  flexShrink: {
    flexShrink: 1
  },
  noMargin: {
    marginBottom: 0
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  summaryCard: {
    gap: 2,
    borderRadius: 14
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  controlChip: {
    flex: 1,
    minHeight: 40,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12
  },
  smallChip: {
    flex: 0,
    width: 42,
    paddingHorizontal: 0
  },
  cardsList: {
    gap: 10
  },
  settlementCard: {
    borderRadius: 16,
    gap: 10
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8
  },
  amountsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth
  },
  amountCol: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  viewDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13
  },
  locSheetBody: {
    gap: 8,
    paddingBottom: 8
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  locChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999
  },
  detailBody: {
    gap: 8,
    paddingBottom: 8
  },
  disputeCard: {
    gap: 8
  },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  ledgerAmount: {
    flexShrink: 0,
    paddingLeft: 8,
    paddingRight: 2,
    textAlign: 'right'
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10
  }
});
