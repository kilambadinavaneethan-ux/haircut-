import React from 'react';
import { StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatCompactRupees, formatCurrencyIndianPaise, type Language } from '@quickcut/shared';
import { AppText, useTheme } from '@quickcut/ui';
import { TrimlyLogo } from '../../components/Brand';

export interface WalletCheckoutCardProps {
  cashAvailablePaise: number;
  creditsAvailablePaise: number;
  maxEligiblePaise: number;
  appliedPaise: number;
  creditsAppliedPaise: number;
  cashAppliedPaise: number;
  remainingWalletAfterPaise: number;
  useWallet: boolean;
  customAmountText: string;
  validationError: string | null;
  customAmountEnabled?: boolean;
  disabled?: boolean;
  language?: Language;
  onToggleUseWallet: () => void;
  onChangeCustomAmount: (raw: string) => void;
  onUseMax: () => void;
  onClear: () => void;
  onOpenAddMoney?: () => void;
}

/**
 * Compact Trimmly Wallet payment selector rendered inside the main scrollable checkout content.
 * Uses chocolate-brown & gold theme in both Light and Dark Mode; zero nested scrolling.
 */
export function WalletCheckoutCard({
  cashAvailablePaise,
  creditsAvailablePaise,
  maxEligiblePaise,
  appliedPaise,
  creditsAppliedPaise,
  cashAppliedPaise,
  remainingWalletAfterPaise,
  useWallet,
  customAmountText,
  validationError,
  customAmountEnabled = true,
  disabled = false,
  language = 'en',
  onToggleUseWallet,
  onChangeCustomAmount,
  onUseMax,
  onClear,
  onOpenAddMoney
}: WalletCheckoutCardProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const totalBalance = cashAvailablePaise + creditsAvailablePaise;
  const hasBalance = totalBalance > 0;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: useWallet ? (isDark ? '#2B1C14' : '#FBF4E6') : theme.colors.surface,
          borderColor: useWallet ? theme.colors.accent : theme.colors.border
        }
      ]}
    >
      {/* Main Header Toggle Row */}
      <TouchableOpacity
        activeOpacity={disabled ? 1 : 0.8}
        disabled={disabled}
        onPress={onToggleUseWallet}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: useWallet, disabled }}
        accessibilityLabel={`Use Trimmly Wallet, available ${formatCurrencyIndianPaise(totalBalance, { decimals: 2 })}`}
        style={styles.headerRow}
      >
        <View style={styles.brandCol}>
          <View style={styles.titleRow}>
            <TrimlyLogo variant="transparent" size={19} />
            <AppText variant="caption" weight="800" color="primary">
              {language === 'ta' ? 'Trimmly பணப்பை' : 'Trimmly Wallet'}
            </AppText>
          </View>
          <AppText variant="micro" color="secondary">
            {language === 'ta' ? 'இருப்பு:' : 'Available:'}{' '}
            <AppText variant="micro" weight="700" color="primary">
              {formatCurrencyIndianPaise(totalBalance, { decimals: 2 })}
            </AppText>
          </AppText>
          <AppText variant="micro" color="muted">
            Cash {formatCurrencyIndianPaise(cashAvailablePaise, { decimals: 2 })} · Credits{' '}
            {formatCurrencyIndianPaise(creditsAvailablePaise, { decimals: 2 })}
          </AppText>
        </View>

        <View style={styles.toggleCol}>
          <View
            style={[
              styles.checkbox,
              {
                backgroundColor: useWallet ? theme.colors.accent : 'transparent',
                borderColor: useWallet ? theme.colors.accent : theme.colors.borderStrong
              }
            ]}
          >
            {useWallet ? <Ionicons name="checkmark" size={14} color="#21130D" /> : null}
          </View>
          <AppText variant="micro" weight="700" color={useWallet ? 'primary' : 'secondary'}>
            {language === 'ta' ? 'பயன்படுத்து' : 'Use'}
          </AppText>
        </View>
      </TouchableOpacity>

      {/* Active Wallet Controls (Custom Amount, Max, Clear, Add Money) */}
      {useWallet ? (
        <View style={[styles.controlsBox, { borderTopColor: theme.colors.border }]}>
          {hasBalance ? (
            <>
              <View style={styles.appliedRow}>
                <AppText variant="micro" color="secondary">
                  {appliedPaise > 0
                    ? `Applying ${formatCompactRupees(appliedPaise)} (Credits ${formatCompactRupees(creditsAppliedPaise)} · Cash ${formatCompactRupees(cashAppliedPaise)})`
                    : 'No wallet amount applied yet'}
                </AppText>
              </View>
              <AppText variant="micro" color="muted">
                Remaining wallet balance:{' '}
                {formatCurrencyIndianPaise(remainingWalletAfterPaise, { decimals: 2 })}
              </AppText>

              {customAmountEnabled && maxEligiblePaise > 0 ? (
                <View style={styles.customRow}>
                  <View
                    style={[
                      styles.inputWrap,
                      {
                        backgroundColor: theme.colors.inputBackground,
                        borderColor: validationError
                          ? theme.colors.status.danger.solid
                          : theme.colors.border
                      }
                    ]}
                  >
                    <AppText variant="caption" weight="700" color="secondary">
                      ₹
                    </AppText>
                    <TextInput
                      value={customAmountText}
                      onChangeText={onChangeCustomAmount}
                      keyboardType="decimal-pad"
                      placeholder={String(maxEligiblePaise / 100)}
                      placeholderTextColor={theme.colors.placeholder}
                      style={[styles.input, { color: theme.colors.text }]}
                      accessibilityLabel="Custom wallet amount in rupees"
                    />
                  </View>

                  <TouchableOpacity
                    onPress={onUseMax}
                    style={[styles.chipBtn, { borderColor: theme.colors.accent }]}
                  >
                    <AppText variant="micro" weight="800" color="primary">
                      Max
                    </AppText>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={onClear}
                    style={[styles.chipBtn, { borderColor: theme.colors.border }]}
                  >
                    <AppText variant="micro" weight="700" color="secondary">
                      Clear
                    </AppText>
                  </TouchableOpacity>
                </View>
              ) : null}

              {validationError ? (
                <AppText variant="micro" color="danger">
                  {validationError}
                </AppText>
              ) : null}
            </>
          ) : (
            <View style={styles.emptyBalanceRow}>
              <AppText variant="micro" color="secondary" style={{ flex: 1 }}>
                Your wallet balance is ₹0. Add money to pay instantly.
              </AppText>
              {onOpenAddMoney ? (
                <TouchableOpacity onPress={onOpenAddMoney} style={styles.addBtn}>
                  <AppText variant="micro" weight="800" style={{ color: '#21130D' }}>
                    Add Money
                  </AppText>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  brandCol: {
    flex: 1,
    gap: 2
  },
  titleRow: { flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center', gap: 6 },
  toggleCol: {
    alignItems: 'center',
    gap: 2,
    minWidth: 44
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  controlsBox: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    gap: 6
  },
  appliedRow: {
    flexWrap: 'wrap',
    gap: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  customRow: { flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center', gap: 6 },
  inputWrap: {
    flexBasis: 120,
    flexGrow: 1,
    flexShrink: 1,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  input: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    paddingVertical: 0
  },
  chipBtn: {
    minHeight: 48,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  emptyBalanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  addBtn: {
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: '#E4BA68',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6
  }
});
