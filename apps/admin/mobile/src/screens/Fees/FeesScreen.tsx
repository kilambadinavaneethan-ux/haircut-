import React, { useState } from 'react';
import { Alert, StyleSheet } from 'react-native';
import {
  AuditLog,
  CommissionSummaryResult,
  CommissionType,
  FeeStatus,
  PlatformSettings
} from '@quickcut/shared';
import { ErrorBanner, Screen, UI_FLOATING_TAB_BAR_HEIGHT } from '@quickcut/ui';
import { FeeRecordWithShop } from '../../constants/admin';
import { AdjustFeeModal } from './AdjustFeeModal';
import { CommissionEditorCard } from './CommissionEditorCard';
import { StatementsSectionCard } from './StatementsSectionCard';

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
  onSaveCommission: (
    type: CommissionType,
    value: number,
    reason: string
  ) => Promise<{ success: boolean; settings?: PlatformSettings; message?: string }>;
  onGenerateStatements: (
    month: string
  ) => Promise<{ success: boolean; generated_count?: number; message?: string }>;
  onAdjustFeeRecord: (params: {
    feeRecordId: string;
    newStatus: FeeStatus;
    adjustedAmount?: number;
    adminNote?: string;
  }) => Promise<{ success: boolean; message?: string }>;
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
  onSettingsUpdated,
  onSaveCommission,
  onGenerateStatements,
  onAdjustFeeRecord
}: FeesScreenProps) {
  const [adjustingRecord, setAdjustingRecord] = useState<FeeRecordWithShop | null>(null);
  const [adjustAmountStr, setAdjustAmountStr] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [savingAdjustment, setSavingAdjustment] = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);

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
      `Set amount to Rs ${parsed.toFixed(2)} for ${adjustingRecord.shop?.name || 'this shop'}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Save Adjustment',
          onPress: async () => {
            setSavingAdjustment(true);
            const res = await onAdjustFeeRecord({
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

  return (
    <>
      <Screen
        scroll
        refreshing={loading}
        onRefresh={() => void onRefresh()}
        bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + bottomInset}
        edges={['left', 'right']}
      >
        {feesError ? (
          <ErrorBanner
            message={feesError}
            onRetry={() => void onRefresh()}
            style={styles.errorBanner}
          />
        ) : null}

        <CommissionEditorCard
          platformSettings={platformSettings}
          commissionHistory={commissionHistory}
          onSaveCommission={onSaveCommission}
          onSettingsUpdated={onSettingsUpdated}
          onRefresh={onRefresh}
        />

        <StatementsSectionCard
          selectedMonth={selectedMonth}
          onChangeMonth={onChangeMonth}
          feeStatements={feeStatements}
          statementSummary={statementSummary}
          loading={loading}
          onGenerateStatements={onGenerateStatements}
          onUpdateStatus={p => onAdjustFeeRecord(p)}
          onOpenAdjustModal={openAdjustModal}
          onRefresh={onRefresh}
        />
      </Screen>

      <AdjustFeeModal
        record={adjustingRecord}
        amountStr={adjustAmountStr}
        note={adjustNote}
        error={adjustError}
        saving={savingAdjustment}
        onChangeAmount={setAdjustAmountStr}
        onChangeNote={setAdjustNote}
        onClose={() => setAdjustingRecord(null)}
        onSubmit={submitAdjustment}
      />
    </>
  );
}

const styles = StyleSheet.create({
  errorBanner: {
    marginBottom: 12
  }
});
