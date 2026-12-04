import React, { useState } from 'react';
import { Alert, Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { AppText, Button, DetailRow, ModalSheet } from '@quickcut/ui';
import { ProvisionedAccountReceipt } from '../../constants/admin';

interface ProvisionReceiptModalProps {
  receipt: ProvisionedAccountReceipt | null;
  onClose: () => void;
}

export function ProvisionReceiptModal({ receipt, onClose }: ProvisionReceiptModalProps) {
  const [copiedReceipt, setCopiedReceipt] = useState(false);

  const receiptMessage = receipt
    ? [
        `QuickCut Account Credentials`,
        `Name: ${receipt.name}`,
        `Role: ${receipt.role.toUpperCase()}`,
        `Email: ${receipt.email}`,
        `Temporary Password: ${receipt.password}`,
        `Ask them to change the password after first login.`
      ].join('\n')
    : '';

  return (
    <ModalSheet
      visible={!!receipt}
      onClose={onClose}
      title="Account Provisioned"
      subtitle="Share these credentials securely with the user."
      footer={<Button label="Done" variant="outline" fullWidth onPress={onClose} />}
    >
      {receipt ? (
        <>
          <DetailRow
            label="Account Holder"
            value={`${receipt.name} (${receipt.role.toUpperCase()})`}
          />
          <DetailRow label="Login Email" value={receipt.email} selectable />
          <DetailRow label="Temporary Password" value={receipt.password} selectable isLast />

          <AppText variant="caption" color="muted" style={styles.note}>
            Ask them to change the password after first login.
          </AppText>

          <View style={styles.actions}>
            <Button
              label={copiedReceipt ? 'Copied' : 'Copy'}
              icon={copiedReceipt ? 'checkmark' : 'copy-outline'}
              variant="primary"
              onPress={async () => {
                await Clipboard.setStringAsync(receiptMessage);
                setCopiedReceipt(true);
                setTimeout(() => setCopiedReceipt(false), 2000);
              }}
              style={styles.flexBtn}
            />
            <Button
              label="Share"
              icon="share-outline"
              variant="accent"
              onPress={async () => {
                try {
                  await Share.share({ message: receiptMessage });
                } catch {
                  Alert.alert('Share Failed', 'Could not open share dialog.');
                }
              }}
              style={styles.flexBtn}
            />
          </View>
        </>
      ) : null}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  note: {
    marginTop: 8,
    marginBottom: 14
  },
  actions: {
    flexDirection: 'row',
    gap: 10
  },
  flexBtn: {
    flex: 1
  }
});
