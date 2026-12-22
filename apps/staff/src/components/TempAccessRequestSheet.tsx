import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import {
  TEMP_ACCESS_REASON_OPTIONS,
  type TempAccessReason
} from '@quickcut/shared';
import { AppText, Button, FilterChips, ModalSheet, useTheme, trimlyAlert } from '@quickcut/ui';
import { submitTempAccessRequest } from '../services/staffAttendanceService';

interface TempAccessRequestSheetProps {
  visible: boolean;
  shopId: string;
  shopName: string;
  approxDistanceM?: number | null;
  onClose: () => void;
  onSubmitted: () => void;
}

const DURATION_OPTIONS = [
  { key: '15', label: '15 min' },
  { key: '30', label: '30 min' },
  { key: '60', label: '1 hour' }
] as const;

export function TempAccessRequestSheet({
  visible,
  shopId,
  shopName,
  approxDistanceM,
  onClose,
  onSubmitted
}: TempAccessRequestSheetProps) {
  const theme = useTheme();
  const [reason, setReason] = useState<TempAccessReason>('gps_unavailable');
  const [duration, setDuration] = useState<number>(30);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (submitting) return;
    setSubmitting(true);
    const res = await submitTempAccessRequest({
      shopId,
      reasonCategory: reason,
      details,
      approxDistanceM: approxDistanceM ?? null,
      requestedMinutes: duration
    });
    setSubmitting(false);
    if (!res.success) {
      trimlyAlert('Request Failed', res.message);
      return;
    }
    trimlyAlert('Request Sent', res.message);
    setDetails('');
    onSubmitted();
    onClose();
  };

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title="Request Owner Approval"
      subtitle={`Temporary operational access for ${shopName}`}
    >
      <View style={styles.stack}>
        <View style={styles.field}>
          <AppText variant="caption" weight="700" color="secondary">
            Reason
          </AppText>
          <FilterChips
            scrollable
            options={TEMP_ACCESS_REASON_OPTIONS.map(o => ({ key: o.key, label: o.label }))}
            value={reason}
            onChange={v => setReason(v as TempAccessReason)}
          />
        </View>

        <View style={styles.field}>
          <AppText variant="caption" weight="700" color="secondary">
            Requested Duration
          </AppText>
          <FilterChips
            scrollable
            options={DURATION_OPTIONS.map(o => ({ key: o.key, label: o.label }))}
            value={String(duration)}
            onChange={v => setDuration(Number(v) || 30)}
          />
        </View>

        <View style={styles.field}>
          <AppText variant="caption" weight="700" color="secondary">
            Details (optional)
          </AppText>
          <TextInput
            value={details}
            onChangeText={setDetails}
            placeholder="Briefly explain why GPS verification failed..."
            placeholderTextColor={theme.colors.textMuted}
            multiline
            maxLength={350}
            style={[
              styles.input,
              {
                borderColor: theme.colors.border,
                color: theme.colors.text,
                backgroundColor: theme.colors.surface
              }
            ]}
          />
        </View>

        <View style={styles.row}>
          <Button label="Cancel" variant="outline" onPress={onClose} disabled={submitting} />
          <Button
            label="Send Request"
            variant="primary"
            loading={submitting}
            onPress={() => void handleSubmit()}
            style={{ flex: 1 }}
          />
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  field: { gap: 6 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    minHeight: 74,
    textAlignVertical: 'top',
    fontSize: 14
  },
  row: { flexDirection: 'row', gap: 10 }
});
