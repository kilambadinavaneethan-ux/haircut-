import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Barber, Shop } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  Input,
  ModalSheet,
  Screen,
  SectionCard,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  useTheme
} from '@quickcut/ui';
import { money, useFinance } from '../../../../src/utils/finance';
import type { StaffMemberWithProfile } from '../../hooks/useOwnerData';

interface StaffSalariesScreenProps {
  activeShop: Shop;
  barbers: Barber[];
  staffList: StaffMemberWithProfile[];
  onBack: () => void;
}

export function StaffSalariesScreen({
  activeShop,
  barbers,
  staffList,
  onBack
}: StaffSalariesScreenProps) {
  const theme = useTheme();
  const finance = useFinance(activeShop.id, url => Linking.openURL(url));

  const [recordOpen, setRecordOpen] = useState(false);
  const [selectedStaffUserId, setSelectedStaffUserId] = useState('');
  const [selectedStaffName, setSelectedStaffName] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [payMonth, setPayMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const staffOptions = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const s of staffList) {
      map.set(s.user_id, s.profile?.full_name || 'Staff Member');
    }
    for (const b of barbers) {
      if (b.user_id && !map.has(b.user_id)) {
        map.set(b.user_id, b.name);
      }
    }
    return Array.from(map.entries()).map(([userId, name]) => ({ userId, name }));
  }, [barbers, staffList]);

  const openRecordModal = () => {
    const first = staffOptions[0];
    setSelectedStaffUserId(first?.userId || '');
    setSelectedStaffName(first?.name || '');
    setAmountRupees('');
    setPayMonth(new Date().toISOString().slice(0, 7));
    setNotes('');
    setFormError(null);
    setRecordOpen(true);
  };

  const handleSaveSalary = () => {
    if (!selectedStaffUserId) {
      setFormError('Select a staff member.');
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(payMonth.trim())) {
      setFormError('Enter pay month as YYYY-MM.');
      return;
    }
    const amt = Number(amountRupees.trim());
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError('Enter a valid salary amount.');
      return;
    }
    setFormError(null);
    finance.addSalaryRecord({
      userId: selectedStaffUserId,
      staffName: selectedStaffName,
      amountRupees: amountRupees.trim(),
      payMonth: payMonth.trim(),
      notes: notes.trim() || undefined
    });
    setRecordOpen(false);
  };

  const totalPendingPaise = finance.salaries
    .filter(s => s.status !== 'paid')
    .reduce((sum, s) => sum + s.amount_paise, 0);
  const totalPaidPaise = finance.salaries
    .filter(s => s.status === 'paid')
    .reduce((sum, s) => sum + s.amount_paise, 0);

  return (
    <Screen
      scroll
      refreshing={finance.busy}
      onRefresh={finance.refresh}
      bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 28}
      edges={['left', 'right']}
    >
      <View style={styles.topHeader}>
        <Pressable onPress={onBack} hitSlop={8} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </Pressable>
        <AppText variant="heading" weight="800" style={styles.headerTitle}>
          Staff Salaries
        </AppText>
        {staffOptions.length > 0 ? (
          <Button
            label="Record Salary"
            variant="primary"
            size="sm"
            icon="add"
            onPress={openRecordModal}
          />
        ) : null}
      </View>

      <View style={[styles.summaryGrid, styles.sectionGap]}>
        <Card style={styles.summaryCard}>
          <AppText variant="caption" color="secondary">Paid</AppText>
          <AppText variant="heading" weight="800" color="success">
            {money(totalPaidPaise)}
          </AppText>
        </Card>
        <Card style={styles.summaryCard}>
          <AppText variant="caption" color="secondary">Pending</AppText>
          <AppText variant="heading" weight="800" color="warning">
            {money(totalPendingPaise)}
          </AppText>
        </Card>
      </View>

      {finance.message ? (
        <View style={styles.sectionGap}>
          <AppText variant="caption" color="secondary">{finance.message}</AppText>
        </View>
      ) : null}

      {finance.salaries.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Ionicons name="cash-outline" size={28} color={theme.colors.textMuted} />
          <AppText variant="body" weight="700">
            No salary records yet.
          </AppText>
          {staffOptions.length > 0 ? (
            <Button
              label="Record Salary"
              variant="primary"
              icon="add"
              onPress={openRecordModal}
            />
          ) : null}
        </Card>
      ) : (
        <SectionCard title={`Salary History (${finance.salaries.length})`}>
          {finance.salaries.map((sal, idx) => {
            const isPaid = sal.status === 'paid';
            return (
              <View
                key={sal.id}
                style={[
                  styles.salaryRow,
                  idx < finance.salaries.length - 1 && {
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: theme.colors.borderSubtle
                  }
                ]}
              >
                <View style={styles.salaryInfo}>
                  <AppText variant="body" weight="700">{sal.staff_name}</AppText>
                  <AppText variant="caption" color="secondary">
                    {sal.pay_month} · {money(sal.amount_paise)}
                    {sal.notes ? ` · ${sal.notes}` : ''}
                  </AppText>
                </View>
                {isPaid ? (
                  <StatusPill label="PAID" tone="success" />
                ) : (
                  <Button
                    label="Mark Paid"
                    variant="outline"
                    size="sm"
                    disabled={finance.busy}
                    onPress={() => finance.markSalaryPaid(sal.id)}
                  />
                )}
              </View>
            );
          })}
        </SectionCard>
      )}

      {/* Record Salary Sheet */}
      <ModalSheet
        visible={recordOpen}
        onClose={() => setRecordOpen(false)}
        title="Record Salary"
        subtitle={activeShop.name}
      >
        <View style={styles.sheetGap}>
          {formError ? <ErrorBanner message={formError} /> : null}

          <AppText variant="caption" weight="700" color="secondary">
            Select Staff Member
          </AppText>
          <View style={styles.staffPicker}>
            {staffOptions.map(opt => {
              const selected = opt.userId === selectedStaffUserId;
              return (
                <Pressable
                  key={opt.userId}
                  onPress={() => {
                    setSelectedStaffUserId(opt.userId);
                    setSelectedStaffName(opt.name);
                  }}
                  style={[
                    styles.staffChip,
                    {
                      backgroundColor: selected ? theme.colors.ink : theme.colors.surfaceMuted,
                      borderColor: selected ? theme.colors.ink : theme.colors.border,
                      borderRadius: theme.radius.md
                    }
                  ]}
                >
                  <AppText
                    variant="caption"
                    weight="700"
                    color={selected ? 'onInk' : 'primary'}
                  >
                    {opt.name}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          <Input
            label="Salary amount (₹)"
            value={amountRupees}
            onChangeText={setAmountRupees}
            keyboardType="decimal-pad"
            placeholder="e.g. 15000"
          />

          <Input
            label="Pay month (YYYY-MM)"
            value={payMonth}
            onChangeText={setPayMonth}
            placeholder="2026-12"
            maxLength={7}
          />

          <Input
            label="Notes (optional)"
            value={notes}
            onChangeText={setNotes}
            placeholder="Base salary or bonus"
          />

          <Button
            label="Save Salary Record"
            variant="primary"
            fullWidth
            loading={finance.busy}
            disabled={finance.busy}
            onPress={handleSaveSalary}
          />
        </View>
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8
  },
  headerTitle: {
    flex: 1
  },
  sectionGap: {
    marginBottom: 14
  },
  summaryGrid: {
    flexDirection: 'row',
    gap: 10
  },
  summaryCard: {
    flex: 1,
    gap: 4
  },
  emptyCard: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 24
  },
  salaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    gap: 8
  },
  salaryInfo: {
    flex: 1,
    gap: 2
  },
  sheetGap: {
    gap: 12
  },
  staffPicker: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  staffChip: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8
  }
});
