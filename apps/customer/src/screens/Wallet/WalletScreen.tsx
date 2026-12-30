import React, { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type CustomerWallet,
  formatCurrencyINR,
  formatShopLocalDateTime,
  getAvailableWalletBalancePaise,
  type Language,
  translate,
  type WalletCreditGrant,
  type WalletLedgerEntry,
  type WalletSettings
} from '@quickcut/shared';
import {
  AppText,
  ChangeHighlight,
  ErrorBanner,
  useResponsiveLayout,
  usePreferences,
  useTheme
} from '@quickcut/ui';
import { TrimlyLogo } from '../../components/Brand';
import { TrimlyLoader } from '../../components/loading';
import { useTrimlyAnimationsOptional } from '../../components/animations';
import { AddMoneyModal } from './AddMoneyModal';
import { GiftCardsModal } from './GiftCardsModal';
import { TransactionDetailModal } from './TransactionDetailModal';

const WALLET_FAQS: ReadonlyArray<{ q: string; a: string }> = [
  {
    q: 'What is Trimmly Wallet?',
    a: 'Trimmly Wallet holds your Trimmly Cash and promotional Trimmly Credits in one place so you can pay Trimmly convenience fees quickly during booking.'
  },
  {
    q: 'What is Trimmly Cash?',
    a: 'Trimmly Cash is your customer-funded balance from verified wallet top-ups, redeemed gift cards, and eligible cash reversals. Trimmly Cash does not expire automatically.'
  },
  {
    q: 'What are Trimmly Credits?',
    a: 'Trimmly Credits are promotional or referral rewards issued under active Trimmly reward campaigns. They are used first toward eligible convenience fees.'
  },
  {
    q: 'How do I add money?',
    a: 'Tap "+ Add Money" on your wallet card, choose or enter an amount, pick your payment method, and complete verified payment checkout when recharge is enabled.'
  },
  {
    q: 'How do I pay booking fees using my wallet?',
    a: 'When booking a live queue ticket or appointment at a salon, choose Trimmly Wallet as your payment option for the convenience fee. Service charges are still paid directly to the salon.'
  },
  {
    q: 'What happens if my booking is cancelled?',
    a: 'For an eligible cancelled booking, Trimmly restores the exact Trimmly Cash and Trimmly Credits allocation used for that convenience fee.'
  },
  {
    q: 'Do promotional credits expire?',
    a: 'Yes. Promotional Trimmly Credits carry an expiry date shown on your wallet screen. Customer-funded Trimmly Cash does not expire automatically.'
  },
  {
    q: 'Can I withdraw wallet money?',
    a: 'No. Trimmly Wallet balances cannot be withdrawn to a bank account or transferred to another customer.'
  },
  {
    q: 'How do I redeem a gift card?',
    a: 'Open Gift Cards from your wallet screen, enter your gift card code, and confirm to add its value to your Trimmly Wallet.'
  },
  {
    q: 'What should I do if money was deducted but my balance was not updated?',
    a: 'Pending payments are verified automatically via server reconciliation. Open the transaction in Wallet Activity and tap "Help with this transaction" to contact support.'
  }
];

interface WalletScreenProps {
  customerId?: string;
  wallet: CustomerWallet | null;
  settings: WalletSettings;
  activeGrants: readonly WalletCreditGrant[];
  transactions: readonly WalletLedgerEntry[];
  loadingWallet: boolean;
  loadingTransactions: boolean;
  walletError: string | null;
  hasMore: boolean;
  onBack: () => void;
  onRefresh: () => Promise<void> | void;
  onLoadMore: (category: 'all' | 'cash' | 'credits') => Promise<void> | void;
  onOpenSupportForTxn?: (txn: WalletLedgerEntry) => void;
}

export function WalletScreen({
  customerId,
  wallet,
  settings,
  activeGrants,
  transactions,
  loadingWallet,
  loadingTransactions,
  walletError,
  hasMore,
  onBack,
  onRefresh,
  onLoadMore,
  onOpenSupportForTxn
}: WalletScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { display } = usePreferences();
  const language: Language = display.language;

  const [activityTab, setActivityTab] = useState<'all' | 'cash' | 'credits'>('all');
  const [addMoneyVisible, setAddMoneyVisible] = useState(false);
  const [giftCardsVisible, setGiftCardsVisible] = useState(false);
  const [selectedTxn, setSelectedTxn] = useState<WalletLedgerEntry | null>(null);
  const [expandedFaq, setExpandedFaq] = useState<number | null>(null);
  const [hidden, setHidden] = useState(true);
  const { stack } = useResponsiveLayout();
  const ta = language === 'ta';
  const money = (paise: number) => (hidden ? '••••••' : formatCurrencyINR(paise, 2));
  const previous = React.useRef<{ walletId: string; entries: readonly WalletLedgerEntry[] } | null>(
    null
  );
  const [refreshing, setRefreshing] = useState(false);
  const anim = useTrimlyAnimationsOptional();

  // Treat the first loaded page as history. Older pages appended to it must
  // never celebrate a past transaction as a fresh credit.
  React.useEffect(() => {
    if (!anim || !wallet || loadingWallet || walletError) return;
    const before = previous.current;
    previous.current = { walletId: wallet.id, entries: transactions };
    if (!before || before.walletId !== wallet.id || before.entries === transactions) return;
    if (
      transactions.length > before.entries.length &&
      before.entries.length &&
      before.entries.every((entry, i) => entry === transactions[i])
    )
      return;
    const seen = new Map(before.entries.map(entry => [entry.id, entry.status]));
    const newest = before.entries.reduce(
      (max, entry) => Math.max(max, Date.parse(entry.created_at) || 0),
      0
    );
    for (const entry of transactions.slice().reverse()) {
      if (
        entry.wallet_id !== wallet.id ||
        entry.customer_id !== wallet.customer_id ||
        seen.get(entry.id) === 'completed'
      )
        continue;
      if (!seen.has(entry.id) && !(Date.parse(entry.created_at) >= newest)) continue;
      if (
        !Number.isSafeInteger(entry.amount_paise) ||
        entry.amount_paise <= 0 ||
        !Number.isSafeInteger(entry.balance_after_paise) ||
        !Number.isSafeInteger(entry.balance_before_paise)
      )
        continue;
      if (entry.direction !== 'credit' || entry.status !== 'completed') continue;
      if (
        entry.entry_type !== 'promo_credit' &&
        entry.entry_type !== 'referral_reward_credit' &&
        entry.entry_type !== 'booking_refund_credit' &&
        entry.entry_type !== 'gift_card_redeem' &&
        entry.entry_type !== 'topup_credit'
      ) {
        continue;
      }
      const kind =
        entry.entry_type === 'topup_credit'
          ? 'recharge'
          : entry.entry_type === 'booking_refund_credit'
            ? 'refund'
            : entry.entry_type === 'referral_reward_credit'
              ? 'referral'
              : 'reward';
      void anim.enqueueWalletCoin({
        eventId:
          entry.entry_type === 'topup_credit' && entry.idempotency_key
            ? entry.idempotency_key
            : entry.id,
        kind,
        previousBalancePaise: entry.balance_before_paise,
        addedPaise: entry.amount_paise,
        newBalancePaise: entry.balance_after_paise,
        componentLabel: entry.credits_component_paise > 0 ? 'Promotional Credits' : 'Trimmly Cash'
      });
    }
  }, [anim, transactions, wallet, loadingWallet, walletError]);

  const availablePaise = getAvailableWalletBalancePaise(wallet);

  const filteredTxns = useMemo(() => {
    if (activityTab === 'cash') {
      return transactions.filter(t => t.cash_component_paise > 0);
    }
    if (activityTab === 'credits') {
      return transactions.filter(t => t.credits_component_paise > 0);
    }
    return transactions;
  }, [activityTab, transactions]);

  const nearestExpiry = useMemo(() => {
    if (activeGrants.length === 0) return null;
    return activeGrants[0].expires_at;
  }, [activeGrants]);

  const handlePullRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <View
      style={[
        styles.root,
        { paddingTop: Math.max(insets.top, 8), backgroundColor: theme.colors.background }
      ]}
    >
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor:
              theme.mode === 'dark' ? theme.colors.headerBackground : theme.colors.background,
            borderBottomColor: theme.colors.border
          }
        ]}
      >
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={ta ? 'பின்செல்' : 'Back'}
          onPress={onBack}
          style={[
            styles.backBtn,
            {
              backgroundColor: theme.colors.elevatedSurface,
              borderColor: theme.colors.border
            }
          ]}
          hitSlop={8}
        >
          <Ionicons
            name="arrow-back"
            size={22}
            color={theme.mode === 'dark' ? theme.colors.accent : theme.colors.text}
          />
        </TouchableOpacity>
        <AppText
          variant="heading"
          weight="800"
          style={[styles.headerTitle, { color: theme.colors.text }]}
        >
          {translate('wallet.title', language)}
        </AppText>
        {settings.gift_cards_enabled && settings.operating_mode !== 'free' ? (
          <TouchableOpacity
            onPress={() => setGiftCardsVisible(true)}
            style={[styles.buyGiftBtn, { backgroundColor: theme.colors.accent }]}
            activeOpacity={0.8}
          >
            <Ionicons name="gift-outline" size={14} color={theme.colors.accentForeground} />
            <AppText variant="micro" weight="800" style={{ color: theme.colors.accentForeground }}>
              Buy Gift Card
            </AppText>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onPress={() => setGiftCardsVisible(true)}
            style={[
              styles.redeemChipBtn,
              {
                backgroundColor: theme.mode === 'dark' ? theme.colors.elevatedSurface : '#FFFFFF',
                borderColor: theme.colors.accent
              }
            ]}
            activeOpacity={0.8}
          >
            <Ionicons
              name="gift-outline"
              size={14}
              color={theme.mode === 'dark' ? theme.colors.accent : '#3D2118'}
            />
            <AppText
              variant="micro"
              weight="800"
              style={{ color: theme.mode === 'dark' ? theme.colors.accent : '#3D2118' }}
            >
              {translate('wallet.gift_card', language)}
            </AppText>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handlePullRefresh()}
            tintColor={theme.colors.accent}
            colors={[theme.colors.accent]}
          />
        }
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 32 }
        ]}
      >
        {/* Operating Mode Notice */}
        {settings.operating_mode === 'sandbox' ? (
          <View
            style={[
              styles.sandboxBanner,
              {
                backgroundColor: theme.colors.status.warning.bg,
                borderColor: theme.colors.status.warning.border,
                borderWidth: 1
              }
            ]}
          >
            <Ionicons name="flask-outline" size={15} color={theme.colors.status.warning.text} />
            <AppText
              variant="caption"
              weight="700"
              style={{ color: theme.colors.status.warning.text }}
            >
              Test Mode — Sandbox wallet records only
            </AppText>
          </View>
        ) : null}

        {walletError && !wallet ? (
          <ErrorBanner message={walletError} onRetry={() => void onRefresh()} />
        ) : null}

        {/* Main Bank-Card-Style Wallet Card (>= 180dp) */}
        <View style={styles.walletCard}>
          <TrimlyLogo variant="watermark" size={140} opacity={0.12} style={styles.cardWatermark} />
          <View style={styles.cardTopRow}>
            <View style={styles.cardBrandRow}>
              <TrimlyLogo variant="transparent" size={24} accessibilityLabel="Trimmly Wallet" />
              <AppText variant="subheading" weight="800" style={{ color: '#FFFFFF' }}>
                {translate('wallet.title', language)}
              </AppText>
            </View>
            {settings.operating_mode === 'free' ? (
              <View style={styles.modePill}>
                <AppText variant="micro" weight="800" style={{ color: '#3D2118' }}>
                  ₹0 FEE MODE
                </AppText>
              </View>
            ) : null}
          </View>

          <View style={styles.balanceCenter}>
            <View style={styles.balanceHeading}>
              <AppText variant="micro" weight="700" style={styles.availableLabel}>
                {translate('wallet.available_balance', language).toUpperCase()}
              </AppText>
              <TouchableOpacity
                style={styles.privacy}
                accessibilityRole="button"
                accessibilityLabel={
                  hidden
                    ? ta
                      ? 'இருப்பைக் காட்டு'
                      : 'Show balance'
                    : ta
                      ? 'இருப்பை மறை'
                      : 'Hide balance'
                }
                onPress={() => setHidden(value => !value)}
              >
                <Ionicons
                  name={hidden ? 'eye-outline' : 'eye-off-outline'}
                  color="#FFF9F2"
                  size={21}
                />
              </TouchableOpacity>
            </View>
            {loadingWallet && !wallet ? (
              <TrimlyLoader
                type="inline"
                context="wallet"
                size={28}
                showMessage={false}
                colorOverride="#E7BB68"
                darkModeOverride
                style={{ marginVertical: 8 }}
              />
            ) : !wallet ? (
              <AppText variant="heading" weight="800" style={{ color: '#FDE68A' }}>
                Unavailable
              </AppText>
            ) : (
              <ChangeHighlight changeKey={hidden ? 0 : availablePaise}>
                <AppText
                  variant="display"
                  weight="700"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={styles.balanceValue}
                >
                  {money(availablePaise)}
                </AppText>
              </ChangeHighlight>
            )}
          </View>

          <View style={styles.cardBottomRow}>
            <TouchableOpacity
              style={styles.addMoneyBtn}
              onPress={() => setAddMoneyVisible(true)}
              activeOpacity={0.88}
            >
              <Ionicons name="add" size={18} color="#3D2118" />
              <AppText variant="caption" weight="800" style={{ color: '#3D2118' }}>
                {translate('wallet.add_money', language)}
              </AppText>
            </TouchableOpacity>
            {wallet && wallet.frozen_paise > 0 ? (
              <AppText variant="micro" style={{ color: '#DCCCB8' }}>
                Frozen: {money(wallet.frozen_paise)}
              </AppText>
            ) : null}
          </View>
        </View>

        {/* Two Separate Wallet Balances (Side-by-Side) */}
        <View style={[styles.splitRow, stack && { flexDirection: 'column' }]}>
          <View
            style={[
              styles.splitCard,
              stack && { flex: 0 },
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
            ]}
          >
            <View style={styles.splitHeader}>
              <Ionicons name="cash-outline" size={18} color={theme.colors.ink} />
              <AppText variant="caption" weight="800" style={{ color: theme.colors.ink }}>
                {translate('wallet.cash', language)}
              </AppText>
            </View>
            <AppText variant="heading" weight="800" style={{ color: theme.colors.text }}>
              {wallet ? money(wallet.cash_paise) : '—'}
            </AppText>
            <AppText variant="micro" color="secondary">
              Money added to your wallet. Never expires automatically.
            </AppText>
          </View>

          <View
            style={[
              styles.splitCard,
              stack && { flex: 0 },
              { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
            ]}
          >
            <View style={styles.splitHeader}>
              <Ionicons name="sparkles-outline" size={18} color={theme.colors.ink} />
              <AppText variant="caption" weight="700" style={{ color: theme.colors.ink }}>
                {translate('wallet.credits', language)}
              </AppText>
            </View>
            <AppText variant="heading" weight="800" style={{ color: theme.colors.text }}>
              {wallet ? money(wallet.credits_paise) : '—'}
            </AppText>
            <AppText variant="micro" color="secondary">
              {nearestExpiry
                ? `Rewards & promo credits • Next expiry ${formatShopLocalDateTime(nearestExpiry, language)}`
                : 'Rewards and promotional credits.'}
            </AppText>
          </View>
        </View>

        {/* Wallet Activity */}
        <View style={styles.section}>
          <AppText variant="subheading" weight="800">
            {translate('wallet.activity', language)}
          </AppText>

          <View style={styles.tabsRow}>
            {(
              [
                { key: 'all', label: ta ? 'அனைத்தும்' : 'All' },
                { key: 'cash', label: translate('wallet.cash', language) },
                { key: 'credits', label: translate('wallet.credits', language) }
              ] as const
            ).map(tab => {
              const active = activityTab === tab.key;
              return (
                <TouchableOpacity
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  key={tab.key}
                  style={[
                    styles.tabPill,
                    {
                      backgroundColor: active
                        ? theme.colors.activeTabBackground
                        : theme.colors.surface,
                      borderColor: active ? theme.colors.activeTabBackground : theme.colors.border
                    }
                  ]}
                  onPress={() => setActivityTab(tab.key)}
                  activeOpacity={0.8}
                >
                  <AppText
                    variant="caption"
                    weight={active ? '800' : '700'}
                    style={{
                      color: active ? theme.colors.activeTabText : theme.colors.textSecondary
                    }}
                  >
                    {tab.label}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>

          {filteredTxns.length === 0 ? (
            <View
              style={[
                styles.emptyBox,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
              ]}
            >
              <Ionicons name="receipt-outline" size={28} color={theme.colors.textMuted} />
              <AppText variant="body" weight="700" color="secondary">
                No wallet transactions yet.
              </AppText>
            </View>
          ) : (
            <View
              style={[
                styles.txnList,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
              ]}
            >
              {filteredTxns.map(txn => {
                const isCredit = txn.direction === 'credit';
                const amountColor =
                  txn.status === 'failed'
                    ? theme.colors.status.danger.text
                    : txn.status === 'pending'
                      ? theme.colors.status.warning.text
                      : isCredit
                        ? theme.colors.status.success.text
                        : theme.colors.status.danger.text;
                return (
                  <TouchableOpacity
                    accessibilityRole="button"
                    key={txn.id}
                    style={[styles.txnRow, { borderBottomColor: theme.colors.border }]}
                    onPress={() => setSelectedTxn(txn)}
                    activeOpacity={0.78}
                  >
                    <View style={[styles.txnIcon, { backgroundColor: theme.colors.surfaceMuted }]}>
                      <Ionicons
                        name={isCredit ? 'arrow-down-outline' : 'arrow-up-outline'}
                        size={18}
                        color={amountColor}
                      />
                    </View>
                    <View style={styles.txnInfo}>
                      <AppText variant="body" weight="600" numberOfLines={2}>
                        {txn.description}
                      </AppText>
                      <AppText variant="micro" color="secondary">
                        {formatShopLocalDateTime(txn.created_at, language)} •{' '}
                        {txn.status.toUpperCase()}
                      </AppText>
                    </View>
                    <AppText
                      variant="body"
                      weight="700"
                      style={{ color: amountColor, fontVariant: ['tabular-nums'], flexShrink: 1 }}
                    >
                      {isCredit ? '+' : '-'}
                      {formatCurrencyINR(txn.amount_paise, 2)}
                    </AppText>
                  </TouchableOpacity>
                );
              })}

              {hasMore ? (
                <TouchableOpacity
                  style={styles.loadMoreBtn}
                  onPress={() => void onLoadMore(activityTab)}
                  disabled={loadingTransactions}
                >
                  {loadingTransactions ? (
                    <TrimlyLoader type="inline" context="wallet" size={26} showMessage={false} />
                  ) : (
                    <AppText variant="caption" weight="700" style={{ color: theme.colors.ink }}>
                      Load More Transactions
                    </AppText>
                  )}
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </View>

        {/* Accordion FAQ Section */}
        <View style={styles.section}>
          <AppText variant="subheading" weight="800">
            {translate('wallet.faq', language)}
          </AppText>
          <View style={styles.faqList}>
            {WALLET_FAQS.map((item, idx) => {
              const isOpen = expandedFaq === idx;
              return (
                <TouchableOpacity
                  key={item.q}
                  style={[
                    styles.faqCard,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }
                  ]}
                  onPress={() => setExpandedFaq(isOpen ? null : idx)}
                  activeOpacity={0.8}
                >
                  <View style={styles.faqHeader}>
                    <AppText
                      variant="caption"
                      weight="700"
                      style={[styles.faqQ, { color: theme.colors.text }]}
                    >
                      {idx + 1}. {item.q}
                    </AppText>
                    <Ionicons
                      name={isOpen ? 'chevron-up' : 'chevron-down'}
                      size={16}
                      color={theme.colors.textSecondary}
                    />
                  </View>
                  {isOpen ? (
                    <AppText variant="caption" color="secondary" style={styles.faqA}>
                      {item.a}
                    </AppText>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </ScrollView>

      <AddMoneyModal
        visible={addMoneyVisible}
        hideBalance={hidden}
        availableBalancePaise={availablePaise}
        settings={settings}
        language={language}
        onClose={() => setAddMoneyVisible(false)}
        onOrderCreated={() => void onRefresh()}
      />

      <GiftCardsModal
        visible={giftCardsVisible}
        customerId={customerId}
        settings={settings}
        onClose={() => setGiftCardsVisible(false)}
        onRedeemed={() => void onRefresh()}
      />

      <TransactionDetailModal
        transaction={selectedTxn}
        language={language}
        onClose={() => setSelectedTxn(null)}
        onHelpWithTransaction={txn => {
          setSelectedTxn(null);
          onOpenSupportForTxn?.(txn);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1
  },
  header: {
    flexWrap: 'wrap',
    rowGap: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1
  },
  backBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1
  },
  headerTitle: { flexBasis: 132, flexGrow: 1, flexShrink: 1, marginLeft: 10 },
  buyGiftBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E7BB68',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7
  },
  redeemChipBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7
  },
  scrollContent: {
    padding: 16,
    gap: 16
  },
  sandboxBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9
  },
  walletCard: {
    minHeight: 188,
    backgroundColor: '#3D2118',
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#E7BB68',
    padding: 18,
    justifyContent: 'space-between',
    overflow: 'hidden'
  },
  cardWatermark: {
    position: 'absolute',
    right: -18,
    bottom: -18
  },
  cardTopRow: {
    flexWrap: 'wrap',
    rowGap: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  cardBrandRow: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  modePill: {
    backgroundColor: '#E7BB68',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3
  },
  balanceHeading: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  privacy: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  balanceCenter: {
    marginVertical: 10,
    gap: 2
  },
  availableLabel: { flexShrink: 1, color: '#E7BB68', letterSpacing: 0.9 },
  balanceValue: { fontVariant: ['tabular-nums'], color: '#FFFFFF', fontSize: 32, lineHeight: 38 },
  cardBottomRow: {
    flexWrap: 'wrap',
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  addMoneyBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E7BB68',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9
  },
  splitRow: {
    flexDirection: 'row',
    gap: 10
  },
  splitCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EAE2D6',
    padding: 14,
    gap: 6
  },
  splitHeader: { flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center', gap: 6 },
  section: {
    gap: 10
  },
  tabsRow: { flexWrap: 'wrap', flexDirection: 'row', gap: 8 },
  tabPill: {
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D6CBBF',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7
  },
  tabPillActive: {
    backgroundColor: '#3D2118',
    borderColor: '#3D2118'
  },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EAE2D6',
    padding: 24,
    alignItems: 'center',
    gap: 8
  },
  txnList: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EAE2D6',
    overflow: 'hidden'
  },
  txnRow: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3EEE6'
  },
  txnIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#FAF8F3',
    alignItems: 'center',
    justifyContent: 'center'
  },
  txnInfo: { flexBasis: 120, flexGrow: 1, flexShrink: 1, gap: 2 },
  loadMoreBtn: {
    alignItems: 'center',
    paddingVertical: 12
  },
  faqList: {
    gap: 8
  },
  faqCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#EAE2D6',
    padding: 14,
    gap: 6
  },
  faqHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10
  },
  faqQ: {
    flex: 1,
    color: '#211C18'
  },
  faqA: {
    lineHeight: 19
  }
});
