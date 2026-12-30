import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert, type AlertButton, type AlertOptions } from 'react-native';
import type { IoniconName } from '../../theme/tokens';
import {
  TrimlyAlertDialog,
  TrimlyConfirmDialog,
  TrimlyErrorDialog,
  TrimlyInfoDialog,
  TrimlyLoadingDialog,
  TrimlySuccessDialog,
  TrimlyWarningDialog
} from './TrimlyDialog';
import { TrimlyToast, type ToastItem, type ToastTone } from './TrimlyToast';

export interface ActiveDialogRequest {
  id: string;
  kind: 'confirm' | 'success' | 'error' | 'warning' | 'info' | 'alert';
  title: string;
  message: string;
  icon?: IoniconName;
  confirmLabel?: string;
  cancelLabel?: string;
  secondaryLabel?: string;
  referenceId?: string;
  destructive?: boolean;
  buttons?: readonly AlertButton[];
  cancelable?: boolean;
  onDismiss?: () => void;
  onConfirm?: () => void | Promise<void>;
  onCancel?: () => void;
}

export interface PopupServiceApi {
  alert: (title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) => void;
  confirm: (opts: Omit<ActiveDialogRequest, 'id' | 'kind'>) => void;
  success: (
    title: string,
    message: string,
    opts?: { buttonLabel?: string; onAction?: () => void }
  ) => void;
  error: (
    title: string,
    message: string,
    opts?: { buttonLabel?: string; referenceId?: string; onRetry?: () => void }
  ) => void;
  warning: (
    title: string,
    message: string,
    opts?: { buttonLabel?: string; onAction?: () => void }
  ) => void;
  info: (
    title: string,
    message: string,
    opts?: { buttonLabel?: string; onAction?: () => void }
  ) => void;
  toast: (
    message: string,
    tone?: ToastTone,
    opts?: { actionLabel?: string; onAction?: () => void; position?: 'top' | 'bottom' }
  ) => void;
  showLoading: (message?: string) => void;
  hideLoading: () => void;
}

let activeBridge: PopupServiceApi | null = null;

/**
 * Imperative popup bridge usable from hooks, services, and `showConfirmDialog()`.
 * Never monkey-patches React Native `Alert`.
 */
export function getActivePopupBridge(): PopupServiceApi | null {
  return activeBridge;
}

/**
 * Drop-in Trimmly-themed replacement for `Alert.alert(title, message, buttons, options)`.
 * Renders inside `TrimlyPopupProvider` when mounted; falls back to native `Alert.alert`
 * only if called outside a provider (e.g. headless utility or test).
 * Does NOT monkey-patch React Native `Alert`.
 */
export function trimlyAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[],
  options?: AlertOptions
): void {
  if (activeBridge) {
    activeBridge.alert(title, message, buttons, options);
    return;
  }
  Alert.alert(title, message, buttons, options);
}

export const trimlyPopup: PopupServiceApi = {
  alert: (title, message, buttons, options) => trimlyAlert(title, message, buttons, options),
  confirm: opts => activeBridge?.confirm(opts),
  success: (title, message, opts) => activeBridge?.success(title, message, opts),
  error: (title, message, opts) => activeBridge?.error(title, message, opts),
  warning: (title, message, opts) => activeBridge?.warning(title, message, opts),
  info: (title, message, opts) => activeBridge?.info(title, message, opts),
  toast: (message, tone, opts) => activeBridge?.toast(message, tone, opts),
  showLoading: message => activeBridge?.showLoading(message),
  hideLoading: () => activeBridge?.hideLoading()
};

const PopupContext = createContext<PopupServiceApi | null>(null);

export function useTrimlyPopup(): PopupServiceApi {
  const ctx = useContext(PopupContext);
  if (!ctx) return trimlyPopup;
  return ctx;
}

export function TrimlyPopupProvider({ children }: { children: React.ReactNode }) {
  const [dialogQueue, setDialogQueue] = useState<ActiveDialogRequest[]>([]);
  const [toastQueue, setToastQueue] = useState<ToastItem[]>([]);
  const [loadingMsg, setLoadingMsg] = useState<string | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const seqRef = useRef(0);
  const lastToastRef = useRef<{ msg: string; ts: number }>({ msg: '', ts: 0 });

  const enqueueDialog = useCallback((req: Omit<ActiveDialogRequest, 'id'>) => {
    const id = `dlg_${++seqRef.current}`;
    setDialogQueue(prev => [...prev, { ...req, id }]);
  }, []);

  const popDialog = useCallback(() => {
    setConfirmBusy(false);
    setDialogQueue(prev => prev.slice(1));
  }, []);

  const api: PopupServiceApi = React.useMemo(
    () => ({
      alert: (title, message, buttons, options) =>
        enqueueDialog({
          kind: 'alert',
          title,
          message: message || '',
          buttons,
          cancelable: options?.cancelable ?? true,
          onDismiss: options?.onDismiss
        }),
      confirm: opts => enqueueDialog({ kind: 'confirm', ...opts }),
      success: (title, message, opts) =>
        enqueueDialog({
          kind: 'success',
          title,
          message,
          confirmLabel: opts?.buttonLabel || 'Done',
          onConfirm: opts?.onAction
        }),
      error: (title, message, opts) =>
        enqueueDialog({
          kind: 'error',
          title,
          message,
          confirmLabel: opts?.buttonLabel || 'Try Again',
          referenceId: opts?.referenceId,
          onConfirm: opts?.onRetry
        }),
      warning: (title, message, opts) =>
        enqueueDialog({
          kind: 'warning',
          title,
          message,
          confirmLabel: opts?.buttonLabel || 'Understood',
          onConfirm: opts?.onAction
        }),
      info: (title, message, opts) =>
        enqueueDialog({
          kind: 'info',
          title,
          message,
          confirmLabel: opts?.buttonLabel || 'OK',
          onConfirm: opts?.onAction
        }),
      toast: (message, tone = 'success', opts) => {
        const now = Date.now();
        // Prevent duplicate toast spam within 1.5s
        if (lastToastRef.current.msg === message && now - lastToastRef.current.ts < 1500) {
          return;
        }
        lastToastRef.current = { msg: message, ts: now };
        const id = `tst_${++seqRef.current}`;
        setToastQueue(prev => [
          ...prev.slice(-3),
          {
            id,
            tone,
            message,
            actionLabel: opts?.actionLabel,
            onAction: opts?.onAction,
            position: opts?.position
          }
        ]);
      },
      showLoading: (message = 'Please wait...') => setLoadingMsg(message),
      hideLoading: () => setLoadingMsg(null)
    }),
    [enqueueDialog]
  );

  useEffect(() => {
    activeBridge = api;
    return () => {
      if (activeBridge === api) activeBridge = null;
    };
  }, [api]);

  const currentDialog = dialogQueue[0] ?? null;
  const currentToast = toastQueue[0] ?? null;

  return (
    <PopupContext.Provider value={api}>
      {children}

      {currentDialog?.kind === 'alert' ? (
        <TrimlyAlertDialog
          visible
          title={currentDialog.title}
          message={currentDialog.message || undefined}
          buttons={currentDialog.buttons}
          cancelable={currentDialog.cancelable}
          onDismiss={currentDialog.onDismiss}
          onClose={popDialog}
        />
      ) : null}

      {currentDialog?.kind === 'confirm' ? (
        <TrimlyConfirmDialog
          visible
          title={currentDialog.title}
          message={currentDialog.message}
          icon={currentDialog.icon}
          confirmLabel={currentDialog.confirmLabel}
          cancelLabel={currentDialog.cancelLabel}
          destructive={currentDialog.destructive}
          loading={confirmBusy}
          onCancel={currentDialog.onCancel}
          onClose={popDialog}
          onConfirm={async () => {
            setConfirmBusy(true);
            try {
              await currentDialog.onConfirm?.();
            } finally {
              popDialog();
            }
          }}
        />
      ) : null}

      {currentDialog?.kind === 'success' ? (
        <TrimlySuccessDialog
          visible
          title={currentDialog.title}
          message={currentDialog.message}
          buttonLabel={currentDialog.confirmLabel}
          onAction={() => void currentDialog.onConfirm?.()}
          onClose={popDialog}
        />
      ) : null}

      {currentDialog?.kind === 'error' ? (
        <TrimlyErrorDialog
          visible
          title={currentDialog.title}
          message={currentDialog.message}
          buttonLabel={currentDialog.confirmLabel}
          referenceId={currentDialog.referenceId}
          onAction={currentDialog.onConfirm ? () => void currentDialog.onConfirm?.() : undefined}
          onClose={popDialog}
        />
      ) : null}

      {currentDialog?.kind === 'warning' ? (
        <TrimlyWarningDialog
          visible
          title={currentDialog.title}
          message={currentDialog.message}
          buttonLabel={currentDialog.confirmLabel}
          onAction={() => void currentDialog.onConfirm?.()}
          onClose={popDialog}
        />
      ) : null}

      {currentDialog?.kind === 'info' ? (
        <TrimlyInfoDialog
          visible
          title={currentDialog.title}
          message={currentDialog.message}
          buttonLabel={currentDialog.confirmLabel}
          onAction={() => void currentDialog.onConfirm?.()}
          onClose={popDialog}
        />
      ) : null}

      <TrimlyLoadingDialog visible={loadingMsg !== null} message={loadingMsg || 'Please wait...'} />

      <TrimlyToast toast={currentToast} onDismiss={() => setToastQueue(prev => prev.slice(1))} />
    </PopupContext.Provider>
  );
}
