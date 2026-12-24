import { useResponsiveLayout } from '../layout/responsive';
import React, { useRef } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  StyleProp,
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { POPUP_THEME } from '@quickcut/shared';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { IconButton } from './IconButton';
import { getActivePopupBridge, trimlyAlert } from './popups/TrimlyPopupProvider';

export type ModalSheetSnapPoint = '40%' | '65%' | '90%' | 'full';

export interface ModalSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  snapPoint?: ModalSheetSnapPoint;
  confirmBeforeClose?: boolean;
  confirmCloseMessage?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

const SNAP_MAX_HEIGHT: Record<ModalSheetSnapPoint, ViewStyle['maxHeight']> = {
  '40%': '46%',
  '65%': '68%',
  '90%': '90%',
  full: '97%'
};

export function ModalSheet({
  visible,
  onClose,
  title,
  subtitle,
  snapPoint = '90%',
  confirmBeforeClose = false,
  confirmCloseMessage = 'You have unsaved changes. Discard them and close?',
  children,
  footer,
  style
}: ModalSheetProps) {
  const theme = useTheme();
  const pal = POPUP_THEME[theme.mode];
  const insets = useSafeAreaInsets();
  const layout = useResponsiveLayout();

  const requestClose = () => {
    if (!confirmBeforeClose) {
      onClose();
      return;
    }
    const bridge = getActivePopupBridge();
    if (bridge) {
      bridge.confirm({
        title: 'Discard Changes?',
        message: confirmCloseMessage,
        icon: 'warning-outline',
        confirmLabel: 'Discard',
        cancelLabel: 'Keep Editing',
        destructive: true,
        onConfirm: onClose
      });
      return;
    }
    trimlyAlert('Discard Changes?', confirmCloseMessage, [
      { text: 'Keep Editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onClose }
    ]);
  };

  // Drag-handle-only swipe-to-dismiss so gestures never conflict with inner ScrollView / maps / zoom
  const handlePan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderRelease: (_, g) => {
        if (g.dy > 48) {
          requestClose();
        }
      }
    })
  ).current;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={requestClose}>
      <KeyboardAvoidingView
        style={[
          styles.backdrop,
          {
            backgroundColor: pal.overlay,
            paddingTop: insets.top,
            paddingLeft: insets.left,
            paddingRight: insets.right
          }
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <TouchableOpacity
          style={styles.dismissArea}
          activeOpacity={1}
          accessibilityRole="button"
          accessibilityLabel="Close modal"
          onPress={requestClose}
        />

        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              width: '100%',
              maxWidth: 640,
              alignSelf: 'center',
              paddingHorizontal: Math.min(layout.gutter, 19),
              maxHeight:
                layout.short || layout.fontScale > 1.25 ? '97%' : SNAP_MAX_HEIGHT[snapPoint],
              backgroundColor: pal.surface,
              borderColor: pal.border,
              borderTopLeftRadius: POPUP_THEME.animation.sheetRadius,
              borderTopRightRadius: POPUP_THEME.animation.sheetRadius,
              paddingBottom: Math.max(insets.bottom, theme.spacing.lg)
            },
            theme.shadows.lg,
            style
          ]}
        >
          <View {...handlePan.panHandlers} style={styles.handleTouch}>
            <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            contentContainerStyle={styles.body}
          >
            {title ? (
              <View style={[styles.header, { borderBottomColor: pal.border }]}>
                <View style={styles.headerText}>
                  <AppText variant="heading" weight="800" color="primary">
                    {title}
                  </AppText>
                  {subtitle ? (
                    <AppText variant="caption" color="secondary">
                      {subtitle}
                    </AppText>
                  ) : null}
                </View>
                <IconButton
                  icon="close"
                  variant="subtle"
                  onPress={requestClose}
                  accessibilityLabel="Close sheet"
                />
              </View>
            ) : null}

            {children}

            {footer ? (
              <View style={[styles.footer, { borderTopColor: pal.border }]}>{footer}</View>
            ) : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end'
  },
  dismissArea: {
    flex: 1
  },
  sheet: {
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    paddingHorizontal: 19,
    paddingTop: 6
  },
  handleTouch: {
    alignItems: 'center',
    paddingVertical: 8
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 12
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  body: {
    paddingBottom: 14
  },
  footer: {
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth
  }
});
