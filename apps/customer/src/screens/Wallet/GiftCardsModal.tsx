import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatCurrencyINR, type WalletGiftCard, type WalletSettings } from '@quickcut/shared';
import { AppText, Button, ErrorBanner, useTheme } from '@quickcut/ui';
import { TrimlyLoader } from '../../components/loading';
import { fetchCustomerGiftCards, redeemGiftCardCode } from '../../services/walletService';

interface GiftCardsModalProps {
  visible: boolean;
  customerId?: string;
  settings: WalletSettings;
  onClose: () => void;
  onRedeemed: () => void;
}

export function GiftCardsModal({
  visible,
  customerId,
  settings,
  onClose,
  onRedeemed
}: GiftCardsModalProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [codeInput, setCodeInput] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [loadingCards, setLoadingCards] = useState(false);
  const [cards, setCards] = useState<WalletGiftCard[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !customerId) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoadingCards(true);
    void fetchCustomerGiftCards(customerId)
      .then(setCards)
      .catch(() => setCards([]))
      .finally(() => setLoadingCards(false));
  }, [visible, customerId]);

  const handleRedeem = async () => {
    const trimmed = codeInput.trim();
    if (trimmed.length < 6) {
      setErrorMsg('Enter a valid gift card code.');
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setRedeeming(true);
    try {
      const res = await redeemGiftCardCode(trimmed);
      setCodeInput('');
      setSuccessMsg(`${formatCurrencyINR(res.amount_paise, 2)} added to your Trimmly Wallet!`);
      onRedeemed();
      if (customerId) {
        const updated = await fetchCustomerGiftCards(customerId).catch(() => cards);
        setCards(updated);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not redeem gift card.');
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={styles.dismissArea} activeOpacity={1} onPress={onClose} />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.kavWrap}
        >
          <View
            accessibilityViewIsModal
            style={[
              styles.sheet,
              {
                backgroundColor: theme.colors.background,
                paddingBottom: Math.max(insets.bottom, 16) + 8
              }
            ]}
          >
            <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />
            <View style={styles.headerRow}>
              <AppText variant="heading" weight="800">
                Trimmly Gift Cards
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

            <ScrollView
              automaticallyAdjustKeyboardInsets
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.content}
            >
              {/* Original Trimmly Gift Card Preview */}
              <View style={styles.previewCard}>
                <View style={styles.previewBadge}>
                  <Ionicons name="gift-outline" size={16} color="#C9A968" />
                  <AppText variant="micro" weight="800" style={{ color: '#C9A968' }}>
                    TRIMMLY GIFT CARD
                  </AppText>
                </View>
                <AppText variant="subheading" weight="800" style={{ color: '#FFFFFF' }}>
                  Your style. Your time.
                </AppText>
                <AppText variant="caption" style={{ color: '#E7DAC6' }}>
                  Redeemable toward Trimmly convenience fees across eligible salons.
                </AppText>
              </View>

              {/* Redeem Gift Card */}
              <View
                style={[
                  styles.cardBox,
                  { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                ]}
              >
                <AppText variant="subheading" weight="700">
                  Redeem Gift Card
                </AppText>
                <TextInput
                  value={codeInput}
                  onChangeText={t => {
                    setCodeInput(t.toUpperCase());
                    setErrorMsg(null);
                  }}
                  placeholder="Enter gift card code"
                  placeholderTextColor={theme.colors.textMuted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  style={[
                    styles.codeInput,
                    {
                      backgroundColor: theme.colors.surfaceMuted,
                      borderColor: theme.colors.border,
                      color: theme.colors.text
                    }
                  ]}
                />
                {errorMsg ? <ErrorBanner message={errorMsg} /> : null}
                {successMsg ? (
                  <View
                    style={[
                      styles.successBox,
                      {
                        backgroundColor: theme.colors.status.success.bg,
                        borderColor: theme.colors.status.success.border,
                        borderWidth: 1
                      }
                    ]}
                  >
                    <AppText variant="caption" style={{ color: theme.colors.status.success.text }}>
                      {successMsg}
                    </AppText>
                  </View>
                ) : null}
                <Button
                  label={redeeming ? 'Redeeming...' : 'Confirm Redeem'}
                  onPress={() => void handleRedeem()}
                  disabled={redeeming || codeInput.trim().length < 6}
                  fullWidth
                />
              </View>

              {/* Buy Gift Card (Server feature-flag controlled) */}
              {settings.gift_cards_enabled && settings.operating_mode !== 'free' ? (
                <View
                  style={[
                    styles.cardBox,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                  ]}
                >
                  <AppText variant="subheading" weight="700">
                    Buy Gift Card
                  </AppText>
                  <AppText variant="caption" color="secondary">
                    Gift card denominations: ₹50, ₹100, ₹200, ₹500 via verified payment checkout.
                  </AppText>
                </View>
              ) : (
                <View
                  style={[
                    styles.disabledNotice,
                    {
                      backgroundColor: theme.colors.surfaceMuted,
                      borderColor: theme.colors.border,
                      borderWidth: 1
                    }
                  ]}
                >
                  <Ionicons name="lock-closed-outline" size={16} color={theme.colors.ink} />
                  <AppText variant="caption" style={{ color: theme.colors.textSecondary, flex: 1 }}>
                    Gift card purchases are disabled until payment and compliance approval are
                    enabled.
                  </AppText>
                </View>
              )}

              {/* My Gift Cards & History */}
              <View style={styles.section}>
                <AppText variant="caption" color="secondary" weight="700">
                  MY GIFT CARDS & HISTORY
                </AppText>
                {loadingCards ? (
                  <TrimlyLoader type="inline" context="wallet" size={28} showMessage={false} />
                ) : cards.length === 0 ? (
                  <AppText variant="caption" color="secondary">
                    No gift cards found yet.
                  </AppText>
                ) : (
                  cards.map(c => (
                    <View
                      key={c.id}
                      style={[
                        styles.historyRow,
                        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                      ]}
                    >
                      <View>
                        <AppText variant="body" weight="700">
                          •••• {c.last4}
                        </AppText>
                        <AppText variant="caption" color="secondary">
                          Status: {c.status.toUpperCase()}
                        </AppText>
                      </View>
                      <AppText variant="body" weight="800" style={{ color: theme.colors.ink }}>
                        {formatCurrencyINR(c.amount_paise, 2)}
                      </AppText>
                    </View>
                  ))
                )}
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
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
  kavWrap: {
    width: '100%',
    flexShrink: 1,
    justifyContent: 'flex-end'
  },
  sheet: {
    backgroundColor: '#FAF8F3',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
    maxHeight: '88%'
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
  previewCard: {
    backgroundColor: '#3B2115',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#C9A968',
    padding: 16,
    gap: 6
  },
  previewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  cardBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EAE2D6',
    padding: 14,
    gap: 10
  },
  codeInput: {
    borderWidth: 1,
    borderColor: '#D6CBBF',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 15,
    fontWeight: '700',
    color: '#211C18',
    backgroundColor: '#FAF8F3'
  },
  successBox: {
    backgroundColor: '#DCFCE7',
    borderRadius: 10,
    padding: 10
  },
  disabledNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFE9DF',
    borderRadius: 12,
    padding: 12
  },
  section: {
    gap: 8
  },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EAE2D6',
    padding: 12
  }
});
