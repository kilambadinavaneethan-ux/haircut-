import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type Language } from '@quickcut/shared';
import {
  AppText,
  Button,
  DetailRow,
  Input,
  ModalSheet,
  SectionCard,
  StatusPill,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import type { FeeSettingHistoryEntry, PaymentBackendHealth, Policy } from '../../../../governance';
import { tFees } from './feesUtils';

interface FeesSettingsTabProps {
  lang: Language;
  online: string;
  walkin: string;
  onlineFeeEnabled: boolean;
  walkinFeeEnabled: boolean;
  frequency: string;
  feesEnabled: boolean;
  valid: boolean;
  busy: boolean;
  message: string;
  confirmation: string;
  backendHealth: PaymentBackendHealth;
  feeHistory: FeeSettingHistoryEntry[];
  policy: Policy | null;
  opsBusy: boolean;
  opsNotice: string;
  recoveryDays: number;
  onChangeOnline: (val: string) => void;
  onChangeWalkin: (val: string) => void;
  onToggleOnlineEnabled: (next: boolean) => void;
  onToggleWalkinEnabled: (next: boolean) => void;
  onChangeFrequency: (next: string) => void;
  onProbeBackend: () => Promise<PaymentBackendHealth>;
  onSaveSettings: () => Promise<void>;
  onSaveOpsPolicy: (input: {
    onlinePaise: number;
    walkinPaise: number;
    frequency: string;
    feesEnabled: boolean;
    maintenanceMode: boolean;
    minAppVersion: string;
    settlementDueDays: number;
    recoveryDays: number;
  }) => Promise<void>;
}

export function FeesSettingsTab({
  lang,
  online,
  walkin,
  onlineFeeEnabled,
  walkinFeeEnabled,
  frequency,
  valid,
  busy,
  message,
  confirmation,
  backendHealth,
  feeHistory,
  policy,
  opsBusy,
  opsNotice,
  recoveryDays,
  onChangeOnline,
  onChangeWalkin,
  onToggleOnlineEnabled,
  onToggleWalkinEnabled,
  onChangeFrequency,
  onProbeBackend,
  onSaveSettings,
  onSaveOpsPolicy
}: FeesSettingsTabProps) {
  const theme = useTheme();
  const [freqSheetOpen, setFreqSheetOpen] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLimit, setHistoryLimit] = useState(15);
  const [checkingConn, setCheckingConn] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  const onlinePaise = Math.round(Number(online || '0') * 100);
  const walkinPaise = Math.round(Number(walkin || '0') * 100);
  const effectiveOnline = onlineFeeEnabled ? onlinePaise : 0;
  const effectiveWalkin = walkinFeeEnabled ? walkinPaise : 0;

  const isMaintenance = Boolean(policy?.maintenance_mode);
  const razorpayReady = backendHealth.deployed && backendHealth.razorpayConfigured;

  const paymentModeMeta = useMemo(() => {
    if (isMaintenance) {
      return { label: 'Maintenance Mode', tone: 'danger' as const };
    }
    if (!onlineFeeEnabled && !walkinFeeEnabled) {
      return { label: 'Free Mode (₹0)', tone: 'neutral' as const };
    }
    if (backendHealth.testModeKeys) {
      return { label: 'Razorpay Test Mode', tone: 'warning' as const };
    }
    if (razorpayReady) {
      return { label: 'Live Payment Mode', tone: 'success' as const };
    }
    return { label: 'Walk-in / Free Mode', tone: 'warning' as const };
  }, [
    backendHealth.testModeKeys,
    isMaintenance,
    onlineFeeEnabled,
    razorpayReady,
    walkinFeeEnabled
  ]);

  const hasUnsavedChanges = useMemo(() => {
    if (!policy) return true;
    const savedOnline = policy.configured_online_paise ?? policy.online_paise ?? 0;
    const savedWalkin = policy.configured_walkin_paise ?? policy.walkin_paise ?? 0;
    const savedOnlineOn = policy.online_fee_enabled ?? false;
    const savedWalkinOn = policy.walkin_fee_enabled ?? false;
    const savedFreq = policy.frequency || 'weekly';
    return (
      onlinePaise !== savedOnline ||
      walkinPaise !== savedWalkin ||
      onlineFeeEnabled !== savedOnlineOn ||
      walkinFeeEnabled !== savedWalkinOn ||
      frequency !== savedFreq
    );
  }, [frequency, onlineFeeEnabled, onlinePaise, policy, walkinFeeEnabled, walkinPaise]);

  const handleCheckConnection = async () => {
    if (checkingConn) return;
    setCheckingConn(true);
    try {
      await onProbeBackend();
      setLastCheckedAt(
        new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
      );
    } finally {
      setCheckingConn(false);
    }
  };

  const checklistItems: Array<{ label: string; status: string; ok: boolean | null }> = [
    {
      label: 'Razorpay account created',
      status: razorpayReady ? 'Verified' : 'Incomplete',
      ok: razorpayReady ? true : false
    },
    {
      label: 'Test credentials configured',
      status: !backendHealth.checked
        ? 'Not checked'
        : backendHealth.razorpayConfigured
          ? 'Configured'
          : 'Not configured',
      ok: !backendHealth.checked ? null : backendHealth.razorpayConfigured
    },
    {
      label: 'Payment Edge Functions deployed',
      status: !backendHealth.checked
        ? 'Not checked'
        : backendHealth.deployed
          ? 'Deployed'
          : 'Not deployed',
      ok: !backendHealth.checked ? null : backendHealth.deployed
    },
    {
      label: 'Required secrets configured',
      status: !backendHealth.checked
        ? 'Not checked'
        : backendHealth.razorpayConfigured
          ? 'Verified'
          : 'Missing',
      ok: !backendHealth.checked ? null : backendHealth.razorpayConfigured
    },
    {
      label: 'Payment verification working',
      status: razorpayReady ? 'Ready' : 'Unknown',
      ok: razorpayReady ? true : null
    },
    {
      label: 'Webhook verification working',
      status: razorpayReady ? 'Ready' : 'Unknown',
      ok: razorpayReady ? true : null
    },
    {
      label: 'Test payment completed',
      status: 'Not checked',
      ok: null
    }
  ];

  return (
    <View style={styles.container}>
      {/* SECTION A — PAYMENT SYSTEM STATUS */}
      <SectionCard
        title="Payment System Status"
        rightAction={
          <TouchableOpacity
            onPress={() => void handleCheckConnection()}
            disabled={checkingConn}
            accessibilityRole="button"
            accessibilityLabel="Check Connection"
            style={styles.checkBtn}
          >
            {checkingConn ? (
              <ActivityIndicator size="small" color={theme.colors.accent} />
            ) : (
              <>
                <Ionicons name="refresh" size={14} color={theme.colors.accent} />
                <AppText variant="micro" weight="700" color="accent">
                  Check Connection
                </AppText>
              </>
            )}
          </TouchableOpacity>
        }
      >
        <View style={styles.statusHeaderRow}>
          <StatusPill label={paymentModeMeta.label} tone={paymentModeMeta.tone} />
          {lastCheckedAt ? (
            <AppText variant="micro" color="muted">
              Checked {lastCheckedAt}
            </AppText>
          ) : null}
        </View>

        <DetailRow
          label="Razorpay Availability"
          value={
            !backendHealth.checked
              ? 'Not checked'
              : razorpayReady
                ? backendHealth.testModeKeys
                  ? 'Test Mode Ready'
                  : 'Connected'
                : 'Unavailable'
          }
        />
        <DetailRow
          label="Backend Connection"
          value={
            !backendHealth.checked
              ? 'Unknown'
              : backendHealth.deployed
                ? 'Connected'
                : 'Setup Incomplete'
          }
          isLast
        />

        {backendHealth.checked && !razorpayReady ? (
          <View
            style={[
              styles.warnBox,
              {
                backgroundColor: theme.colors.status.warning.bg,
                borderColor: theme.colors.status.warning.border
              }
            ]}
          >
            <Ionicons
              name="information-circle-outline"
              size={16}
              color={theme.colors.status.warning.solid}
            />
            <AppText variant="caption" color="warning" style={styles.flexOne}>
              Razorpay setup incomplete. Online payment collection is currently unavailable.
            </AppText>
          </View>
        ) : null}

        <TouchableOpacity
          onPress={() => setChecklistOpen(prev => !prev)}
          style={styles.collapseToggle}
        >
          <AppText variant="caption" weight="700" color="accent">
            Razorpay Setup Checklist
          </AppText>
          <Ionicons
            name={checklistOpen ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={theme.colors.accent}
          />
        </TouchableOpacity>

        {checklistOpen ? (
          <View style={styles.checklistWrap}>
            {checklistItems.map(item => (
              <View key={item.label} style={styles.checklistRow}>
                <Ionicons
                  name={
                    item.ok === true
                      ? 'checkmark-circle'
                      : item.ok === false
                        ? 'close-circle'
                        : 'ellipse-outline'
                  }
                  size={16}
                  color={
                    item.ok === true
                      ? theme.colors.status.success.solid
                      : item.ok === false
                        ? theme.colors.status.danger.solid
                        : theme.colors.textMuted
                  }
                />
                <AppText variant="micro" color="primary" style={styles.flexOne}>
                  {item.label}
                </AppText>
                <AppText variant="micro" weight="700" color="secondary">
                  {item.status}
                </AppText>
              </View>
            ))}
          </View>
        ) : null}
      </SectionCard>

      {/* SECTION B — ONLINE BOOKING FEE */}
      <SectionCard title="Online Booking Fee">
        <View style={styles.switchRow}>
          <View style={styles.flexOne}>
            <AppText variant="body" weight="700" color="primary">
              Online convenience fee
            </AppText>
            <AppText variant="micro" color="secondary">
              Customers pay Trimmly directly when booking online.
            </AppText>
          </View>
          <Switch
            value={onlineFeeEnabled}
            onValueChange={onToggleOnlineEnabled}
            trackColor={{ false: theme.colors.borderStrong, true: theme.colors.accent }}
          />
        </View>
        <Input
          label="Fee per booking (₹)"
          value={online}
          onChangeText={onChangeOnline}
          keyboardType="decimal-pad"
          editable={onlineFeeEnabled}
          placeholder="5"
        />
        <AppText variant="micro" color="muted">
          Configured fee ₹{(onlinePaise / 100).toFixed(0)} · Effective customer fee ₹
          {(effectiveOnline / 100).toFixed(0)}
          {!onlineFeeEnabled ? ' (Collection disabled)' : ''}
        </AppText>
      </SectionCard>

      {/* SECTION C — WALK-IN CUSTOMER FEE */}
      <SectionCard title="Walk-in Customer Fee">
        <View style={styles.switchRow}>
          <View style={styles.flexOne}>
            <AppText variant="body" weight="700" color="primary">
              Walk-in convenience fee
            </AppText>
            <AppText variant="micro" color="secondary">
              The salon collects the customer convenience fee and transfers collected fees to
              Trimmly.
            </AppText>
          </View>
          <Switch
            value={walkinFeeEnabled}
            onValueChange={onToggleWalkinEnabled}
            trackColor={{ false: theme.colors.borderStrong, true: theme.colors.accent }}
          />
        </View>
        <Input
          label="Fee per booking (₹)"
          value={walkin}
          onChangeText={onChangeWalkin}
          keyboardType="decimal-pad"
          editable={walkinFeeEnabled}
          placeholder="5"
        />
        <AppText variant="micro" color="muted">
          Configured fee ₹{(walkinPaise / 100).toFixed(0)} · Effective customer fee ₹
          {(effectiveWalkin / 100).toFixed(0)}
          {!walkinFeeEnabled ? ' (Collection disabled)' : ''}
        </AppText>
      </SectionCard>

      {/* SECTION D — SETTLEMENT FREQUENCY */}
      <SectionCard title="Settlement Frequency">
        <TouchableOpacity
          onPress={() => setFreqSheetOpen(true)}
          style={[
            styles.dropdown,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.borderStrong }
          ]}
        >
          <AppText variant="body" weight="700" color="primary" style={styles.flexOne}>
            {frequency.charAt(0).toUpperCase() + frequency.slice(1)}
          </AppText>
          <Ionicons name="chevron-down" size={16} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      </SectionCard>

      {/* SECTION E — SAVE CHANGES */}
      {message ? (
        <AppText variant="caption" weight="600" color="accent">
          {message}
        </AppText>
      ) : null}
      {opsNotice ? (
        <AppText variant="caption" weight="600" color="secondary">
          {opsNotice}
        </AppText>
      ) : null}

      <Button
        label={busy ? 'Saving...' : tFees('save_changes', lang)}
        variant="primary"
        disabled={!valid || busy || !hasUnsavedChanges}
        onPress={() =>
          trimlyAlert('Confirm Fee Settings Change', confirmation, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Save', onPress: () => void onSaveSettings() }
          ])
        }
        fullWidth
      />

      {/* COLLAPSED ADVANCED SETTINGS */}
      <SectionCard
        title="Advanced Settings"
        rightAction={
          <TouchableOpacity onPress={() => setAdvancedOpen(prev => !prev)} hitSlop={8}>
            <Ionicons
              name={advancedOpen ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={theme.colors.textSecondary}
            />
          </TouchableOpacity>
        }
      >
        {!advancedOpen ? (
          <AppText variant="caption" color="muted">
            Test mode reset, maintenance mode &amp; change history
          </AppText>
        ) : (
          <View style={styles.advancedList}>
            <Button
              label="Reset to ₹0 Test Mode"
              variant="outline"
              size="sm"
              disabled={busy}
              onPress={() =>
                trimlyAlert(
                  'Reset to ₹0 Test Mode?',
                  'This disables online and walk-in convenience fee collection for new bookings while preserving existing balances.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Reset',
                      onPress: () => {
                        onToggleOnlineEnabled(false);
                        onToggleWalkinEnabled(false);
                        onChangeOnline('0');
                        onChangeWalkin('0');
                      }
                    }
                  ]
                )
              }
            />
            <Button
              label={isMaintenance ? 'Disable Maintenance Mode' : 'Enable Maintenance Mode'}
              variant={isMaintenance ? 'accent' : 'outline'}
              size="sm"
              disabled={opsBusy}
              onPress={() =>
                trimlyAlert(
                  isMaintenance ? 'Disable Maintenance Mode?' : 'Enable Maintenance Mode?',
                  isMaintenance
                    ? 'Customer bookings will resume normally.'
                    : 'Customers will see a maintenance notice and new bookings will pause. Historical financial records remain preserved.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Confirm',
                      onPress: () =>
                        void onSaveOpsPolicy({
                          onlinePaise: policy?.configured_online_paise ?? 0,
                          walkinPaise: policy?.configured_walkin_paise ?? 0,
                          frequency: policy?.frequency || 'weekly',
                          feesEnabled: policy?.fees_enabled ?? false,
                          maintenanceMode: !isMaintenance,
                          minAppVersion: policy?.min_app_version || '1.0.0',
                          settlementDueDays: policy?.settlement_due_days ?? 7,
                          recoveryDays
                        })
                    }
                  ]
                )
              }
            />
            <Button
              label={`Settings Change History (${feeHistory.length})`}
              variant="outline"
              size="sm"
              onPress={() => setHistoryOpen(true)}
            />
          </View>
        )}
      </SectionCard>

      {/* Frequency Dropdown */}
      <ModalSheet
        visible={freqSheetOpen}
        onClose={() => setFreqSheetOpen(false)}
        title="Settlement Frequency"
      >
        {(['daily', 'weekly', 'monthly'] as const).map((f, idx) => {
          const active = frequency === f;
          return (
            <TouchableOpacity
              key={f}
              onPress={() => {
                onChangeFrequency(f);
                setFreqSheetOpen(false);
              }}
              style={[
                styles.sheetRow,
                {
                  borderBottomColor: theme.colors.borderSubtle,
                  borderBottomWidth: idx === 2 ? 0 : StyleSheet.hairlineWidth
                }
              ]}
            >
              <AppText
                variant="body"
                weight={active ? '800' : '600'}
                color={active ? 'accent' : 'primary'}
                style={styles.flexOne}
              >
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </AppText>
              {active ? (
                <Ionicons name="checkmark-circle" size={20} color={theme.colors.accent} />
              ) : null}
            </TouchableOpacity>
          );
        })}
      </ModalSheet>

      {/* Settings Change History Timeline Sheet */}
      <ModalSheet
        visible={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="Settings Change History"
        subtitle={`${feeHistory.length} recorded changes`}
      >
        {feeHistory.length === 0 ? (
          <AppText
            variant="caption"
            color="secondary"
            align="center"
            style={{ paddingVertical: 14 }}
          >
            No configuration changes recorded yet.
          </AppText>
        ) : (
          <View style={styles.timeline}>
            {feeHistory.slice(0, historyLimit).map((entry, idx) => {
              const prevPol = (entry.payload?.previous ?? {}) as {
                online_paise?: number;
                walkin_paise?: number;
                frequency?: string;
              };
              const nextPol = (entry.payload?.next ?? entry.payload ?? {}) as {
                online_paise?: number;
                walkin_paise?: number;
                frequency?: string;
                reason?: string;
              };
              const prevOnline =
                prevPol.online_paise != null ? `₹${prevPol.online_paise / 100}` : '—';
              const nextOnline =
                nextPol.online_paise != null ? `₹${nextPol.online_paise / 100}` : '—';
              const prevWalkin =
                prevPol.walkin_paise != null ? `₹${prevPol.walkin_paise / 100}` : '—';
              const nextWalkin =
                nextPol.walkin_paise != null ? `₹${nextPol.walkin_paise / 100}` : '—';

              return (
                <View
                  key={entry.id}
                  style={[
                    styles.timelineItem,
                    {
                      borderBottomColor: theme.colors.borderSubtle,
                      borderBottomWidth:
                        idx === Math.min(historyLimit, feeHistory.length) - 1
                          ? 0
                          : StyleSheet.hairlineWidth
                    }
                  ]}
                >
                  <AppText variant="caption" weight="800" color="primary">
                    Online: {prevOnline} → {nextOnline} · Walk-in: {prevWalkin} → {nextWalkin}
                  </AppText>
                  <AppText variant="micro" color="secondary">
                    Changed by {entry.actor_name || 'Platform Administrator'}
                  </AppText>
                  <AppText variant="micro" color="muted">
                    {new Date(entry.created_at).toLocaleString('en-IN')}
                  </AppText>
                  {nextPol.reason ? (
                    <AppText variant="micro" color="secondary">
                      Reason: {nextPol.reason}
                    </AppText>
                  ) : null}
                </View>
              );
            })}
            {feeHistory.length > historyLimit ? (
              <Button
                label="Load older history"
                variant="outline"
                size="sm"
                onPress={() => setHistoryLimit(prev => prev + 15)}
              />
            ) : null}
          </View>
        )}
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
  checkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  statusHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4
  },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 8
  },
  collapseToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    marginTop: 4
  },
  checklistWrap: {
    gap: 6,
    marginTop: 8
  },
  checklistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 6
  },
  dropdown: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12
  },
  advancedList: {
    gap: 8
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13
  },
  timeline: {
    gap: 8
  },
  timelineItem: {
    paddingVertical: 8,
    gap: 2
  }
});
