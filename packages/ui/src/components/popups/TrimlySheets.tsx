import React, { useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { POPUP_THEME } from '@quickcut/shared';
import { useTheme } from '../../theme';
import type { IoniconName } from '../../theme/tokens';
import { AppText } from '../AppText';
import { Button } from '../Button';
import { FullscreenImageViewer } from '../FullscreenImageViewer';
import { ModalSheet, type ModalSheetProps } from '../ModalSheet';
import { TrimlyLogo } from '../TrimlyLogo';

/**
 * Aliased & enhanced bottom sheet matching the Trimmly Popup Design System.
 */
export type TrimlyBottomSheetProps = ModalSheetProps;
export const TrimlyBottomSheet = ModalSheet;
export const TrimlyImageViewer = FullscreenImageViewer;

export interface TrimlyFormModalProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  submitLabel?: string;
  cancelLabel?: string;
  submitting?: boolean;
  submitDisabled?: boolean;
  hasUnsavedChanges?: boolean;
  onSubmit: () => void | Promise<void>;
  onClose: () => void;
  children: React.ReactNode;
}

export function TrimlyFormModal({
  visible,
  title,
  subtitle,
  submitLabel = 'Save',
  cancelLabel = 'Cancel',
  submitting = false,
  submitDisabled = false,
  hasUnsavedChanges = false,
  onSubmit,
  onClose,
  children
}: TrimlyFormModalProps) {
  return (
    <ModalSheet
      visible={visible}
      title={title}
      subtitle={subtitle}
      confirmBeforeClose={hasUnsavedChanges && !submitting}
      onClose={onClose}
      footer={
        <View style={styles.formFooter}>
          <Button
            label={cancelLabel}
            variant="outline"
            disabled={submitting}
            onPress={onClose}
            style={styles.flexBtn}
          />
          <Button
            label={submitLabel}
            variant="primary"
            loading={submitting}
            disabled={submitDisabled || submitting}
            onPress={() => void onSubmit()}
            style={styles.flexBtn}
          />
        </View>
      }
    >
      {children}
    </ModalSheet>
  );
}

export interface TrimlyActionItem {
  key: string;
  label: string;
  description?: string;
  icon?: IoniconName;
  destructive?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

export interface TrimlyActionSheetProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  actions: readonly TrimlyActionItem[];
  onClose: () => void;
}

export function TrimlyActionSheet({
  visible,
  title,
  subtitle,
  actions,
  onClose
}: TrimlyActionSheetProps) {
  const theme = useTheme();
  const pal = POPUP_THEME[theme.mode];
  return (
    <ModalSheet
      visible={visible}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      snapPoint="65%"
    >
      <View style={styles.listStack}>
        {actions.map((item, idx) => {
          const isLast = idx === actions.length - 1;
          return (
            <Pressable
              key={item.key}
              disabled={item.disabled}
              accessibilityRole="button"
              onPress={() => {
                onClose();
                item.onPress();
              }}
              style={[
                styles.actionRow,
                !isLast && {
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: pal.border
                },
                item.disabled && styles.disabledRow
              ]}
            >
              {item.icon ? (
                <View
                  style={[
                    styles.actionIconBox,
                    { backgroundColor: item.destructive ? pal.error.bg : pal.secondarySurface }
                  ]}
                >
                  <Ionicons
                    name={item.icon}
                    size={20}
                    color={item.destructive ? pal.error.solid : pal.primary}
                  />
                </View>
              ) : null}
              <View style={styles.flexText}>
                <AppText
                  variant="body"
                  weight="700"
                  style={{ color: item.destructive ? pal.error.solid : pal.text }}
                >
                  {item.label}
                </AppText>
                {item.description ? (
                  <AppText variant="caption" color="secondary">
                    {item.description}
                  </AppText>
                ) : null}
              </View>
              <Ionicons name="chevron-forward" size={16} color={pal.textSecondary} />
            </Pressable>
          );
        })}
      </View>
    </ModalSheet>
  );
}

export interface TrimlySelectionOption {
  key: string;
  label: string;
  subtitle?: string;
  icon?: IoniconName;
}

export interface TrimlySelectionSheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  searchable?: boolean;
  options: readonly TrimlySelectionOption[];
  selectedKey?: string | null;
  onSelect: (key: string) => void;
  onClose: () => void;
}

export function TrimlySelectionSheet({
  visible,
  title,
  subtitle,
  searchable = false,
  options,
  selectedKey,
  onSelect,
  onClose
}: TrimlySelectionSheetProps) {
  const theme = useTheme();
  const pal = POPUP_THEME[theme.mode];
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      o => o.label.toLowerCase().includes(q) || (o.subtitle || '').toLowerCase().includes(q)
    );
  }, [options, query]);

  return (
    <ModalSheet
      visible={visible}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      snapPoint="65%"
    >
      {searchable ? (
        <View
          style={[
            styles.searchBox,
            { backgroundColor: pal.secondarySurface, borderColor: pal.border }
          ]}
        >
          <Ionicons name="search-outline" size={18} color={pal.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search..."
            placeholderTextColor={pal.textSecondary}
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search options"
            style={[styles.searchInput, { color: pal.text }]}
          />
          {query.length > 0 ? (
            <Pressable
              onPress={() => setQuery('')}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              style={styles.clearSearchBtn}
            >
              <Ionicons name="close-circle" size={18} color={pal.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={styles.listStack}>
        {filtered.length === 0 ? (
          <AppText
            variant="caption"
            color="secondary"
            align="center"
            style={styles.emptySearchText}
          >
            No matching options
          </AppText>
        ) : (
          filtered.map(opt => {
            const active = opt.key === selectedKey;
            return (
              <Pressable
                key={opt.key}
                accessibilityRole="button"
                onPress={() => {
                  onSelect(opt.key);
                  onClose();
                }}
                style={[
                  styles.selectRow,
                  {
                    borderColor: active ? pal.gold : pal.border,
                    backgroundColor: active ? pal.secondarySurface : pal.surface
                  }
                ]}
              >
                {opt.icon ? (
                  <Ionicons
                    name={opt.icon}
                    size={20}
                    color={active ? pal.primary : pal.textSecondary}
                  />
                ) : null}
                <View style={styles.flexText}>
                  <AppText variant="body" weight={active ? '800' : '600'} color="primary">
                    {opt.label}
                  </AppText>
                  {opt.subtitle ? (
                    <AppText variant="caption" color="secondary">
                      {opt.subtitle}
                    </AppText>
                  ) : null}
                </View>
                {active ? <Ionicons name="checkmark-circle" size={20} color={pal.gold} /> : null}
              </Pressable>
            );
          })
        )}
      </View>
    </ModalSheet>
  );
}

export interface TrimlyQRCodeModalProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  qrImageUri: string | null;
  statusLabel?: string;
  onClose: () => void;
  footer?: React.ReactNode;
}

export function TrimlyQRCodeModal({
  visible,
  title,
  subtitle,
  qrImageUri,
  statusLabel,
  onClose,
  footer
}: TrimlyQRCodeModalProps) {
  const { width } = useWindowDimensions();
  const qrBoxSize = Math.max(200, Math.min(288, width - 48));
  const qrImageSize = qrBoxSize - 32;

  return (
    <Modal visible={visible} transparent={false} animationType="fade" onRequestClose={onClose}>
      <SafeAreaView
        edges={['top', 'bottom', 'left', 'right']}
        style={[styles.qrBackdrop, { backgroundColor: POPUP_THEME.light.primaryDark }]}
      >
        <ScrollView
          contentContainerStyle={styles.qrScrollContent}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <TrimlyLogo variant="transparent" size={56} accessibilityLabel="Trimmly" />
          <AppText
            variant="heading"
            weight="800"
            align="center"
            style={{ color: POPUP_THEME.light.background }}
          >
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="caption" align="center" style={{ color: POPUP_THEME.light.gold }}>
              {subtitle}
            </AppText>
          ) : null}
          {/* Always pure white background for scannable QR even in dark mode */}
          <View
            style={[
              styles.qrWhiteBox,
              {
                width: qrBoxSize,
                height: qrBoxSize,
                backgroundColor: POPUP_THEME.light.surface
              }
            ]}
          >
            {qrImageUri ? (
              <Image
                source={{ uri: qrImageUri }}
                style={{ width: qrImageSize, height: qrImageSize }}
                resizeMode="contain"
                fadeDuration={0}
              />
            ) : (
              <Ionicons name="qr-code-outline" size={64} color={POPUP_THEME.light.textSecondary} />
            )}
          </View>
          {statusLabel ? (
            <AppText
              variant="caption"
              weight="700"
              align="center"
              style={{ color: POPUP_THEME.light.goldLight }}
            >
              {statusLabel}
            </AppText>
          ) : null}
          {footer}
          <Button label="Close" variant="outline" onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

export interface TrimlyDateTimePickerProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  dates: readonly { key: string; label: string }[];
  times?: readonly { key: string; label: string }[];
  selectedDate: string | null;
  selectedTime?: string | null;
  onSelectDate: (key: string) => void;
  onSelectTime?: (key: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}

export function TrimlyDateTimePicker({
  visible,
  title,
  subtitle,
  dates,
  times,
  selectedDate,
  selectedTime,
  onSelectDate,
  onSelectTime,
  onConfirm,
  onClose
}: TrimlyDateTimePickerProps) {
  const theme = useTheme();
  const pal = POPUP_THEME[theme.mode];
  return (
    <TrimlyFormModal
      visible={visible}
      title={title}
      subtitle={subtitle}
      submitLabel="Confirm"
      submitDisabled={!selectedDate || (Boolean(times?.length) && !selectedTime)}
      onSubmit={onConfirm}
      onClose={onClose}
    >
      <View style={styles.pickerWrap}>
        <AppText variant="caption" weight="700" color="secondary">
          Select Date
        </AppText>
        <View style={styles.chipGrid}>
          {dates.map(d => {
            const active = d.key === selectedDate;
            return (
              <Pressable
                key={d.key}
                onPress={() => onSelectDate(d.key)}
                style={[
                  styles.pickerChip,
                  {
                    backgroundColor: active ? pal.primary : pal.secondarySurface,
                    borderColor: active ? pal.gold : pal.border
                  }
                ]}
              >
                <AppText
                  variant="caption"
                  weight="700"
                  style={{ color: active ? pal.background : pal.text }}
                >
                  {d.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        {times && times.length > 0 && onSelectTime ? (
          <>
            <AppText variant="caption" weight="700" color="secondary" style={{ marginTop: 10 }}>
              Select Time
            </AppText>
            <View style={styles.chipGrid}>
              {times.map(t => {
                const active = t.key === selectedTime;
                return (
                  <Pressable
                    key={t.key}
                    onPress={() => onSelectTime(t.key)}
                    style={[
                      styles.pickerChip,
                      {
                        backgroundColor: active ? pal.primary : pal.secondarySurface,
                        borderColor: active ? pal.gold : pal.border
                      }
                    ]}
                  >
                    <AppText
                      variant="caption"
                      weight="700"
                      style={{ color: active ? pal.background : pal.text }}
                    >
                      {t.label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}
      </View>
    </TrimlyFormModal>
  );
}

const styles = StyleSheet.create({
  formFooter: { flexDirection: 'row', gap: 10, paddingTop: 8 },
  flexBtn: { flex: 1, minHeight: 46 },
  listStack: { gap: 8 },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    minHeight: 52
  },
  disabledRow: { opacity: 0.45 },
  actionIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  flexText: { flex: 1, minWidth: 0 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 48,
    marginBottom: 12
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    lineHeight: 20,
    paddingVertical: 10
  },
  clearSearchBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center'
  },
  emptySearchText: {
    paddingVertical: 20
  },
  selectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 48
  },
  qrBackdrop: {
    flex: 1
  },
  qrScrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    padding: 24
  },
  qrWhiteBox: {
    width: 288,
    height: 288,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16
  },
  pickerWrap: { gap: 8 },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pickerChip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center'
  }
});
