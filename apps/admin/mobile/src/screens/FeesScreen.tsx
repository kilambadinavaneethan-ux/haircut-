import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import {
  AuditLog,
  COMMISSION_CAPS,
  CommissionSummaryResult,
  CommissionType,
  FeeStatus,
  PlatformSettings,
  adjustFeeRecord,
  calculateCommission,
  formatCommissionRule,
  generateFeeStatements,
  updatePlatformSettings
} from '@quickcut/shared';
import { adminTheme } from '../theme';
import { FLOATING_TAB_BAR_HEIGHT } from '../components/FloatingTabBar';
import { SectionCard } from '../components/SectionCard';
import { FeeRecordWithShop } from '../hooks/useAdminData';
import {
  formatMonthLabel,
  formatShortDateTime,
  stepMonthYYYYMM
} from '../utils/adminUtils';

export interface FeesScreenProps {
  platformSettings: PlatformSettings;
  commissionHistory: AuditLog[];
  selectedMonth: string;
  onChangeMonth: (nextMonth: string) => void;
  feeStatements: FeeRecordWithShop[];
  statementSummary: CommissionSummaryResult | null;
  loading: boolean;
  feesError: string | null;
  bottomInset: number;
  onRefresh: () => Promise<void>;
  onSettingsUpdated: (next: PlatformSettings) => void;
}

function getStatementStatusBadge(status: FeeStatus) {
  switch (status) {
    case 'paid':
      return {
        label: 'Paid',
        color: adminTheme.success,
        bg: adminTheme.successBg,
        border: adminTheme.successBorder
      };
    case 'waived':
      return {
        label: 'Waived',
        color: adminTheme.info,
        bg: adminTheme.infoBg,
        border: adminTheme.infoBorder
      };
    case 'disputed':
      return {
        label: 'Disputed',
        color: adminTheme.danger,
        bg: adminTheme.dangerBg,
        border: adminTheme.dangerBorder
      };
    default:
      return {
        label: 'Pending',
        color: adminTheme.warning,
        bg: adminTheme.warningBg,
        border: adminTheme.warningBorder
      };
  }
}

export function FeesScreen({
  platformSettings,
  commissionHistory,
  selectedMonth,
  onChangeMonth,
  feeStatements,
  statementSummary,
  loading,
  feesError,
  bottomInset,
  onRefresh,
  onSettingsUpdated
}: FeesScreenProps) {
  // Commission Editor State
  const [commType, setCommType] = useState<CommissionType>(
    platformSettings.commission_type
  );
  const [valueInput, setValueInput] = useState(
    String(platformSettings.commission_value)
  );
  const [reasonInput, setReasonInput] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Statements Action State
  const [generating, setGenerating] = useState(false);
  const [adjustingRecord, setAdjustingRecord] =
    useState<FeeRecordWithShop | null>(null);
  const [adjustAmountStr, setAdjustAmountStr] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [savingAdjustment, setSavingAdjustment] = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);

  useEffect(() => {
    setCommType(platformSettings.commission_type);
    setValueInput(String(platformSettings.commission_value));
  }, [platformSettings.commission_type, platformSettings.commission_value]);

  const numericValue = useMemo(() => {
    const parsed = Number(valueInput);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }, [valueInput]);

  const maxCap =
    commType === 'flat'
      ? COMMISSION_CAPS.FLAT_MAX
      : COMMISSION_CAPS.PERCENT_MAX;

  const liveExample = useMemo(
    () => calculateCommission(300, commType, numericValue),
    [commType, numericValue]
  );

  const handleSavePress = () => {
    setSaveMessage(null);
    setSaveError(null);

    const parsed = Number(valueInput);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > maxCap) {
      setSaveError(
        commType === 'flat'
          ? `Flat rate must be between Rs 0 and Rs ${COMMISSION_CAPS.FLAT_MAX}.`
          : `Percentage must be between 0% and ${COMMISSION_CAPS.PERCENT_MAX}%.`
      );
      return;
    }

    if (reasonInput.trim().length < 5) {
      setSaveError('Please enter a reason for change (minimum 5 characters).');
      return;
    }

    Alert.alert(
      'Save Platform Commission?',
      'Applies to services completed from now on. Past services and existing statements are not changed. Owners will see the new rate.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Save Rate',
          onPress: async () => {
            setSavingSettings(true);
            const res = await updatePlatformSettings(
              commType,
              parsed,
              reasonInput.trim()
            );
            setSavingSettings(false);
            if (!res.success || !res.settings) {
              setSaveError(res.message || 'Could not update platform settings.');
              return;
            }
            onSettingsUpdated(res.settings);
            setReasonInput('');
            setSaveMessage('Platform commission updated successfully.');
            await onRefresh();
          }
        }
      ]
    );
  };

  const handleGenerateStatements = () => {
    Alert.alert(
      'Generate Monthly Statements?',
      `Calculate pending statements for ${formatMonthLabel(
        selectedMonth
      )} from completed billable services?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Generate',
          onPress: async () => {
            setGenerating(true);
            const res = await generateFeeStatements(selectedMonth);
            setGenerating(false);
            if (!res.success) {
              Alert.alert(
                'Generation Failed',
                res.message || 'Could not generate fee statements.'
              );
              return;
            }
            Alert.alert(
              'Statements Ready',
              `Processed ${res.generated_count ?? 0} shop statement(s) for ${selectedMonth}.`
            );
            await onRefresh();
          }
        }
      ]
    );
  };

  const confirmMarkStatus = (
    record: FeeRecordWithShop,
    nextStatus: 'paid' | 'waived'
  ) => {
    const label = nextStatus === 'paid' ? 'Mark Paid' : 'Waive Fee';
    Alert.alert(
      `${label}?`,
      `${label} for ${record.shop?.name || 'this shop'} (Rs ${Number(
        record.amount
      ).toFixed(2)})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: label,
          onPress: async () => {
            const res = await adjustFeeRecord({
              feeRecordId: record.id,
              newStatus: nextStatus
            });
            if (!res.success) {
              Alert.alert('Error', res.message || 'Could not update statement.');
              return;
            }
            await onRefresh();
          }
        }
      ]
    );
  };

  const openAdjustModal = (record: FeeRecordWithShop) => {
    setAdjustingRecord(record);
    setAdjustAmountStr(String(record.amount));
    setAdjustNote(record.admin_note || '');
    setAdjustError(null);
  };

  const submitAdjustment = () => {
    if (!adjustingRecord) return;
    const parsed = Number(adjustAmountStr);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setAdjustError('Adjusted amount must be 0 or greater.');
      return;
    }
    if (adjustNote.trim().length < 3) {
      setAdjustError('Admin note is required (at least 3 characters).');
      return;
    }

    Alert.alert(
      'Confirm Amount Adjustment',
      `Set amount to Rs ${parsed.toFixed(2)} for ${
        adjustingRecord.shop?.name || 'this shop'
      }?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Save Adjustment',
          onPress: async () => {
            setSavingAdjustment(true);
            const res = await adjustFeeRecord({
              feeRecordId: adjustingRecord.id,
              newStatus: adjustingRecord.status,
              adjustedAmount: parsed,
              adminNote: adjustNote.trim()
            });
            setSavingAdjustment(false);
            if (!res.success) {
              setAdjustError(res.message || 'Could not save adjustment.');
              return;
            }
            setAdjustingRecord(null);
            await onRefresh();
          }
        }
      ]
    );
  };

  const statementTotals = useMemo(() => {
    const total = feeStatements.reduce((s, r) => s + Number(r.amount || 0), 0);
    const collected = feeStatements
      .filter((r) => r.status === 'paid')
      .reduce((s, r) => s + Number(r.amount || 0), 0);
    const pending = feeStatements
      .filter((r) => r.status === 'pending')
      .reduce((s, r) => s + Number(r.amount || 0), 0);
    return {
      total: statementSummary?.total_commission ?? total,
      collected: statementSummary?.collected_amount ?? collected,
      pending: statementSummary?.pending_amount ?? pending
    };
  }, [feeStatements, statementSummary]);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: FLOATING_TAB_BAR_HEIGHT + bottomInset + 24 }
        ]}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void onRefresh()}
            tintColor={adminTheme.accent}
            colors={[adminTheme.accent]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {feesError ? (
          <View style={styles.errorBanner}>
            <Ionicons
              name="alert-circle-outline"
              size={16}
              color={adminTheme.danger}
            />
            <Text style={styles.errorBannerText}>{feesError}</Text>
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={() => void onRefresh()}
            >
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* a. Platform Commission Control Card */}
        <SectionCard title="Platform commission">
          <View style={styles.currentRuleBox}>
            <Text style={styles.currentRuleLabel}>CURRENT RULE</Text>
            <Text style={styles.currentRuleText}>
              {formatCommissionRule(platformSettings)}
            </Text>
            <Text style={styles.lastChangedText}>
              {platformSettings.updated_by_name
                ? `Last changed by ${platformSettings.updated_by_name} on ${formatShortDateTime(
                    platformSettings.updated_at
                  )}`
                : `Default rate • ${formatShortDateTime(
                    platformSettings.updated_at
                  )}`}
            </Text>
          </View>

          <Text style={styles.fieldLabel}>COMMISSION TYPE</Text>
          <View style={styles.segmentedRow}>
            <TouchableOpacity
              style={[
                styles.segBtn,
                commType === 'flat' && styles.segBtnActive
              ]}
              onPress={() => {
                setCommType('flat');
                setSaveError(null);
              }}
            >
              <Text
                style={[
                  styles.segText,
                  commType === 'flat' && styles.segTextActive
                ]}
              >
                Flat Rs per service
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.segBtn,
                commType === 'percent' && styles.segBtnActive
              ]}
              onPress={() => {
                setCommType('percent');
                setSaveError(null);
              }}
            >
              <Text
                style={[
                  styles.segText,
                  commType === 'percent' && styles.segTextActive
                ]}
              >
                % of service price
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.fieldLabel}>
            RATE ({commType === 'flat' ? 'Cap: Rs 0–100' : 'Cap: 0–25%'})
          </Text>
          <TextInput
            style={styles.input}
            value={valueInput}
            onChangeText={(txt) => {
              setValueInput(txt);
              setSaveMessage(null);
              setSaveError(null);
            }}
            placeholder={commType === 'flat' ? '5' : '5'}
            placeholderTextColor={adminTheme.textMuted}
            keyboardType="decimal-pad"
            editable={!savingSettings}
          />

          <View style={styles.exampleBox}>
            <Ionicons
              name="calculator-outline"
              size={15}
              color={adminTheme.accent}
            />
            <Text style={styles.exampleText}>
              A Rs 300 haircut booked in the app → commission Rs{' '}
              {liveExample.commissionAmount}, shop keeps Rs{' '}
              {liveExample.shopKeepsAmount}.
            </Text>
          </View>

          <Text style={styles.fieldLabel}>
            REASON FOR CHANGE (MIN 5 CHARACTERS)
          </Text>
          <TextInput
            style={styles.input}
            value={reasonInput}
            onChangeText={(txt) => {
              setReasonInput(txt);
              setSaveError(null);
            }}
            placeholder="e.g. Standardize app booking maintenance fee"
            placeholderTextColor={adminTheme.textMuted}
            editable={!savingSettings}
          />

          {saveError ? (
            <View style={styles.inlineError}>
              <Text style={styles.inlineErrorText}>{saveError}</Text>
            </View>
          ) : null}

          {saveMessage ? (
            <View style={styles.inlineSuccess}>
              <Text style={styles.inlineSuccessText}>{saveMessage}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.saveBtn, savingSettings && styles.btnDisabled]}
            onPress={handleSavePress}
            disabled={savingSettings}
          >
            {savingSettings ? (
              <ActivityIndicator
                size="small"
                color={adminTheme.accentText}
              />
            ) : (
              <Text style={styles.saveBtnText}>Save Commission Rate</Text>
            )}
          </TouchableOpacity>

          <Text style={styles.ruleNote}>
            Charged only on app-booked customers who checked in by QR and were served. Walk-ins, cancelled and no-shows are free.
          </Text>

          {/* Change History */}
          <View style={styles.historyDivider} />
          <Text style={styles.historyHeading}>Change history (Last 10)</Text>
          {commissionHistory.length === 0 ? (
            <Text style={styles.emptyHistoryText}>
              No commission rate changes recorded yet.
            </Text>
          ) : (
            commissionHistory.map((item) => {
              const p = (item.payload || {}) as Record<string, unknown>;
              const oldStr =
                p.old_type === 'percent'
                  ? `${p.old_value ?? 0}%`
                  : `Rs ${p.old_value ?? 0}`;
              const newStr =
                p.new_type === 'percent'
                  ? `${p.new_value ?? 0}%`
                  : `Rs ${p.new_value ?? 0}`;
              return (
                <View key={item.id} style={styles.historyRow}>
                  <Text style={styles.historyMain}>
                    {oldStr} → {newStr}
                  </Text>
                  <Text style={styles.historyMeta}>
                    By {String(p.updated_by_name || 'Admin')} •{' '}
                    {formatShortDateTime(item.created_at)}
                  </Text>
                  {p.reason ? (
                    <Text style={styles.historyReason}>
                      Reason: {String(p.reason)}
                    </Text>
                  ) : null}
                </View>
              );
            })
          )}
        </SectionCard>

        {/* b. Monthly Statements Card */}
        <SectionCard title="Monthly statements">
          <View style={styles.monthBar}>
            <TouchableOpacity
              style={styles.monthStepBtn}
              onPress={() => onChangeMonth(stepMonthYYYYMM(selectedMonth, -1))}
            >
              <Ionicons
                name="chevron-back"
                size={16}
                color={adminTheme.textPrimary}
              />
            </TouchableOpacity>

            <View style={styles.monthCenter}>
              <Text style={styles.monthLabel}>
                {formatMonthLabel(selectedMonth)}
              </Text>
              <Text style={styles.monthCode}>{selectedMonth}</Text>
            </View>

            <TouchableOpacity
              style={styles.monthStepBtn}
              onPress={() => onChangeMonth(stepMonthYYYYMM(selectedMonth, 1))}
            >
              <Ionicons
                name="chevron-forward"
                size={16}
                color={adminTheme.textPrimary}
              />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.generateBtn, generating && styles.btnDisabled]}
            onPress={handleGenerateStatements}
            disabled={generating}
          >
            {generating ? (
              <ActivityIndicator
                size="small"
                color={adminTheme.accentText}
              />
            ) : (
              <>
                <Ionicons
                  name="document-text-outline"
                  size={16}
                  color={adminTheme.accentText}
                />
                <Text style={styles.generateBtnText}>
                  Generate statements
                </Text>
              </>
            )}
          </TouchableOpacity>

          {/* Summary Totals */}
          <View style={styles.totalsRow}>
            <View style={styles.totalCell}>
              <Text style={styles.totalLabel}>Commission</Text>
              <Text style={styles.totalValGold}>
                Rs {Number(statementTotals.total).toFixed(2)}
              </Text>
            </View>
            <View style={styles.totalCell}>
              <Text style={styles.totalLabel}>Collected</Text>
              <Text style={styles.totalValGreen}>
                Rs {Number(statementTotals.collected).toFixed(2)}
              </Text>
            </View>
            <View style={styles.totalCell}>
              <Text style={styles.totalLabel}>Pending</Text>
              <Text style={styles.totalValWarn}>
                Rs {Number(statementTotals.pending).toFixed(2)}
              </Text>
            </View>
          </View>

          {loading ? (
            <ActivityIndicator
              size="small"
              color={adminTheme.accent}
              style={styles.loader}
            />
          ) : feeStatements.length === 0 ? (
            <View style={styles.emptyStatements}>
              <Text style={styles.emptyStatementsTitle}>
                No statements for {formatMonthLabel(selectedMonth)}
              </Text>
              <Text style={styles.emptyStatementsSub}>
                Tap &ldquo;Generate statements&rdquo; to aggregate billable services for this month.
              </Text>
            </View>
          ) : (
            feeStatements.map((rec) => {
              const badge = getStatementStatusBadge(rec.status);
              return (
                <View key={rec.id} style={styles.statementCard}>
                  <View style={styles.statementTop}>
                    <View style={styles.statementInfo}>
                      <Text style={styles.statementShop} numberOfLines={1}>
                        {rec.shop?.name || `Shop ${rec.shop_id.slice(0, 8)}`}
                      </Text>
                      <Text style={styles.statementMeta}>
                        {rec.billable_count} billable service
                        {rec.billable_count === 1 ? '' : 's'}
                      </Text>
                      {rec.admin_note ? (
                        <Text style={styles.statementNote}>
                          Note: {rec.admin_note}
                        </Text>
                      ) : null}
                    </View>

                    <View style={styles.statementRight}>
                      <Text style={styles.statementAmount}>
                        Rs {Number(rec.amount).toFixed(2)}
                      </Text>
                      <View
                        style={[
                          styles.statusBadge,
                          {
                            backgroundColor: badge.bg,
                            borderColor: badge.border
                          }
                        ]}
                      >
                        <Text
                          style={[styles.statusText, { color: badge.color }]}
                        >
                          {badge.label}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.statementActions}>
                    {rec.status !== 'paid' ? (
                      <TouchableOpacity
                        style={styles.stmtActionGreen}
                        onPress={() => confirmMarkStatus(rec, 'paid')}
                      >
                        <Text style={styles.stmtActionGreenText}>Mark paid</Text>
                      </TouchableOpacity>
                    ) : null}

                    {rec.status !== 'waived' ? (
                      <TouchableOpacity
                        style={styles.stmtActionBlue}
                        onPress={() => confirmMarkStatus(rec, 'waived')}
                      >
                        <Text style={styles.stmtActionBlueText}>Waive</Text>
                      </TouchableOpacity>
                    ) : null}

                    <TouchableOpacity
                      style={styles.stmtActionGold}
                      onPress={() => openAdjustModal(rec)}
                    >
                      <Text style={styles.stmtActionGoldText}>
                        Adjust amount
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </SectionCard>
      </ScrollView>

      {/* Adjust Amount Modal */}
      <Modal
        visible={!!adjustingRecord}
        transparent
        animationType="fade"
        onRequestClose={() => setAdjustingRecord(null)}
      >
        <View style={styles.modalOverlay}>
          {adjustingRecord ? (
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Adjust Statement Amount</Text>
              <Text style={styles.modalSub}>
                {adjustingRecord.shop?.name || 'Shop'} • {adjustingRecord.month}
              </Text>

              {adjustError ? (
                <View style={styles.inlineError}>
                  <Text style={styles.inlineErrorText}>{adjustError}</Text>
                </View>
              ) : null}

              <Text style={styles.fieldLabel}>NEW AMOUNT (RS)</Text>
              <TextInput
                style={styles.input}
                value={adjustAmountStr}
                onChangeText={setAdjustAmountStr}
                keyboardType="decimal-pad"
                editable={!savingAdjustment}
              />

              <Text style={styles.fieldLabel}>ADMIN NOTE (REQUIRED)</Text>
              <TextInput
                style={styles.input}
                value={adjustNote}
                onChangeText={setAdjustNote}
                placeholder="Reason for adjustment"
                placeholderTextColor={adminTheme.textMuted}
                editable={!savingAdjustment}
              />

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => setAdjustingRecord(null)}
                  disabled={savingAdjustment}
                >
                  <Text style={styles.cancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.modalSaveBtn}
                  onPress={submitAdjustment}
                  disabled={savingAdjustment}
                >
                  {savingAdjustment ? (
                    <ActivityIndicator
                      size="small"
                      color={adminTheme.accentText}
                    />
                  ) : (
                    <Text style={styles.modalSaveText}>Save Adjustment</Text>
                  )}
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
  currentRuleBox: {
    backgroundColor: adminTheme.background,
    borderRadius: adminTheme.radii.md,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder,
    padding: 12,
    marginBottom: 12
  },
  currentRuleLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: adminTheme.accent,
    letterSpacing: 0.6
  },
  currentRuleText: {
    fontSize: 18,
    fontWeight: '800',
    color: adminTheme.textPrimary,
    marginTop: 2
  },
  lastChangedText: {
    fontSize: 11,
    color: adminTheme.textMuted,
    marginTop: 4
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: adminTheme.textMuted,
    letterSpacing: 0.6,
    marginBottom: 5
  },
  segmentedRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12
  },
  segBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.background,
    borderWidth: 1,
    borderColor: adminTheme.border,
    alignItems: 'center'
  },
  segBtnActive: {
    backgroundColor: adminTheme.accent,
    borderColor: adminTheme.accent
  },
  segText: {
    fontSize: 12,
    fontWeight: '700',
    color: adminTheme.textSecondary
  },
  segTextActive: {
    color: adminTheme.accentText,
    fontWeight: '800'
  },
  input: {
    backgroundColor: adminTheme.background,
    borderWidth: 1,
    borderColor: adminTheme.borderStrong,
    borderRadius: adminTheme.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: adminTheme.textPrimary,
    marginBottom: 10
  },
  exampleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.accentSoft,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder,
    marginBottom: 12
  },
  exampleText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: adminTheme.textPrimary,
    lineHeight: 17
  },
  inlineError: {
    padding: 9,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.dangerBg,
    borderWidth: 1,
    borderColor: adminTheme.dangerBorder,
    marginBottom: 10
  },
  inlineErrorText: {
    fontSize: 12,
    fontWeight: '600',
    color: adminTheme.danger
  },
  inlineSuccess: {
    padding: 9,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.successBg,
    borderWidth: 1,
    borderColor: adminTheme.successBorder,
    marginBottom: 10
  },
  inlineSuccessText: {
    fontSize: 12,
    fontWeight: '700',
    color: adminTheme.success
  },
  saveBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.accent
  },
  btnDisabled: {
    opacity: 0.55
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: adminTheme.accentText
  },
  ruleNote: {
    fontSize: 11,
    color: adminTheme.textSecondary,
    lineHeight: 16,
    marginTop: 10
  },
  historyDivider: {
    height: 1,
    backgroundColor: adminTheme.borderSubtle,
    marginVertical: 14
  },
  historyHeading: {
    fontSize: 12,
    fontWeight: '800',
    color: adminTheme.textSecondary,
    marginBottom: 8
  },
  emptyHistoryText: {
    fontSize: 12,
    color: adminTheme.textMuted
  },
  historyRow: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: adminTheme.borderSubtle
  },
  historyMain: {
    fontSize: 13,
    fontWeight: '800',
    color: adminTheme.accent
  },
  historyMeta: {
    fontSize: 11,
    color: adminTheme.textMuted,
    marginTop: 2
  },
  historyReason: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    marginTop: 2
  },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: adminTheme.background,
    borderWidth: 1,
    borderColor: adminTheme.border,
    borderRadius: adminTheme.radii.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10
  },
  monthStepBtn: {
    width: 34,
    height: 34,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.surface2,
    alignItems: 'center',
    justifyContent: 'center'
  },
  monthCenter: {
    alignItems: 'center'
  },
  monthLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  monthCode: {
    fontSize: 11,
    color: adminTheme.textMuted
  },
  generateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.accent,
    marginBottom: 12
  },
  generateBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: adminTheme.accentText
  },
  totalsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12
  },
  totalCell: {
    flex: 1,
    backgroundColor: adminTheme.background,
    borderWidth: 1,
    borderColor: adminTheme.borderSubtle,
    borderRadius: adminTheme.radii.sm,
    padding: 9
  },
  totalLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: adminTheme.textMuted
  },
  totalValGold: {
    fontSize: 14,
    fontWeight: '800',
    color: adminTheme.accent,
    marginTop: 2
  },
  totalValGreen: {
    fontSize: 14,
    fontWeight: '800',
    color: adminTheme.success,
    marginTop: 2
  },
  totalValWarn: {
    fontSize: 14,
    fontWeight: '800',
    color: adminTheme.warning,
    marginTop: 2
  },
  loader: {
    marginVertical: 14
  },
  emptyStatements: {
    paddingVertical: 18,
    alignItems: 'center',
    gap: 4
  },
  emptyStatementsTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: adminTheme.textPrimary
  },
  emptyStatementsSub: {
    fontSize: 12,
    color: adminTheme.textMuted,
    textAlign: 'center'
  },
  statementCard: {
    backgroundColor: adminTheme.background,
    borderWidth: 1,
    borderColor: adminTheme.border,
    borderRadius: adminTheme.radii.md,
    padding: 12,
    marginBottom: 10
  },
  statementTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10
  },
  statementInfo: {
    flex: 1,
    minWidth: 0
  },
  statementShop: {
    fontSize: 14,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  statementMeta: {
    fontSize: 11,
    color: adminTheme.textSecondary,
    marginTop: 2
  },
  statementNote: {
    fontSize: 11,
    color: adminTheme.textMuted,
    marginTop: 3
  },
  statementRight: {
    alignItems: 'flex-end',
    gap: 4
  },
  statementAmount: {
    fontSize: 15,
    fontWeight: '800',
    color: adminTheme.accent
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: adminTheme.radii.pill,
    borderWidth: 1
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800'
  },
  statementActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: adminTheme.borderSubtle
  },
  stmtActionGreen: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.successBg,
    borderWidth: 1,
    borderColor: adminTheme.successBorder
  },
  stmtActionGreenText: {
    fontSize: 11,
    fontWeight: '700',
    color: adminTheme.success
  },
  stmtActionBlue: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.infoBg,
    borderWidth: 1,
    borderColor: adminTheme.infoBorder
  },
  stmtActionBlueText: {
    fontSize: 11,
    fontWeight: '700',
    color: adminTheme.info
  },
  stmtActionGold: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: adminTheme.radii.sm,
    backgroundColor: adminTheme.accentSoft,
    borderWidth: 1,
    borderColor: adminTheme.accentBorder
  },
  stmtActionGoldText: {
    fontSize: 11,
    fontWeight: '700',
    color: adminTheme.accent
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'center',
    padding: 18
  },
  modalCard: {
    backgroundColor: adminTheme.surface,
    borderRadius: adminTheme.radii.xl,
    borderWidth: 1,
    borderColor: adminTheme.borderStrong,
    padding: 18
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: adminTheme.textPrimary
  },
  modalSub: {
    fontSize: 12,
    color: adminTheme.textSecondary,
    marginTop: 2,
    marginBottom: 12
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6
  },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.surface2,
    borderWidth: 1,
    borderColor: adminTheme.border
  },
  cancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: adminTheme.textSecondary
  },
  modalSaveBtn: {
    flex: 1.4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: adminTheme.radii.md,
    backgroundColor: adminTheme.accent
  },
  modalSaveText: {
    fontSize: 13,
    fontWeight: '800',
    color: adminTheme.accentText
  }
});
