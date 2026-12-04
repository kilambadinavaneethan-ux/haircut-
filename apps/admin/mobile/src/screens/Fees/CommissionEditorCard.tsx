import React, { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AuditLog,
  COMMISSION_CAPS,
  CommissionType,
  PlatformSettings,
  calculateCommission,
  formatCommissionRule
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  Input,
  SectionCard,
  SegmentedControl,
  useTheme
} from '@quickcut/ui';
import { formatShortDateTime } from '../../utils/adminUtils';

interface CommissionEditorCardProps {
  platformSettings: PlatformSettings;
  commissionHistory: AuditLog[];
  onSaveCommission: (
    type: CommissionType,
    value: number,
    reason: string
  ) => Promise<{ success: boolean; settings?: PlatformSettings; message?: string }>;
  onSettingsUpdated: (next: PlatformSettings) => void;
  onRefresh: () => Promise<void>;
}

const COMMISSION_TYPE_OPTIONS = [
  { key: 'flat' as const, label: 'Flat Rs / cut' },
  { key: 'percent' as const, label: '% of price' }
];

export function CommissionEditorCard({
  platformSettings,
  commissionHistory,
  onSaveCommission,
  onSettingsUpdated,
  onRefresh
}: CommissionEditorCardProps) {
  const theme = useTheme();
  const [commType, setCommType] = useState<CommissionType>(platformSettings.commission_type);
  const [valueInput, setValueInput] = useState(String(platformSettings.commission_value));
  const [reasonInput, setReasonInput] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setCommType(platformSettings.commission_type);
    setValueInput(String(platformSettings.commission_value));
  }, [platformSettings.commission_type, platformSettings.commission_value]);

  const numericValue = useMemo(() => {
    const parsed = Number(valueInput);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }, [valueInput]);

  const maxCap = commType === 'flat' ? COMMISSION_CAPS.FLAT_MAX : COMMISSION_CAPS.PERCENT_MAX;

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
            const res = await onSaveCommission(commType, parsed, reasonInput.trim());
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

  return (
    <SectionCard title="Platform commission" style={styles.sectionCard}>
      <Card
        highlighted
        padding={12}
        style={[styles.currentRuleBox, { backgroundColor: theme.colors.accentSoft }]}
      >
        <AppText variant="micro" weight="800" color="ink">
          CURRENT RULE
        </AppText>
        <AppText variant="subheading" weight="800" color="primary" style={styles.ruleText}>
          {formatCommissionRule(platformSettings)}
        </AppText>
        <AppText variant="micro" color="secondary" style={styles.changedMeta}>
          {platformSettings.updated_by_name
            ? `Last changed by ${platformSettings.updated_by_name} on ${formatShortDateTime(
                platformSettings.updated_at
              )}`
            : `Default rate • ${formatShortDateTime(platformSettings.updated_at)}`}
        </AppText>
      </Card>

      <AppText variant="micro" weight="800" color="muted" style={styles.fieldLabel}>
        COMMISSION TYPE
      </AppText>
      <SegmentedControl
        options={COMMISSION_TYPE_OPTIONS}
        value={commType}
        onChange={next => {
          setCommType(next);
          setSaveError(null);
        }}
        style={styles.segmented}
      />

      <Input
        label={`RATE (${commType === 'flat' ? 'Cap: Rs 0–100' : 'Cap: 0–25%'})`}
        value={valueInput}
        onChangeText={txt => {
          setValueInput(txt);
          setSaveMessage(null);
          setSaveError(null);
        }}
        placeholder="5"
        keyboardType="decimal-pad"
        editable={!savingSettings}
      />

      <View
        style={[
          styles.exampleBox,
          {
            backgroundColor: theme.colors.accentSoft,
            borderColor: theme.colors.accentBorder,
            borderRadius: theme.radius.md
          }
        ]}
      >
        <Ionicons name="calculator-outline" size={16} color={theme.colors.ink} />
        <AppText variant="caption" weight="600" color="ink" style={styles.exampleText}>
          A Rs 300 haircut booked in the app → commission Rs {liveExample.commissionAmount}, shop
          keeps Rs {liveExample.shopKeepsAmount}.
        </AppText>
      </View>

      <Input
        label="Reason for change (min 5 characters)"
        value={reasonInput}
        onChangeText={txt => {
          setReasonInput(txt);
          setSaveError(null);
        }}
        placeholder="e.g. Standardize app booking maintenance fee"
        editable={!savingSettings}
      />

      {saveError ? (
        <View
          style={[
            styles.feedbackBox,
            {
              backgroundColor: theme.colors.status.danger.bg,
              borderColor: theme.colors.status.danger.border,
              borderRadius: theme.radius.sm
            }
          ]}
        >
          <AppText variant="caption" weight="700" color="danger">
            {saveError}
          </AppText>
        </View>
      ) : null}

      {saveMessage ? (
        <View
          style={[
            styles.feedbackBox,
            {
              backgroundColor: theme.colors.status.success.bg,
              borderColor: theme.colors.status.success.border,
              borderRadius: theme.radius.sm
            }
          ]}
        >
          <AppText variant="caption" weight="700" color="success">
            {saveMessage}
          </AppText>
        </View>
      ) : null}

      <Button
        label="Save Commission Rate"
        variant="accent"
        size="lg"
        fullWidth
        loading={savingSettings}
        onPress={handleSavePress}
      />

      <AppText variant="micro" color="muted" style={styles.ruleNote}>
        Charged only on app-booked customers who checked in by QR and were served. Walk-ins,
        cancelled and no-shows are free.
      </AppText>

      <View style={[styles.historyDivider, { backgroundColor: theme.colors.borderSubtle }]} />
      <AppText variant="caption" weight="800" color="primary" style={styles.historyHeading}>
        Change history (Last 10)
      </AppText>

      {commissionHistory.length === 0 ? (
        <AppText variant="caption" color="muted">
          No commission rate changes recorded yet.
        </AppText>
      ) : (
        commissionHistory.map(item => {
          const payload = (item.payload || {}) as Record<string, unknown>;
          const oldStr =
            payload.old_type === 'percent'
              ? `${payload.old_value ?? 0}%`
              : `Rs ${payload.old_value ?? 0}`;
          const newStr =
            payload.new_type === 'percent'
              ? `${payload.new_value ?? 0}%`
              : `Rs ${payload.new_value ?? 0}`;
          return (
            <View
              key={item.id}
              style={[styles.historyRow, { borderBottomColor: theme.colors.borderSubtle }]}
            >
              <AppText variant="caption" weight="800" color="ink">
                {oldStr} → {newStr}
              </AppText>
              <AppText variant="micro" color="muted" style={styles.historyMeta}>
                By {String(payload.updated_by_name || 'Admin')} •{' '}
                {formatShortDateTime(item.created_at)}
              </AppText>
              {payload.reason ? (
                <AppText variant="micro" color="secondary" style={styles.historyReason}>
                  Reason: {String(payload.reason)}
                </AppText>
              ) : null}
            </View>
          );
        })
      )}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  sectionCard: {
    marginBottom: 14
  },
  currentRuleBox: {
    marginBottom: 14
  },
  ruleText: {
    marginTop: 2
  },
  changedMeta: {
    marginTop: 4
  },
  fieldLabel: {
    letterSpacing: 0.6,
    marginBottom: 6
  },
  segmented: {
    marginBottom: 14
  },
  exampleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 11,
    borderWidth: 1,
    marginBottom: 14
  },
  exampleText: {
    flex: 1
  },
  feedbackBox: {
    padding: 10,
    borderWidth: 1,
    marginBottom: 10
  },
  ruleNote: {
    marginTop: 8
  },
  historyDivider: {
    height: 1,
    marginVertical: 14
  },
  historyHeading: {
    marginBottom: 8
  },
  historyRow: {
    paddingVertical: 8,
    borderBottomWidth: 1
  },
  historyMeta: {
    marginTop: 2
  },
  historyReason: {
    marginTop: 2
  }
});
