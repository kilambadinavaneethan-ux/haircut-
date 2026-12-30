import React from 'react';
import { Modal, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatCurrencyINR,
  formatShopLocalDateTime,
  type Language,
  type WalletLedgerEntry
} from '@quickcut/shared';
import { AppText, Button, useTheme } from '@quickcut/ui';

interface TransactionDetailModalProps {
  transaction: WalletLedgerEntry | null;
  language?: Language;
  onClose: () => void;
  onHelpWithTransaction: (txn: WalletLedgerEntry) => void;
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <AppText variant="caption" color="secondary">
        {label}
      </AppText>
      <AppText variant="caption" weight="700" style={styles.valueText}>
        {value}
      </AppText>
    </View>
  );
}

export function TransactionDetailModal({
  transaction,
  language = 'en',
  onClose,
  onHelpWithTransaction
}: TransactionDetailModalProps) {
  const theme = useTheme();
  if (!transaction) return null;

  const sign = transaction.direction === 'credit' ? '+' : '-';

  return (
    <Modal
      visible={Boolean(transaction)}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <TouchableOpacity style={styles.dismissArea} activeOpacity={1} onPress={onClose} />
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: theme.colors.background }]}
        >
          <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />
          <View style={styles.headerRow}>
            <AppText variant="heading" weight="800">
              Transaction Details
            </AppText>
            <TouchableOpacity
              onPress={onClose}
              style={[
                styles.closeBtn,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
              ]}
              hitSlop={8}
            >
              <Ionicons name="close" size={20} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            <View
              style={[
                styles.amountHero,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
              ]}
            >
              <AppText
                variant="display"
                weight="800"
                style={{
                  color:
                    transaction.status === 'failed'
                      ? theme.colors.status.danger.text
                      : transaction.status === 'pending'
                        ? theme.colors.status.warning.text
                        : transaction.direction === 'credit'
                          ? theme.colors.status.success.text
                          : theme.colors.ink
                }}
              >
                {sign}
                {formatCurrencyINR(transaction.amount_paise, 2)}
              </AppText>
              <AppText variant="body" weight="700">
                {transaction.description}
              </AppText>
              <AppText variant="caption" color="secondary">
                {formatShopLocalDateTime(transaction.created_at, language)}
              </AppText>
            </View>

            <View
              style={[
                styles.card,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
              ]}
            >
              <DetailRow label="Transaction ID" value={transaction.id} />
              <DetailRow
                label="Transaction Type"
                value={transaction.entry_type.replace(/_/g, ' ')}
              />
              <DetailRow label="Status" value={transaction.status.toUpperCase()} />
              <DetailRow
                label="Balance Before"
                value={formatCurrencyINR(transaction.balance_before_paise, 2)}
              />
              <DetailRow
                label="Balance After"
                value={formatCurrencyINR(transaction.balance_after_paise, 2)}
              />
              <DetailRow
                label="Trimmly Cash Component"
                value={formatCurrencyINR(transaction.cash_component_paise, 2)}
              />
              <DetailRow
                label="Trimmly Credits Component"
                value={formatCurrencyINR(transaction.credits_component_paise, 2)}
              />
              {transaction.payment_method ? (
                <DetailRow
                  label="Payment Method"
                  value={transaction.payment_method.toUpperCase()}
                />
              ) : null}
              {transaction.related_booking_id ? (
                <DetailRow label="Booking Reference" value={transaction.related_booking_id} />
              ) : null}
              {transaction.payment_reference ? (
                <DetailRow label="Payment Reference" value={transaction.payment_reference} />
              ) : null}
            </View>

            <Button
              label="Help with this transaction"
              variant="outline"
              icon="help-circle-outline"
              onPress={() => onHelpWithTransaction(transaction)}
              fullWidth
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(33, 28, 24, 0.56)',
    justifyContent: 'flex-end'
  },
  dismissArea: {
    flex: 1
  },
  sheet: {
    backgroundColor: '#FAF8F3',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
    maxHeight: '86%'
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D6CBBF',
    marginBottom: 12
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#EAE2D6'
  },
  content: {
    gap: 14,
    paddingBottom: 12
  },
  amountHero: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EAE2D6',
    padding: 16,
    gap: 4
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EAE2D6',
    padding: 14,
    gap: 10
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12
  },
  valueText: {
    flexShrink: 1,
    textAlign: 'right'
  }
});
