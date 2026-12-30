import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  type AlertButton,
  Animated,
  Easing,
  Modal,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { POPUP_THEME } from '@quickcut/shared';
import { useTheme } from '../../theme';
import { AppText } from '../AppText';
import { Button } from '../Button';
import { TrimlyLogo } from '../TrimlyLogo';
import type { IoniconName } from '../../theme/tokens';

export type TrimlyDialogTone = 'neutral' | 'success' | 'error' | 'warning' | 'info' | 'destructive';

export interface TrimlyDialogProps {
  visible: boolean;
  onClose?: () => void;
  dismissable?: boolean;
  children: React.ReactNode;
}

export function TrimlyDialog({
  visible,
  onClose,
  dismissable = true,
  children
}: TrimlyDialogProps) {
  const theme = useTheme();
  const pal = POPUP_THEME[theme.mode];
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.96)).current;
  const [rendered, setRendered] = useState(visible);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled()
      .then(v => setReduceMotion(Boolean(v)))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      if (reduceMotion) {
        opacity.setValue(1);
        scale.setValue(1);
        return;
      }
      opacity.setValue(0);
      scale.setValue(0.96);
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: POPUP_THEME.animation.openMs,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.spring(scale, {
          toValue: 1,
          friction: 9,
          tension: 120,
          useNativeDriver: true
        })
      ]).start();
    } else if (rendered) {
      if (reduceMotion) {
        setRendered(false);
        return;
      }
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 0,
          duration: POPUP_THEME.animation.closeMs,
          useNativeDriver: true
        }),
        Animated.timing(scale, {
          toValue: 0.96,
          duration: POPUP_THEME.animation.closeMs,
          useNativeDriver: true
        })
      ]).start(() => setRendered(false));
    }
  }, [opacity, reduceMotion, rendered, scale, visible]);

  if (!rendered) return null;

  return (
    <Modal
      visible={rendered}
      transparent
      animationType="none"
      onRequestClose={() => {
        if (dismissable) onClose?.();
      }}
    >
      <Animated.View style={[styles.backdrop, { backgroundColor: pal.overlay, opacity }]}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          accessibilityRole="button"
          accessibilityLabel="Dismiss dialog"
          onPress={() => {
            if (dismissable) onClose?.();
          }}
        />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.card,
            {
              backgroundColor: pal.surface,
              borderColor: pal.border,
              borderRadius: POPUP_THEME.animation.dialogRadius,
              opacity,
              transform: [{ scale }]
            },
            theme.shadows.lg
          ]}
        >
          {children}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

function ToneIconBadge({
  tone,
  icon,
  animateCheck = false
}: {
  tone: TrimlyDialogTone;
  icon?: IoniconName;
  animateCheck?: boolean;
}) {
  const theme = useTheme();
  const pal = POPUP_THEME[theme.mode];
  const popScale = useRef(new Animated.Value(animateCheck ? 0.6 : 1)).current;

  useEffect(() => {
    if (!animateCheck) return;
    Animated.spring(popScale, {
      toValue: 1,
      friction: 6,
      tension: 140,
      useNativeDriver: true
    }).start();
  }, [animateCheck, popScale]);

  const colors =
    tone === 'success'
      ? pal.success
      : tone === 'error' || tone === 'destructive'
        ? pal.error
        : tone === 'warning'
          ? pal.warning
          : tone === 'info'
            ? pal.info
            : { solid: pal.primary, bg: pal.secondarySurface, border: pal.border };

  const defaultIcon: IoniconName =
    tone === 'success'
      ? 'checkmark-circle-outline'
      : tone === 'error' || tone === 'destructive'
        ? 'alert-circle-outline'
        : tone === 'warning'
          ? 'warning-outline'
          : tone === 'info'
            ? 'information-circle-outline'
            : 'help-circle-outline';

  return (
    <Animated.View
      style={[
        styles.iconCircle,
        {
          backgroundColor: colors.bg,
          borderColor: colors.border,
          transform: [{ scale: popScale }]
        }
      ]}
    >
      <Ionicons name={icon || defaultIcon} size={30} color={colors.solid} />
    </Animated.View>
  );
}

export interface TrimlyConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  icon?: IoniconName;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
  onClose: () => void;
}

export function TrimlyConfirmDialog({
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
}: TrimlyConfirmDialogProps) {
  const submittingRef = useRef(false);
  useEffect(() => {
    if (!visible) submittingRef.current = false;
  }, [visible]);

  const handleConfirm = async () => {
    if (loading || submittingRef.current) return;
    submittingRef.current = true;
    try {
      await onConfirm();
    } finally {
      submittingRef.current = false;
    }
  };

  const handleCancel = () => {
    if (loading) return;
    onCancel?.();
    onClose();
  };

  return (
    <TrimlyDialog visible={visible} onClose={handleCancel} dismissable={!loading}>
      <View style={styles.content}>
        <ToneIconBadge tone={destructive ? 'destructive' : 'neutral'} icon={icon} />
        <AppText variant="heading" weight="800" align="center" color="primary">
          {title}
        </AppText>
        <AppText variant="body" color="secondary" align="center" style={styles.message}>
          {message}
        </AppText>
        <View style={styles.buttonRow}>
          <Button
            label={cancelLabel}
            variant="outline"
            disabled={loading}
            onPress={handleCancel}
            style={styles.flexBtn}
          />
          <Button
            label={confirmLabel}
            variant={destructive ? 'danger' : 'primary'}
            loading={loading}
            onPress={() => void handleConfirm()}
            style={styles.flexBtn}
          />
        </View>
      </View>
    </TrimlyDialog>
  );
}

export interface TrimlySimpleDialogProps {
  visible: boolean;
  title: string;
  message: string;
  buttonLabel?: string;
  secondaryLabel?: string;
  referenceId?: string;
  icon?: IoniconName;
  onAction?: () => void;
  onClose: () => void;
}

export function TrimlySuccessDialog({
  visible,
  title,
  message,
  buttonLabel = 'Done',
  secondaryLabel,
  icon,
  onAction,
  onClose
}: TrimlySimpleDialogProps) {
  return (
    <TrimlyDialog visible={visible} onClose={onClose}>
      <View style={styles.content}>
        <ToneIconBadge tone="success" icon={icon || 'checkmark'} animateCheck />
        <AppText variant="heading" weight="800" align="center" color="primary">
          {title}
        </AppText>
        <AppText variant="body" color="secondary" align="center" style={styles.message}>
          {message}
        </AppText>
        <View style={styles.buttonCol}>
          <Button
            label={buttonLabel}
            variant="primary"
            fullWidth
            onPress={() => {
              onAction?.();
              onClose();
            }}
          />
          {secondaryLabel ? (
            <Button label={secondaryLabel} variant="ghost" fullWidth onPress={onClose} />
          ) : null}
        </View>
      </View>
    </TrimlyDialog>
  );
}

export function TrimlyErrorDialog({
  visible,
  title,
  message,
  buttonLabel = 'Try Again',
  secondaryLabel = 'Close',
  referenceId,
  icon,
  onAction,
  onClose
}: TrimlySimpleDialogProps) {
  return (
    <TrimlyDialog visible={visible} onClose={onClose}>
      <View style={styles.content}>
        <ToneIconBadge tone="error" icon={icon} />
        <AppText variant="heading" weight="800" align="center" color="primary">
          {title}
        </AppText>
        <AppText variant="body" color="secondary" align="center" style={styles.message}>
          {message}
        </AppText>
        {referenceId ? (
          <AppText variant="micro" color="muted" align="center">
            Ref: {referenceId}
          </AppText>
        ) : null}
        <View style={styles.buttonCol}>
          {onAction ? (
            <Button
              label={buttonLabel}
              variant="primary"
              fullWidth
              onPress={() => {
                onAction();
                onClose();
              }}
            />
          ) : null}
          <Button label={secondaryLabel} variant="outline" fullWidth onPress={onClose} />
        </View>
      </View>
    </TrimlyDialog>
  );
}

export function TrimlyWarningDialog({
  visible,
  title,
  message,
  buttonLabel = 'Understood',
  secondaryLabel,
  icon,
  onAction,
  onClose
}: TrimlySimpleDialogProps) {
  return (
    <TrimlyDialog visible={visible} onClose={onClose}>
      <View style={styles.content}>
        <ToneIconBadge tone="warning" icon={icon} />
        <AppText variant="heading" weight="800" align="center" color="primary">
          {title}
        </AppText>
        <AppText variant="body" color="secondary" align="center" style={styles.message}>
          {message}
        </AppText>
        <View style={styles.buttonCol}>
          <Button
            label={buttonLabel}
            variant="primary"
            fullWidth
            onPress={() => {
              onAction?.();
              onClose();
            }}
          />
          {secondaryLabel ? (
            <Button label={secondaryLabel} variant="outline" fullWidth onPress={onClose} />
          ) : null}
        </View>
      </View>
    </TrimlyDialog>
  );
}

export function TrimlyInfoDialog({
  visible,
  title,
  message,
  buttonLabel = 'OK',
  icon,
  onAction,
  onClose
}: TrimlySimpleDialogProps) {
  return (
    <TrimlyDialog visible={visible} onClose={onClose}>
      <View style={styles.content}>
        <ToneIconBadge tone="info" icon={icon} />
        <AppText variant="heading" weight="800" align="center" color="primary">
          {title}
        </AppText>
        <AppText variant="body" color="secondary" align="center" style={styles.message}>
          {message}
        </AppText>
        <Button
          label={buttonLabel}
          variant="primary"
          fullWidth
          onPress={() => {
            onAction?.();
            onClose();
          }}
        />
      </View>
    </TrimlyDialog>
  );
}

export interface TrimlyLoadingDialogProps {
  visible: boolean;
  message?: string;
}

export function TrimlyLoadingDialog({
  visible,
  message = 'Please wait...'
}: TrimlyLoadingDialogProps) {
  const theme = useTheme();
  const pal = POPUP_THEME[theme.mode];
  return (
    <TrimlyDialog visible={visible} dismissable={false}>
      <View style={styles.content}>
        <TrimlyLogo variant="transparent" size={52} accessibilityLabel="Trimmly" />
        <ActivityIndicator size="large" color={pal.gold} />
        <AppText variant="body" weight="700" color="primary" align="center">
          {message}
        </AppText>
      </View>
    </TrimlyDialog>
  );
}

function inferAlertTone(title: string, buttons: readonly AlertButton[]): TrimlyDialogTone {
  if (buttons.some(b => b.style === 'destructive')) return 'destructive';
  const t = title.toLowerCase();
  if (/error|fail|unable|invalid|denied|oops|blocked|mismatch|wrong|cannot|could not/.test(t)) {
    return 'error';
  }
  if (
    /warning|attention|outside|expired|unsaved|offline|disabled|required|caution|missing|limit/.test(
      t
    )
  ) {
    return 'warning';
  }
  if (
    /success|saved|updated|completed|sent|copied|removed|deleted|verified|approved|created|reset|submitted|joined|booked|restored|published/.test(
      t
    )
  ) {
    return 'success';
  }
  return 'info';
}

export interface TrimlyAlertDialogProps {
  visible: boolean;
  title: string;
  message?: string;
  buttons?: readonly AlertButton[];
  cancelable?: boolean;
  onDismiss?: () => void;
  onClose: () => void;
}

export function TrimlyAlertDialog({
  visible,
  title,
  message,
  buttons,
  cancelable = true,
  onDismiss,
  onClose
}: TrimlyAlertDialogProps) {
  const closingRef = useRef(false);
  useEffect(() => {
    if (visible) closingRef.current = false;
  }, [visible]);

  const resolvedButtons: readonly AlertButton[] =
    buttons && buttons.length > 0 ? buttons : [{ text: 'OK', style: 'default' }];

  const tone = inferAlertTone(title, resolvedButtons);

  const handlePress = (btn?: AlertButton) => {
    if (closingRef.current) return;
    closingRef.current = true;
    onClose();
    if (btn?.onPress) {
      btn.onPress();
    }
  };

  const handleDismiss = () => {
    if (!cancelable || closingRef.current) return;
    closingRef.current = true;
    onClose();
    onDismiss?.();
  };

  const isTwoRow = resolvedButtons.length === 2;
  const orderedButtons = (() => {
    if (isTwoRow) {
      const cancelIdx = resolvedButtons.findIndex(b => b.style === 'cancel');
      if (cancelIdx === 1) {
        return [resolvedButtons[1], resolvedButtons[0]];
      }
      return [...resolvedButtons];
    }
    if (resolvedButtons.length > 2) {
      const actions = resolvedButtons.filter(b => b.style !== 'cancel');
      const cancels = resolvedButtons.filter(b => b.style === 'cancel');
      return [...actions, ...cancels];
    }
    return [...resolvedButtons];
  })();

  const variantFor = (btn: AlertButton): 'primary' | 'outline' | 'danger' => {
    if (btn.style === 'destructive') return 'danger';
    if (btn.style === 'cancel') return 'outline';
    return 'primary';
  };

  return (
    <TrimlyDialog visible={visible} onClose={handleDismiss} dismissable={cancelable}>
      <View style={styles.content}>
        <ToneIconBadge tone={tone} animateCheck={tone === 'success'} />
        <AppText variant="heading" weight="800" align="center" color="primary">
          {title}
        </AppText>
        {message ? (
          <AppText variant="body" color="secondary" align="center" style={styles.message}>
            {message}
          </AppText>
        ) : null}
        <View style={isTwoRow ? styles.buttonRow : styles.buttonCol}>
          {orderedButtons.map((btn, idx) => (
            <Button
              key={`${btn.text || 'ok'}_${idx}`}
              label={btn.text || 'OK'}
              variant={variantFor(btn)}
              fullWidth={!isTwoRow}
              onPress={() => handlePress(btn)}
              style={isTwoRow ? styles.flexBtn : undefined}
            />
          ))}
        </View>
      </View>
    </TrimlyDialog>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 22
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    paddingHorizontal: 22,
    paddingVertical: 24
  },
  content: {
    alignItems: 'center',
    gap: 12
  },
  iconCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2
  },
  message: {
    lineHeight: 21
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 6
  },
  buttonCol: {
    width: '100%',
    gap: 8,
    marginTop: 6
  },
  flexBtn: {
    flex: 1,
    minHeight: 46
  }
});
