import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Input, ModalSheet, type UITheme, useTheme } from '@quickcut/ui';
import type { Language } from '@quickcut/shared';
import { formatCountdownMmSs } from '../utils/staffFormat';
import { staffT } from '../utils/staffI18n';

export type StaffAvailabilityStatus =
  | 'available'
  | 'serving'
  | 'on_break'
  | 'offline'
  | 'shift_completed';

export function getAvailabilityStatusColor(
  status: StaffAvailabilityStatus,
  theme: UITheme
): string {
  switch (status) {
    case 'available':
      return theme.colors.status.success.solid;
    case 'serving':
      return theme.colors.status.info.solid;
    case 'on_break':
      return theme.colors.status.warning.solid;
    case 'offline':
    case 'shift_completed':
    default:
      return theme.colors.textMuted;
  }
}

export function getStaffAvailabilityStatus(params: {
  hasChair: boolean;
  isServing: boolean;
  isActive: boolean;
  activeBreakKind: 'break' | 'shift_end' | null;
}): StaffAvailabilityStatus {
  if (params.isServing) return 'serving';
  if (!params.hasChair) return 'offline';
  if (params.isActive) return 'available';
  if (params.activeBreakKind === 'break') return 'on_break';
  if (params.activeBreakKind === 'shift_end') return 'shift_completed';
  return 'offline';
}

export function getAvailabilityLabel(status: StaffAvailabilityStatus, language: Language): string {
  switch (status) {
    case 'available':
      return staffT('available', language);
    case 'serving':
      return staffT('serving', language);
    case 'on_break':
      return staffT('on_break', language);
    case 'shift_completed':
      return staffT('shift_completed', language);
    case 'offline':
    default:
      return staffT('offline', language);
  }
}

const BREAK_PRESETS = [5, 10, 15, 30] as const;

interface StaffAvailabilitySheetProps {
  visible: boolean;
  status: StaffAvailabilityStatus;
  breakEndsAt: number | null;
  language: Language;
  busy?: boolean;
  onClose: () => void;
  onTakeBreak: (durationMinutes: number) => Promise<void>;
  onResumeWork: () => Promise<void>;
  onStartShift: () => Promise<void>;
  onEndShift: () => void;
}

export function StaffAvailabilitySheet({
  visible,
  status,
  breakEndsAt,
  language,
  busy = false,
  onClose,
  onTakeBreak,
  onResumeWork,
  onStartShift,
  onEndShift
}: StaffAvailabilitySheetProps) {
  const theme = useTheme();
  const [pickingBreak, setPickingBreak] = useState(false);
  const [selectedMinutes, setSelectedMinutes] = useState<number>(10);
  const [customMinutes, setCustomMinutes] = useState('');
  const [useCustom, setUseCustom] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!visible) {
      setPickingBreak(false);
      setUseCustom(false);
      setCustomMinutes('');
      return;
    }
    setNowMs(Date.now());
    if (status !== 'on_break' || !breakEndsAt) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [visible, status, breakEndsAt]);

  const statusColor = getAvailabilityStatusColor(status, theme);
  const remainingMs = breakEndsAt ? Math.max(0, breakEndsAt - nowMs) : 0;

  const parsedCustom = Number.parseInt(customMinutes.trim(), 10);
  const effectiveMinutes = useCustom
    ? Number.isFinite(parsedCustom) && parsedCustom > 0 && parsedCustom <= 240
      ? parsedCustom
      : 0
    : selectedMinutes;

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={staffT('update_availability', language)}
      subtitle="Personal chair status (does not pause the entire salon queue)"
    >
      {/* Current Status Banner */}
      <View
        style={[
          styles.statusBanner,
          {
            backgroundColor: theme.colors.surfaceMuted,
            borderColor: theme.colors.border,
            borderRadius: theme.radius.md
          }
        ]}
      >
        <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
        <View style={styles.statusTextCol}>
          <AppText variant="body" weight="700">
            {getAvailabilityLabel(status, language)}
          </AppText>
          {status === 'on_break' && breakEndsAt && remainingMs > 0 ? (
            <AppText variant="caption" color="secondary">
              {formatCountdownMmSs(remainingMs)} remaining
            </AppText>
          ) : status === 'serving' ? (
            <AppText variant="caption" color="secondary">
              Automatic while customer is in chair
            </AppText>
          ) : null}
        </View>
      </View>

      {status === 'serving' ? (
        <View
          style={[
            styles.infoBox,
            {
              backgroundColor: theme.colors.status.info.bg,
              borderColor: theme.colors.status.info.border,
              borderRadius: theme.radius.md
            }
          ]}
        >
          <Ionicons name="information-circle-outline" size={18} color={theme.colors.status.info.text} />
          <AppText variant="caption" color="primary" style={styles.infoText}>
            Serving status cannot be manually overridden. Complete or transfer the active service
            before taking a break or ending your shift.
          </AppText>
        </View>
      ) : null}

      {status === 'available' ? (
        <View style={styles.actionsList}>
          {!pickingBreak ? (
            <Pressable
              style={[
                styles.actionRow,
                { borderColor: theme.colors.border, borderRadius: theme.radius.md }
              ]}
              onPress={() => setPickingBreak(true)}
              disabled={busy}
            >
              <View
                style={[
                  styles.actionIcon,
                  { backgroundColor: theme.colors.status.warning.bg }
                ]}
              >
                <Ionicons
                  name="cafe-outline"
                  size={20}
                  color={theme.colors.status.warning.solid}
                />
              </View>
              <View style={styles.actionTextCol}>
                <AppText variant="body" weight="700">
                  {staffT('take_break', language)}
                </AppText>
                <AppText variant="caption" color="secondary">
                  Temporarily pause new assignments to your chair
                </AppText>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
            </Pressable>
          ) : (
            <View
              style={[
                styles.breakPickerCard,
                {
                  backgroundColor: theme.colors.surfaceMuted,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radius.md
                }
              ]}
            >
              <AppText variant="caption" weight="700" color="secondary">
                Select break duration
              </AppText>
              <View style={styles.durationRow}>
                {BREAK_PRESETS.map(mins => {
                  const active = !useCustom && selectedMinutes === mins;
                  return (
                    <Pressable
                      key={mins}
                      onPress={() => {
                        setUseCustom(false);
                        setSelectedMinutes(mins);
                      }}
                      style={[
                        styles.durationChip,
                        {
                          backgroundColor: active ? theme.colors.ink : theme.colors.surface,
                          borderColor: active ? theme.colors.ink : theme.colors.border,
                          borderRadius: theme.radius.sm
                        }
                      ]}
                    >
                      <AppText
                        variant="caption"
                        weight="700"
                        color={active ? 'onInk' : 'primary'}
                      >
                        {mins}m
                      </AppText>
                    </Pressable>
                  );
                })}
                <Pressable
                  onPress={() => setUseCustom(true)}
                  style={[
                    styles.durationChip,
                    {
                      backgroundColor: useCustom ? theme.colors.ink : theme.colors.surface,
                      borderColor: useCustom ? theme.colors.ink : theme.colors.border,
                      borderRadius: theme.radius.sm
                    }
                  ]}
                >
                  <AppText variant="caption" weight="700" color={useCustom ? 'onInk' : 'primary'}>
                    Custom
                  </AppText>
                </Pressable>
              </View>

              {useCustom ? (
                <Input
                  value={customMinutes}
                  onChangeText={setCustomMinutes}
                  placeholder="Minutes (e.g. 20)"
                  keyboardType="number-pad"
                />
              ) : null}

              <View style={styles.breakConfirmRow}>
                <Button
                  label="Cancel"
                  variant="ghost"
                  size="sm"
                  onPress={() => setPickingBreak(false)}
                  disabled={busy}
                />
                <Button
                  label={`Start ${effectiveMinutes > 0 ? `${effectiveMinutes}m ` : ''}Break`}
                  variant="primary"
                  size="sm"
                  loading={busy}
                  disabled={busy || effectiveMinutes <= 0}
                  onPress={() => void onTakeBreak(effectiveMinutes)}
                />
              </View>
            </View>
          )}

          <Pressable
            style={[
              styles.actionRow,
              { borderColor: theme.colors.border, borderRadius: theme.radius.md }
            ]}
            onPress={onEndShift}
            disabled={busy}
          >
            <View
              style={[styles.actionIcon, { backgroundColor: theme.colors.surfaceMuted }]}
            >
              <Ionicons name="log-out-outline" size={20} color={theme.colors.textMuted} />
            </View>
            <View style={styles.actionTextCol}>
              <AppText variant="body" weight="700">
                {staffT('end_shift', language)}
              </AppText>
              <AppText variant="caption" color="secondary">
                Mark your shift completed for today
              </AppText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </Pressable>
        </View>
      ) : null}

      {status === 'on_break' ? (
        <View style={styles.actionsList}>
          <Button
            label={staffT('resume_work', language)}
            variant="primary"
            icon="play-outline"
            fullWidth
            loading={busy}
            onPress={() => void onResumeWork()}
          />
          <Button
            label={staffT('end_shift', language)}
            variant="outline"
            icon="log-out-outline"
            fullWidth
            disabled={busy}
            onPress={onEndShift}
          />
        </View>
      ) : null}

      {status === 'offline' || status === 'shift_completed' ? (
        <View style={styles.actionsList}>
          <Button
            label={staffT('start_shift', language)}
            variant="primary"
            icon="play-circle-outline"
            fullWidth
            loading={busy}
            onPress={() => void onStartShift()}
          />
        </View>
      ) : null}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5
  },
  statusTextCol: {
    flex: 1,
    gap: 2
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    padding: 12,
    marginBottom: 12
  },
  infoText: {
    flex: 1,
    lineHeight: 18
  },
  actionsList: {
    gap: 10
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 56
  },
  actionIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  actionTextCol: {
    flex: 1,
    gap: 2
  },
  breakPickerCard: {
    borderWidth: 1,
    padding: 12,
    gap: 10
  },
  durationRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  durationChip: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center'
  },
  breakConfirmRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8
  }
});
