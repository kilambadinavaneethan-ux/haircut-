import React from 'react';
import type { IoniconName } from '../theme/tokens';
import { TrimlyConfirmDialog } from './popups/TrimlyDialog';
import { getActivePopupBridge, trimlyAlert } from './popups/TrimlyPopupProvider';

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  icon?: IoniconName;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
}

/**
 * Routes confirmation prompts through TrimlyPopupProvider when mounted
 * (upgrading all 21 call sites to the premium TrimlyConfirmDialog).
 * Falls back cleanly to native Alert only if invoked outside a provider.
 */
export function showConfirmDialog({
  title,
  message,
  icon,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel
}: ConfirmDialogOptions): void {
  const bridge = getActivePopupBridge();
  if (bridge) {
    bridge.confirm({
      title,
      message,
      icon,
      confirmLabel,
      cancelLabel,
      destructive,
      onConfirm,
      onCancel
    });
    return;
  }

  trimlyAlert(title, message, [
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
  icon,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
  onClose
}: ConfirmDialogProps) {
  return (
    <TrimlyConfirmDialog
      visible={visible}
      title={title}
      message={message}
      icon={icon}
      confirmLabel={confirmLabel}
      cancelLabel={cancelLabel}
      destructive={destructive}
      loading={loading}
      onConfirm={onConfirm}
      onCancel={onCancel}
      onClose={onClose}
    />
  );
}
