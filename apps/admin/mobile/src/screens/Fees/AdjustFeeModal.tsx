import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, ErrorBanner, Input, ModalSheet } from '@quickcut/ui';
import { FeeRecordWithShop } from '../../constants/admin';

interface AdjustFeeModalProps {
  record: FeeRecordWithShop | null;
  amountStr: string;
  note: string;
  error: string | null;
  saving: boolean;
  onChangeAmount: (value: string) => void;
  onChangeNote: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}

export function AdjustFeeModal({
  record,
  amountStr,
  note,
  error,
  saving,
  onChangeAmount,
  onChangeNote,
  onClose,
  onSubmit
}: AdjustFeeModalProps) {
  return (
    <ModalSheet
      visible={!!record}
      onClose={onClose}
      title="Adjust Statement Amount"
      subtitle={record ? `${record.shop?.name || 'Shop'} • ${record.month}` : undefined}
      footer={
        <View style={styles.actions}>
          <Button
            label="Cancel"
            variant="outline"
            onPress={onClose}
            disabled={saving}
            style={styles.flexBtn}
          />
          <Button
            label="Save Adjustment"
            variant="primary"
            loading={saving}
            onPress={onSubmit}
            style={styles.flexBtn}
          />
        </View>
      }
    >
      {error ? <ErrorBanner message={error} style={styles.errorBox} /> : null}

      <Input
        label="New Amount (Rs)"
        value={amountStr}
        onChangeText={onChangeAmount}
        keyboardType="decimal-pad"
        editable={!saving}
      />

      <Input
        label="Admin Note (Required)"
        value={note}
        onChangeText={onChangeNote}
        placeholder="Reason for adjustment"
        editable={!saving}
      />
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  errorBox: {
    marginBottom: 12
  },
  actions: {
    flexDirection: 'row',
    gap: 10
  },
  flexBtn: {
    flex: 1
  }
});
