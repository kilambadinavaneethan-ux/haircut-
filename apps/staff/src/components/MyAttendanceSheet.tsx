import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { formatDurationHM } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  DetailRow,
  LoadingState,
  ModalSheet,
  StatCard,
  StatusPill,
  useTheme,
  trimlyAlert
} from '@quickcut/ui';
import {
  type AttendanceSessionRow,
  fetchMyAttendanceSummary,
  type MyAttendanceSummaryPayload,
  submitAttendanceCorrection
} from '../services/staffAttendanceService';

interface MyAttendanceSheetProps {
  visible: boolean;
  onClose: () => void;
}

export function MyAttendanceSheet({ visible, onClose }: MyAttendanceSheetProps) {
  const theme = useTheme();
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<MyAttendanceSummaryPayload | null>(null);
  const [corrTarget, setCorrTarget] = useState<AttendanceSessionRow | null>(null);
  const [corrReason, setCorrReason] = useState('');
  const [savingCorr, setSavingCorr] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchMyAttendanceSummary();
    setSummary(res);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (visible) {
      setCorrTarget(null);
      void load();
    }
  }, [load, visible]);

  const handleSubmitCorrection = async () => {
    if (!corrTarget || corrReason.trim().length < 5) {
      trimlyAlert('Reason Required', 'Please describe the correction needed (min 5 characters).');
      return;
    }
    setSavingCorr(true);
    const res = await submitAttendanceCorrection({
      sessionId: corrTarget.id,
      reason: corrReason
    });
    setSavingCorr(false);
    if (!res.success) {
      trimlyAlert('Failed', res.message);
      return;
    }
    trimlyAlert('Submitted', res.message);
    setCorrTarget(null);
    setCorrReason('');
    await load();
  };

  const presentDays = new Set(summary?.sessions.map(s => s.attendance_date) ?? []).size;
  const holidayCount = summary?.holidays.length ?? 0;
  const lateCount = summary?.sessions.filter(s => s.late_arrival_minutes > 0).length ?? 0;
  const overtimeMin =
    summary?.sessions.reduce((sum, s) => sum + Number(s.overtime_minutes || 0), 0) ?? 0;

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={corrTarget ? 'Request Attendance Correction' : 'My Attendance'}
      subtitle={
        corrTarget
          ? `Shift date: ${corrTarget.attendance_date}`
          : summary
            ? `${summary.month} · ${summary.timezone}`
            : 'Attendance history & shift summary'
      }
    >
      {corrTarget ? (
        <View style={styles.stack}>
          <TextInput
            value={corrReason}
            onChangeText={setCorrReason}
            placeholder="Explain what needs correcting (original record is preserved)..."
            placeholderTextColor={theme.colors.textMuted}
            multiline
            style={[
              styles.input,
              {
                borderColor: theme.colors.border,
                color: theme.colors.text,
                backgroundColor: theme.colors.surface
              }
            ]}
          />
          <View style={styles.row}>
            <Button
              label="Cancel"
              variant="outline"
              onPress={() => {
                setCorrTarget(null);
                setCorrReason('');
              }}
            />
            <Button
              label="Submit Request"
              variant="primary"
              loading={savingCorr}
              onPress={() => void handleSubmitCorrection()}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      ) : loading ? (
        <LoadingState message="Loading attendance..." size="small" />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {/* Today */}
          <Card style={styles.card}>
            <AppText variant="caption" weight="800" color="secondary">
              TODAY&apos;S ATTENDANCE
            </AppText>
            {summary?.today ? (
              <>
                <DetailRow
                  label="Status"
                  value={summary.today.status.replace(/_/g, ' ').toUpperCase()}
                />
                <DetailRow
                  label="Check-in"
                  value={new Date(summary.today.check_in_at).toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit'
                  })}
                />
                <DetailRow
                  label="Check-out"
                  value={
                    summary.today.check_out_at
                      ? new Date(summary.today.check_out_at).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit'
                        })
                      : 'Active'
                  }
                />
                <DetailRow
                  label="Working time"
                  value={formatDurationHM(summary.today.total_work_minutes)}
                />
                <DetailRow
                  label="Break time"
                  value={formatDurationHM(summary.today.total_break_minutes)}
                  isLast
                />
              </>
            ) : (
              <AppText variant="caption" color="secondary">
                No check-in recorded yet today.
              </AppText>
            )}
          </Card>

          {/* Monthly summary */}
          <View style={styles.statsRow}>
            <StatCard label="Present" value={presentDays} tone="success" compact />
            <StatCard label="Holidays" value={holidayCount} tone="accent" compact />
            <StatCard label="Late" value={lateCount} compact />
            <StatCard label="Overtime" value={formatDurationHM(overtimeMin)} compact />
          </View>

          <AppText variant="micro" color="muted">
            Salon holidays and scheduled weekly off days are never counted as unauthorized absence.
          </AppText>

          {/* History list */}
          <View style={styles.stack}>
            <AppText variant="caption" weight="800" color="secondary">
              HISTORY ({summary?.sessions.length ?? 0})
            </AppText>
            {(summary?.sessions ?? []).length === 0 ? (
              <Card muted style={{ padding: 14, alignItems: 'center' }}>
                <AppText variant="caption" color="secondary">
                  No attendance sessions recorded this month.
                </AppText>
              </Card>
            ) : (
              (summary?.sessions ?? []).map(sess => (
                <Card key={sess.id} style={styles.histCard}>
                  <View style={styles.histHead}>
                    <View style={{ flex: 1 }}>
                      <AppText variant="body" weight="700">
                        {sess.attendance_date}
                      </AppText>
                      <AppText variant="micro" color="secondary">
                        {sess.shop_name || 'Salon'} · {sess.verification_method.toUpperCase()} · Work{' '}
                        {formatDurationHM(sess.total_work_minutes)}
                      </AppText>
                    </View>
                    <StatusPill
                      label={sess.status.replace(/_/g, ' ')}
                      tone={sess.check_out_at ? 'neutral' : 'success'}
                    />
                  </View>
                  <Button
                    label="Request Correction"
                    variant="ghost"
                    size="sm"
                    onPress={() => setCorrTarget(sess)}
                  />
                </Card>
              ))
            )}
          </View>
        </ScrollView>
      )}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  scroll: { gap: 12, paddingBottom: 16 },
  stack: { gap: 8 },
  card: { padding: 14, gap: 6 },
  statsRow: { flexDirection: 'row', gap: 6 },
  histCard: { padding: 12, gap: 6 },
  histHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    minHeight: 88,
    textAlignVertical: 'top',
    fontSize: 14
  },
  row: { flexDirection: 'row', gap: 10 }
});
