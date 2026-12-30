import React, { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { AppText, Button, DetailRow, ModalSheet, trimlyAlert } from '@quickcut/ui';
import { ProvisionedAccountReceipt } from '../../constants/admin';

interface ProvisionReceiptModalProps {
  receipt: ProvisionedAccountReceipt | null;
  onClose: () => void;
  onViewAccount?: (receipt: ProvisionedAccountReceipt) => void;
}

export function ProvisionReceiptModal({
  receipt,
  onClose,
  onViewAccount
}: ProvisionReceiptModalProps) {
  const [copiedReceipt, setCopiedReceipt] = useState(false);

  const genderLabel =
    receipt?.gender === 'male'
      ? 'Male'
      : receipt?.gender === 'female'
        ? 'Female'
        : 'Unspecified';

  const receiptMessage = receipt
    ? [
        `Trimmly Account Credentials`,
        `Name: ${receipt.name}`,
        receipt.accountCode ? `Trimmly ID: ${receipt.accountCode}` : '',
        `Role: ${receipt.role.toUpperCase()}`,
        `Gender: ${genderLabel}`,
        `Email: ${receipt.email}`,
        receipt.shopName ? `Assigned Salon: ${receipt.shopName}` : '',
        `Temporary Password: ${receipt.password}`,
        `Ask them to change the password after first login.`
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  return (
    <ModalSheet
      visible={!!receipt}
      onClose={onClose}
      title="Account Created Successfully"
      subtitle="Share these temporary credentials securely."
      footer={
        <View style={styles.actions}>
          <Button
            label="Done"
            variant="outline"
            onPress={onClose}
            style={styles.flexBtn}
          />
          {receipt && onViewAccount ? (
            <Button
              label="View Account"
              variant="primary"
              onPress={() => {
                onClose();
                onViewAccount(receipt);
              }}
              style={styles.flexBtn}
            />
          ) : null}
        </View>
      }
    >
      {receipt ? (
        <>
          <DetailRow label="Full Name" value={receipt.name} />
          {receipt.accountCode ? <DetailRow label="Trimmly ID" value={receipt.accountCode} /> : null}
          <DetailRow label="Account Type" value={receipt.role.toUpperCase()} />
          <DetailRow label="Gender" value={genderLabel} />
          <DetailRow label="Email" value={receipt.email} selectable />
          {receipt.shopName ? <DetailRow label="Assigned Salon" value={receipt.shopName} /> : null}
          <DetailRow label="Temporary Password" value={receipt.password} selectable isLast />

          <AppText variant="caption" color="muted" style={styles.note}>
            User will be prompted to change this temporary password on first login.
          </AppText>

          <View style={styles.actions}>
            <Button
              label={copiedReceipt ? 'Copied' : 'Copy'}
              icon={copiedReceipt ? 'checkmark' : 'copy-outline'}
              variant="outline"
              size="sm"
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
              size="sm"
              onPress={async () => {
                try {
                  await Share.share({ message: receiptMessage });
                } catch {
                  trimlyAlert('Share Failed', 'Could not open share dialog.');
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
