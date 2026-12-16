import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  LayoutAnimation,
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  UIManager,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@quickcut/ui';

const isNewArchitecture = Boolean(
  (globalThis as { nativeFabricUIManager?: unknown; RN$Bridgeless?: unknown })
    .nativeFabricUIManager ||
    (globalThis as { RN$Bridgeless?: unknown }).RN$Bridgeless
);

if (
  !isNewArchitecture &&
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface SalonDetailBottomSheetProps {
  visible: boolean;
  onClose: () => void;
  header: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function SalonDetailBottomSheet({
  visible,
  onClose,
  header,
  footer,
  children
}: SalonDetailBottomSheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState(false);

  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!visible) {
      setExpanded(false);
    }
  }, [visible]);

  const toggleExpanded = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded(prev => !prev);
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          Math.abs(gesture.dy) > 10 && Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.2,
        onPanResponderRelease: (_evt, gesture) => {
          if (gesture.dy > 45) {
            if (expandedRef.current) {
              LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
              setExpanded(false);
            } else {
              onCloseRef.current();
            }
          } else if (gesture.dy < -32 && !expandedRef.current) {
            LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
            setExpanded(true);
          }
        }
      }),
    []
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {!expanded ? (
          <TouchableOpacity
            style={styles.dismissArea}
            activeOpacity={1}
            accessibilityRole="button"
            accessibilityLabel="Close salon details"
            onPress={onClose}
          />
        ) : null}

        <View
          style={[
            styles.sheet,
            expanded
              ? {
                  height: '100%',
                  maxHeight: '100%',
                  paddingTop: Math.max(insets.top, 8),
                  borderTopLeftRadius: 0,
                  borderTopRightRadius: 0
                }
              : {
                  height: '88%',
                  maxHeight: '92%',
                  paddingTop: 8,
                  borderTopLeftRadius: 20,
                  borderTopRightRadius: 20
                },
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              paddingBottom: Math.max(insets.bottom, 10)
            },
            theme.shadows.lg
          ]}
        >
          <View {...panResponder.panHandlers}>
            <TouchableOpacity
              onPress={toggleExpanded}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={
                expanded ? 'Collapse salon details sheet' : 'Expand salon details to full screen'
              }
              style={styles.handleTouch}
            >
              <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />
            </TouchableOpacity>

            <View style={styles.headerWrap}>{header}</View>
          </View>

          <ScrollView
            style={styles.scrollBody}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>

          {footer ? (
            <View style={[styles.footerWrap, { borderTopColor: theme.colors.borderSubtle }]}>
              {footer}
            </View>
          ) : null}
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
    borderRightWidth: 1
  },
  handleTouch: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2
  },
  headerWrap: {
    paddingHorizontal: 16
  },
  scrollBody: {
    flex: 1
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 20
  },
  footerWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth
  }
});
