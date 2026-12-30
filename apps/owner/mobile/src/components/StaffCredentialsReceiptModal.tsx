import React, { useEffect, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, DetailRow, ModalSheet, useTheme, trimlyAlert } from '@quickcut/ui';
import type { IssuedStaffCredentials } from '../hooks/useOwnerApp';

export interface StaffCredentialsReceiptModalProps {
  credentials: IssuedStaffCredentials | null;
  onClose: () => void;
}

export function StaffCredentialsReceiptModal({
  credentials,
  onClose
}: StaffCredentialsReceiptModalProps) {
  const theme = useTheme();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [credentials]);

  if (!credentials) return null;

  const receiptText = [
    `Trimmly Staff Login (${credentials.shopName})`,
    `Name: ${credentials.name}`,
    `Role: ${credentials.role}`,
    `Email: ${credentials.email}`,
    `Temporary Password: ${credentials.password}`,
    `Note: Ask them to change the password after first login.`
  ].join('\n');

  const handleCopy = async () => {
    await Clipboard.setStringAsync(receiptText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    try {
      await Share.share({ message: receiptText });
    } catch {
      trimlyAlert('Share Failed', 'Could not open share dialog.');
    }
  };

  return (
    <ModalSheet
      visible={!!credentials}
      onClose={onClose}
      title="Staff Account Created"
      subtitle="Share these credentials with your barber for the Trimmly Staff App."
      footer={<Button label="Done" variant="primary" fullWidth onPress={onClose} />}
    >
      <View style={styles.container}>
        <View style={styles.checkRow}>
          <Ionicons name="checkmark-circle" size={36} color={theme.colors.status.success.solid} />
        </View>

        <Card>
          <DetailRow label="Barber Name" value={credentials.name} />
          <DetailRow label="Login Email" value={credentials.email} selectable />
          <DetailRow label="Temporary Password" value={credentials.password} selectable />
          <DetailRow
            label="Shop & Role"
            value={`${credentials.shopName} • ${credentials.role.toUpperCase()}`}
            isLast
          />
        </Card>

        <Card
          padding={theme.spacing.sm}
          style={{
            backgroundColor: theme.colors.status.warning.bg,
            borderColor: theme.colors.status.warning.border
          }}
        >
          <View style={styles.noteRow}>
            <Ionicons
              name="shield-checkmark-outline"
              size={16}
              color={theme.colors.status.warning.text}
            />
            <AppText variant="caption" color="warning" style={styles.noteText}>
              Ask them to change the password after first login.
            </AppText>
          </View>
        </Card>

        <View style={styles.actionRow}>
          <Button
            label={copied ? 'Copied' : 'Copy'}
            variant="accent"
            icon={copied ? 'checkmark' : 'copy-outline'}
            onPress={handleCopy}
            style={styles.actionBtn}
          />
          <Button
            label="Share"
            variant="outline"
            icon="share-social-outline"
            onPress={handleShare}
            style={styles.actionBtn}
          />
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14
  },
  checkRow: {
    alignItems: 'center'
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  noteText: {
    flex: 1
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10
  },
  actionBtn: {
    flex: 1
  }
});
