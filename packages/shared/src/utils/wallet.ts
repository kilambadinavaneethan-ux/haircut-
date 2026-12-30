export type WalletOperatingMode = 'free' | 'sandbox' | 'live';
export type WalletEnvironment = 'sandbox' | 'live';
export type WalletStatus = 'active' | 'frozen' | 'suspended';

export type WalletLedgerEntryType =
  | 'topup_credit'
  | 'booking_fee_debit'
  | 'booking_refund_credit'
  | 'referral_reward_credit'
  | 'promo_credit'
  | 'gift_card_redeem'
  | 'credit_expired'
  | 'admin_adjustment'
  | 'reversal';

export type WalletLedgerDirection = 'credit' | 'debit';
export type WalletLedgerStatus = 'pending' | 'completed' | 'failed' | 'reversed';

export interface WalletSettings {
  id: number;
  operating_mode: WalletOperatingMode;
  recharge_enabled: boolean;
  gift_cards_enabled: boolean;
  referral_rewards_enabled: boolean;
  referrer_reward_paise: number;
  referee_reward_paise: number;
  reward_expiry_days: number;
  max_reward_paise_per_user: number;
  min_topup_paise: number;
  max_topup_paise: number;
  max_wallet_balance_paise: number;
  updated_at?: string;
}

export interface CustomerWallet {
  id: string;
  customer_id: string;
  environment: WalletEnvironment;
  cash_paise: number;
  credits_paise: number;
  gift_card_paise: number;
  frozen_paise: number;
  status: WalletStatus;
  created_at: string;
  updated_at: string;
}

export interface WalletLedgerEntry {
  id: string;
  wallet_id: string;
  customer_id: string;
  entry_type: WalletLedgerEntryType;
  direction: WalletLedgerDirection;
  status: WalletLedgerStatus;
  amount_paise: number;
  cash_component_paise: number;
  credits_component_paise: number;
  gift_card_component_paise: number;
  balance_before_paise: number;
  balance_after_paise: number;
  payment_method: string | null;
  related_booking_type: 'queue_entry' | 'appointment' | null;
  related_booking_id: string | null;
  shop_id: string | null;
  payment_reference: string | null;
  idempotency_key: string;
  description: string;
  created_at: string;
}

export interface WalletCreditGrant {
  id: string;
  wallet_id: string;
  customer_id: string;
  source_type: 'referral_referrer' | 'referral_referee' | 'promo' | 'goodwill';
  source_ref_id: string | null;
  initial_paise: number;
  remaining_paise: number;
  expires_at: string;
  expired_at: string | null;
  created_at: string;
}

export interface WalletGiftCard {
  id: string;
  last4: string;
  amount_paise: number;
  purchaser_id: string | null;
  recipient_name: string | null;
  recipient_contact: string | null;
  message: string | null;
  status: 'pending_payment' | 'active' | 'redeemed' | 'expired' | 'cancelled';
  redeemed_by: string | null;
  redeemed_at: string | null;
  expires_at: string | null;
  created_at: string;
}

export interface AdminWalletSummary {
  total_wallets: number;
  total_cash_outstanding_paise: number;
  total_credits_outstanding_paise: number;
  total_gift_card_liability_paise: number;
  verified_recharges_paise: number;
  wallet_fee_deductions_paise: number;
  wallet_refunds_paise: number;
  pending_topups_count: number;
  failed_topups_count: number;
  settings: WalletSettings;
}

export interface WalletDeductionBreakdown {
  canPay: boolean;
  freeMode: boolean;
  feePaise: number;
  creditsUsedPaise: number;
  cashUsedPaise: number;
  remainingCreditsPaise: number;
  remainingCashPaise: number;
  shortfallPaise: number;
}

function safePaise(v: number): number {
  if (!Number.isFinite(v) || v < 0) return 0;
  return Math.round(v);
}

/**
 * Computes eligible wallet balance (cash + promotional credits, excluding frozen).
 */
export function getAvailableWalletBalancePaise(
  wallet: Pick<CustomerWallet, 'cash_paise' | 'credits_paise'> | null
): number {
  if (!wallet) return 0;
  return safePaise(wallet.cash_paise) + safePaise(wallet.credits_paise);
}

/**
 * Priority: 1. Eligible promotional Trimmly Credits, 2. Trimmly Cash.
 * Free mode (or zero fee) never deducts from wallet.
 */
export function calculateWalletDeduction(
  cashPaise: number,
  creditsPaise: number,
  feePaise: number,
  operatingMode: WalletOperatingMode = 'sandbox'
): WalletDeductionBreakdown {
  const cash = safePaise(cashPaise);
  const credits = safePaise(creditsPaise);
  const fee = safePaise(feePaise);

  if (operatingMode === 'free' || fee === 0) {
    return {
      canPay: true,
      freeMode: true,
      feePaise: 0,
      creditsUsedPaise: 0,
      cashUsedPaise: 0,
      remainingCreditsPaise: credits,
      remainingCashPaise: cash,
      shortfallPaise: 0
    };
  }

  const available = cash + credits;
  if (available < fee) {
    return {
      canPay: false,
      freeMode: false,
      feePaise: fee,
      creditsUsedPaise: 0,
      cashUsedPaise: 0,
      remainingCreditsPaise: credits,
      remainingCashPaise: cash,
      shortfallPaise: fee - available
    };
  }

  const creditsUsedPaise = Math.min(credits, fee);
  const cashUsedPaise = fee - creditsUsedPaise;

  return {
    canPay: true,
    freeMode: false,
    feePaise: fee,
    creditsUsedPaise,
    cashUsedPaise,
    remainingCreditsPaise: credits - creditsUsedPaise,
    remainingCashPaise: cash - cashUsedPaise,
    shortfallPaise: 0
  };
}

/**
 * Restores exact cash and credit components on eligible cancellation refund.
 * Never converts promotional credits into withdrawable cash.
 */
export function calculateWalletRefundRestoration(
  originalCashUsedPaise: number,
  originalCreditsUsedPaise: number,
  currentCashPaise: number,
  currentCreditsPaise: number
) {
  const cashRestoredPaise = safePaise(originalCashUsedPaise);
  const creditsRestoredPaise = safePaise(originalCreditsUsedPaise);
  return {
    cashRestoredPaise,
    creditsRestoredPaise,
    totalRestoredPaise: cashRestoredPaise + creditsRestoredPaise,
    nextCashPaise: safePaise(currentCashPaise) + cashRestoredPaise,
    nextCreditsPaise: safePaise(currentCreditsPaise) + creditsRestoredPaise
  };
}

/**
 * Validates customer-entered top-up rupee string and converts to integer paise.
 */
export function validateTopupAmountInput(
  rawRupees: string,
  minPaise = 5000,
  maxPaise = 500000
): { valid: true; amountPaise: number } | { valid: false; error: string } {
  const trimmed = rawRupees.trim();
  if (!trimmed) {
    return { valid: false, error: 'Please enter an amount.' };
  }
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return { valid: false, error: 'Enter a valid amount with up to 2 decimal places.' };
  }
  const rupees = Number(trimmed);
  if (!Number.isFinite(rupees) || rupees <= 0) {
    return { valid: false, error: 'Amount must be greater than ₹0.' };
  }
  const amountPaise = Math.round(rupees * 100);
  if (amountPaise < minPaise) {
    return { valid: false, error: `Minimum top-up is ₹${(minPaise / 100).toFixed(0)}.` };
  }
  if (amountPaise > maxPaise) {
    return { valid: false, error: `Maximum top-up is ₹${(maxPaise / 100).toFixed(0)}.` };
  }
  return { valid: true, amountPaise };
}

/**
 * Reconciles completed ledger entries against current wallet balances.
 * Pending and failed entries are strictly excluded from balance movements.
 */
export function reconcileWalletLedger(
  wallet: Pick<CustomerWallet, 'cash_paise' | 'credits_paise'>,
  entries: readonly Pick<
    WalletLedgerEntry,
    'direction' | 'status' | 'cash_component_paise' | 'credits_component_paise'
  >[]
) {
  let ledgerCash = 0;
  let ledgerCredits = 0;

  for (const e of entries) {
    if (e.status !== 'completed') continue;
    const sign = e.direction === 'credit' ? 1 : -1;
    ledgerCash += sign * safePaise(e.cash_component_paise);
    ledgerCredits += sign * safePaise(e.credits_component_paise);
  }

  const actualCash = safePaise(wallet.cash_paise);
  const actualCredits = safePaise(wallet.credits_paise);

  return {
    ledgerCashPaise: ledgerCash,
    ledgerCreditsPaise: ledgerCredits,
    actualCashPaise: actualCash,
    actualCreditsPaise: actualCredits,
    isBalanced: ledgerCash === actualCash && ledgerCredits === actualCredits,
    discrepancyPaise: Math.abs(ledgerCash - actualCash) + Math.abs(ledgerCredits - actualCredits)
  };
}

/**
 * Separates wallet recharges from convenience fee revenue so ₹100 top-up + ₹5 fee
 * is never miscounted as ₹105 platform revenue.
 */
export function separateWalletFromConvenienceRevenue(
  entries: readonly Pick<
    WalletLedgerEntry,
    'entry_type' | 'status' | 'amount_paise' | 'gift_card_component_paise'
  >[]
) {
  let verifiedRechargesPaise = 0;
  let walletConvenienceFeesPaise = 0;
  let walletRefundsPaise = 0;
  let giftCardLiabilityPaise = 0;
  let promotionalCreditsIssuedPaise = 0;

  for (const e of entries) {
    if (e.status !== 'completed') continue;
    const amt = safePaise(e.amount_paise);
    switch (e.entry_type) {
      case 'topup_credit':
        verifiedRechargesPaise += amt;
        break;
      case 'booking_fee_debit':
        walletConvenienceFeesPaise += amt;
        break;
      case 'booking_refund_credit':
        walletRefundsPaise += amt;
        break;
      case 'gift_card_redeem':
        giftCardLiabilityPaise += safePaise(e.gift_card_component_paise || amt);
        break;
      case 'referral_reward_credit':
      case 'promo_credit':
        promotionalCreditsIssuedPaise += amt;
        break;
      default:
        break;
    }
  }

  return {
    verifiedRechargesPaise,
    walletConvenienceFeesPaise,
    walletRefundsPaise,
    netWalletFeeRevenuePaise: Math.max(0, walletConvenienceFeesPaise - walletRefundsPaise),
    giftCardLiabilityPaise,
    promotionalCreditsIssuedPaise
  };
}

export interface WalletAnalyticsSummary {
  dailyRechargePaise: number;
  weeklyRechargePaise: number;
  monthlyRechargePaise: number;
  walletFeeUsagePaise: number;
  promoCreditUsagePaise: number;
  refundTotalPaise: number;
  successfulCount: number;
  failedCount: number;
  successRatePct: number;
  failureRatePct: number;
}

export function computeWalletAnalytics(
  entries: readonly Pick<
    WalletLedgerEntry,
    'entry_type' | 'status' | 'amount_paise' | 'credits_component_paise' | 'created_at'
  >[],
  now: Date = new Date()
): WalletAnalyticsSummary {
  const nowMs = now.getTime();
  const oneDayMs = 24 * 60 * 60 * 1000;
  const sevenDaysMs = 7 * oneDayMs;
  const thirtyDaysMs = 30 * oneDayMs;

  let dailyRechargePaise = 0;
  let weeklyRechargePaise = 0;
  let monthlyRechargePaise = 0;
  let walletFeeUsagePaise = 0;
  let promoCreditUsagePaise = 0;
  let refundTotalPaise = 0;
  let successfulCount = 0;
  let failedCount = 0;

  for (const e of entries) {
    if (e.status === 'failed') {
      failedCount += 1;
      continue;
    }
    if (e.status !== 'completed') continue;

    successfulCount += 1;
    const amt = safePaise(e.amount_paise);
    const createdMs = Date.parse(e.created_at);
    const ageMs = Number.isFinite(createdMs) ? Math.max(0, nowMs - createdMs) : Infinity;

    if (e.entry_type === 'topup_credit') {
      if (ageMs <= oneDayMs) dailyRechargePaise += amt;
      if (ageMs <= sevenDaysMs) weeklyRechargePaise += amt;
      if (ageMs <= thirtyDaysMs) monthlyRechargePaise += amt;
    } else if (e.entry_type === 'booking_fee_debit') {
      walletFeeUsagePaise += amt;
      promoCreditUsagePaise += safePaise(e.credits_component_paise);
    } else if (e.entry_type === 'booking_refund_credit') {
      refundTotalPaise += amt;
    }
  }

  const totalAttempts = successfulCount + failedCount;
  const successRatePct =
    totalAttempts > 0 ? Math.round((successfulCount / totalAttempts) * 1000) / 10 : 0;
  const failureRatePct =
    totalAttempts > 0 ? Math.round((failedCount / totalAttempts) * 1000) / 10 : 0;

  return {
    dailyRechargePaise,
    weeklyRechargePaise,
    monthlyRechargePaise,
    walletFeeUsagePaise,
    promoCreditUsagePaise,
    refundTotalPaise,
    successfulCount,
    failedCount,
    successRatePct,
    failureRatePct
  };
}

export function canApproveWalletAdjustment(
  requestedBy: string,
  approverId: string,
  approverRole: string
): boolean {
  if (!requestedBy || !approverId || requestedBy === approverId) return false;
  return approverRole === 'super_admin';
}
