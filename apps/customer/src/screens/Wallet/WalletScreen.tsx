import React, { useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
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
import { AppText, ErrorBanner, TrimlyLogo, usePreferences } from '@quickcut/ui';
import { TrimlyLoader } from '../../components/loading';
import { useTrimlyAnimationsOptional } from '../../components/animations';
import { AddMoneyModal } from './AddMoneyModal';
import { GiftCardsModal } from './GiftCardsModal';
import { TransactionDetailModal } from './TransactionDetailModal';

const WALLET_FAQS: ReadonlyArray<{ q: string; a: string }> = [
  {
    q: 'What is Trimly Wallet?',
    a: 'Trimly Wallet holds your Trimly Cash and promotional Trimly Credits in one place so you can pay Trimly convenience fees quickly during booking.'
  },
  {
    q: 'What is Trimly Cash?',
    a: 'Trimly Cash is your customer-funded balance from verified wallet top-ups, redeemed gift cards, and eligible cash reversals. Trimly Cash does not expire automatically.'
  },
  {
    q: 'What are Trimly Credits?',
    a: 'Trimly Credits are promotional or referral rewards issued under active Trimly reward campaigns. They are used first toward eligible convenience fees.'
  },
  {
    q: 'How do I add money?',
    a: 'Tap "+ Add Money" on your wallet card, choose or enter an amount, pick your payment method, and complete verified payment checkout when recharge is enabled.'
  },
  {
    q: 'How do I pay booking fees using my wallet?',
    a: 'When booking a live queue ticket or appointment at a salon, choose Trimly Wallet as your payment option for the convenience fee. Service charges are still paid directly to the salon.'
  },
  {
    q: 'What happens if my booking is cancelled?',
    a: 'For an eligible cancelled booking, Trimly restores the exact Trimly Cash and Trimly Credits allocation used for that convenience fee.'
  },
  {
    q: 'Do promotional credits expire?',
    a: 'Yes. Promotional Trimly Credits carry an expiry date shown on your wallet screen. Customer-funded Trimly Cash does not expire automatically.'
  },
  {
    q: 'Can I withdraw wallet money?',
    a: 'No. Trimly Wallet balances cannot be withdrawn to a bank account or transferred to another customer.'
  },
  {
    q: 'How do I redeem a gift card?',
    a: 'Open Gift Cards from your wallet screen, enter your gift card code, and confirm to add its value to your Trimly Wallet.'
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
  const insets = useSafeAreaInsets();
  const { display } = usePreferences();
  const language: Language = display.language;

  const [activityTab, setActivityTab] = useState<'all' | 'cash' | 'credits'>('all');
  const [addMoneyVisible, setAddMoneyVisible] = useState(false);
  const [giftCardsVisible, setGiftCardsVisible] = useState(false);
  const [selectedTxn, setSelectedTxn] = useState<WalletLedgerEntry | null>(null);
  const [expandedFaq, setExpandedFaq] = useState<number | null>(0);
  const [refreshing, setRefreshing] = useState(false);
  const anim = useTrimlyAnimationsOptional();

  // Trigger Golden Coin Wallet animation for newly confirmed reward/referral/refund ledger credits
  React.useEffect(() => {
    if (!anim || transactions.length === 0) return;
    const latest = transactions[0];
    if (latest.direction !== 'credit' || latest.status !== 'completed') return;
    if (
      latest.entry_type !== 'promo_credit' &&
      latest.entry_type !== 'referral_reward_credit' &&
      latest.entry_type !== 'booking_refund_credit' &&
      latest.entry_type !== 'gift_card_redeem'
    ) {
      return;
    }
    const kind =
      latest.entry_type === 'booking_refund_credit'
        ? 'refund'
        : latest.entry_type === 'referral_reward_credit'
          ? 'referral'
          : 'reward';
    void anim.enqueueWalletCoin({
      eventId: latest.id,
      kind,
      previousBalancePaise: latest.balance_before_paise,
      addedPaise: latest.amount_paise,
      newBalancePaise: latest.balance_after_paise,
      componentLabel: latest.credits_component_paise > 0 ? 'Promotional Credits' : 'Trimly Cash'
    });
  }, [anim, transactions]);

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
    <View style={[styles.root, { paddingTop: Math.max(insets.top, 8) }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="arrow-back" size={22} color="#211C18" />
        </TouchableOpacity>
        <AppText variant="heading" weight="800" style={styles.headerTitle}>
          {translate('wallet.title', language)}
        </AppText>
        {settings.gift_cards_enabled && settings.operating_mode !== 'free' ? (
          <TouchableOpacity
            onPress={() => setGiftCardsVisible(true)}
            style={styles.buyGiftBtn}
            activeOpacity={0.8}
          >
            <Ionicons name="gift-outline" size={14} color="#3B2115" />
            <AppText variant="micro" weight="800" style={{ color: '#3B2115' }}>
              Buy Gift Card
            </AppText>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onPress={() => setGiftCardsVisible(true)}
            style={styles.redeemChipBtn}
            activeOpacity={0.8}
          >
            <Ionicons name="gift-outline" size={14} color="#3B2115" />
            <AppText variant="micro" weight="800" style={{ color: '#3B2115' }}>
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
            tintColor="#3B2115"
          />
        }
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 32 }
        ]}
      >
        {/* Operating Mode Notice */}
        {settings.operating_mode === 'sandbox' ? (
          <View style={styles.sandboxBanner}>
            <Ionicons name="flask-outline" size={15} color="#92400E" />
            <AppText variant="caption" weight="700" style={{ color: '#92400E' }}>
              Test Mode — Sandbox wallet records only
            </AppText>
          </View>
        ) : null}

        {walletError && !wallet ? (
          <ErrorBanner message={walletError} onRetry={() => void onRefresh()} />
        ) : null}

        {/* Main Bank-Card-Style Wallet Card (>= 180dp) */}
        <View style={styles.walletCard}>
          <TrimlyLogo
            variant="watermark"
            size={140}
            opacity={0.12}
            style={styles.cardWatermark}
          />
          <View style={styles.cardTopRow}>
            <View style={styles.cardBrandRow}>
              <TrimlyLogo
                variant="transparent"
                size={24}
                accessibilityLabel="Trimly Wallet"
              />
              <AppText variant="subheading" weight="800" style={{ color: '#FFFFFF' }}>
                {translate('wallet.title', language)}
              </AppText>
            </View>
            {settings.operating_mode === 'free' ? (
              <View style={styles.modePill}>
                <AppText variant="micro" weight="800" style={{ color: '#3B2115' }}>
                  ₹0 FEE MODE
                </AppText>
              </View>
            ) : null}
          </View>

          <View style={styles.balanceCenter}>
            <AppText variant="micro" weight="700" style={styles.availableLabel}>
              {translate('wallet.available_balance', language).toUpperCase()}
            </AppText>
            {loadingWallet && !wallet ? (
              <TrimlyLoader type="inline" context="wallet" size={28} showMessage={false} colorOverride="#C9A968" darkModeOverride style={{ marginVertical: 8 }} />
            ) : walletError && !wallet ? (
              <AppText variant="heading" weight="800" style={{ color: '#FDE68A' }}>
                Unavailable
              </AppText>
            ) : (
              <AppText variant="display" weight="800" style={styles.balanceValue}>
                {formatCurrencyINR(availablePaise, 2)}
              </AppText>
            )}
          </View>

          <View style={styles.cardBottomRow}>
            <TouchableOpacity
              style={styles.addMoneyBtn}
              onPress={() => setAddMoneyVisible(true)}
              activeOpacity={0.88}
            >
              <Ionicons name="add" size={18} color="#3B2115" />
              <AppText variant="caption" weight="800" style={{ color: '#3B2115' }}>
                {translate('wallet.add_money', language)}
              </AppText>
            </TouchableOpacity>
            {wallet && wallet.frozen_paise > 0 ? (
              <AppText variant="micro" style={{ color: '#DCCCB8' }}>
                Frozen: {formatCurrencyINR(wallet.frozen_paise, 2)}
              </AppText>
            ) : null}
          </View>
        </View>

        {/* Two Separate Wallet Balances (Side-by-Side) */}
        <View style={styles.splitRow}>
          <View style={styles.splitCard}>
            <View style={styles.splitHeader}>
              <Ionicons name="cash-outline" size={18} color="#3B2115" />
              <AppText variant="caption" weight="800" style={{ color: '#3B2115' }}>
                {translate('wallet.cash', language)}
              </AppText>
            </View>
            <AppText variant="heading" weight="800" style={{ color: '#211C18' }}>
              {wallet ? formatCurrencyINR(wallet.cash_paise, 2) : '—'}
            </AppText>
            <AppText variant="micro" color="secondary">
              Money added to your wallet. Never expires automatically.
            </AppText>
          </View>

          <View style={styles.splitCard}>
            <View style={styles.splitHeader}>
              <Ionicons name="sparkles-outline" size={18} color="#684127" />
              <AppText variant="caption" weight="800" style={{ color: '#684127' }}>
                {translate('wallet.credits', language)}
              </AppText>
            </View>
            <AppText variant="heading" weight="800" style={{ color: '#211C18' }}>
              {wallet ? formatCurrencyINR(wallet.credits_paise, 2) : '—'}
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
                { key: 'all', label: 'All' },
                { key: 'cash', label: translate('wallet.cash', language) },
                { key: 'credits', label: translate('wallet.credits', language) }
              ] as const
            ).map(tab => {
              const active = activityTab === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  style={[styles.tabPill, active ? styles.tabPillActive : null]}
                  onPress={() => setActivityTab(tab.key)}
                  activeOpacity={0.8}
                >
                  <AppText
                    variant="caption"
                    weight="700"
                    style={{ color: active ? '#FFFFFF' : '#3B2115' }}
                  >
                    {tab.label}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>

          {filteredTxns.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="receipt-outline" size={28} color="#9CA3AF" />
              <AppText variant="body" weight="700" color="secondary">
                No wallet transactions yet.
              </AppText>
            </View>
          ) : (
            <View style={styles.txnList}>
              {filteredTxns.map(txn => {
                const isCredit = txn.direction === 'credit';
                const amountColor =
                  txn.status === 'failed'
                    ? '#DC2626'
                    : txn.status === 'pending'
                      ? '#D97706'
                      : isCredit
                        ? '#15803D'
                        : '#3B2115';
                return (
                  <TouchableOpacity
                    key={txn.id}
                    style={styles.txnRow}
                    onPress={() => setSelectedTxn(txn)}
                    activeOpacity={0.78}
                  >
                    <View style={styles.txnIcon}>
                      <Ionicons
                        name={isCredit ? 'arrow-down-outline' : 'arrow-up-outline'}
                        size={18}
                        color={amountColor}
                      />
                    </View>
                    <View style={styles.txnInfo}>
                      <AppText variant="body" weight="700" numberOfLines={1}>
                        {txn.description}
                      </AppText>
                      <AppText variant="micro" color="secondary">
                        {formatShopLocalDateTime(txn.created_at, language)} •{' '}
                        {txn.status.toUpperCase()}
                      </AppText>
                    </View>
                    <AppText variant="body" weight="800" style={{ color: amountColor }}>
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
                    <AppText variant="caption" weight="700" style={{ color: '#3B2115' }}>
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
                  style={styles.faqCard}
                  onPress={() => setExpandedFaq(isOpen ? null : idx)}
                  activeOpacity={0.8}
                >
                  <View style={styles.faqHeader}>
                    <AppText variant="caption" weight="700" style={styles.faqQ}>
                      {idx + 1}. {item.q}
                    </AppText>
                    <Ionicons
                      name={isOpen ? 'chevron-up' : 'chevron-down'}
                      size={16}
                      color="#684127"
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
    flex: 1,
    backgroundColor: '#FAF8F3'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EAE2D6',
    backgroundColor: '#FAF8F3'
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#EAE2D6'
  },
  headerTitle: {
    flex: 1,
    marginLeft: 10
  },
  buyGiftBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#C9A968',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7
  },
  redeemChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C9A968',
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
    backgroundColor: '#3B2115',
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#C9A968',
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  cardBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  modePill: {
    backgroundColor: '#C9A968',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3
  },
  balanceCenter: {
    marginVertical: 10,
    gap: 2
  },
  availableLabel: {
    color: '#C9A968',
    letterSpacing: 0.9
  },
  balanceValue: {
    color: '#FFFFFF',
    fontSize: 32,
    lineHeight: 38
  },
  cardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  addMoneyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#C9A968',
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
  splitHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  section: {
    gap: 10
  },
  tabsRow: {
    flexDirection: 'row',
    gap: 8
  },
  tabPill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D6CBBF',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7
  },
  tabPillActive: {
    backgroundColor: '#3B2115',
    borderColor: '#3B2115'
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
  txnInfo: {
    flex: 1,
    gap: 2
  },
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
