import React from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { AppText } from './AppText';
import { Button } from './Button';
import { ModalSheet } from './ModalSheet';

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
}

export function showConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel
}: ConfirmDialogOptions): void {
  Alert.alert(title, message, [
    { text: cancelLabel, style: 'cancel', onPress: onCancel },
    {
      text: confirmLabel,
      style: destructive ? 'destructive' : 'default',
      onPress: () => {
        void onConfirm();
      }
    }
  ]);
}

export interface ConfirmDialogProps extends ConfirmDialogOptions {
  visible: boolean;
  loading?: boolean;
  onClose: () => void;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
  onClose
}: ConfirmDialogProps) {
  const handleCancel = () => {
    onCancel?.();
    onClose();
  };

  return (
    <ModalSheet visible={visible} onClose={handleCancel} title={title}>
      <AppText variant="body" color="secondary" style={styles.message}>
        {message}
      </AppText>
      <View style={styles.actions}>
        <Button
          label={cancelLabel}
          variant="outline"
          onPress={handleCancel}
          disabled={loading}
          style={styles.flexBtn}
        />
        <Button
          label={confirmLabel}
          variant={destructive ? 'danger' : 'primary'}
          loading={loading}
          onPress={() => {
            void onConfirm();
          }}
          style={styles.flexBtn}
        />
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  message: {
    marginBottom: 18
  },
  actions: {
    flexDirection: 'row',
    gap: 10
  },
  flexBtn: {
    flex: 1
  }
});
