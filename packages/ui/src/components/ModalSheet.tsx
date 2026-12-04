import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleProp,
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { IconButton } from './IconButton';

export interface ModalSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function ModalSheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  footer,
  style
}: ModalSheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TouchableOpacity
          style={styles.dismissArea}
          activeOpacity={1}
          accessibilityRole="button"
          accessibilityLabel="Close modal"
          onPress={onClose}
        />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderTopLeftRadius: theme.radius.xl,
              borderTopRightRadius: theme.radius.xl,
              paddingBottom: Math.max(insets.bottom, theme.spacing.lg)
            },
            theme.shadows.lg,
            style
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />

          {title ? (
            <View style={[styles.header, { borderBottomColor: theme.colors.borderSubtle }]}>
              <View style={styles.headerText}>
                <AppText variant="heading" weight="700" color="primary" numberOfLines={1}>
                  {title}
                </AppText>
                {subtitle ? (
                  <AppText variant="caption" color="secondary" numberOfLines={1}>
                    {subtitle}
                  </AppText>
                ) : null}
              </View>
              <IconButton
                icon="close"
                variant="subtle"
                onPress={onClose}
                accessibilityLabel="Close sheet"
              />
            </View>
          ) : null}

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.body}
          >
            {children}
          </ScrollView>

          {footer ? <View style={styles.footer}>{footer}</View> : null}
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
    maxHeight: '86%',
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    marginBottom: 12
  },
  headerText: {
    flex: 1,
    minWidth: 0
  },
  body: {
    paddingBottom: 12
  },
  footer: {
    paddingTop: 8
  }
});
