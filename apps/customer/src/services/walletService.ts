import {
  callSupabaseRpc,
  type CustomerWallet,
  getSupabaseClient,
  type WalletCreditGrant,
  type WalletGiftCard,
  type WalletLedgerEntry,
  type WalletSettings
} from '@quickcut/shared';

export interface CustomerWalletBundle {
  wallet: CustomerWallet;
  settings: WalletSettings;
  activeGrants: WalletCreditGrant[];
}

export const DEFAULT_WALLET_SETTINGS: WalletSettings = {
  id: 1,
  operating_mode: 'free',
  recharge_enabled: false,
  gift_cards_enabled: false,
  referral_rewards_enabled: false,
  referrer_reward_paise: 0,
  referee_reward_paise: 0,
  reward_expiry_days: 30,
  max_reward_paise_per_user: 50000,
  min_topup_paise: 5000,
  max_topup_paise: 500000,
  max_wallet_balance_paise: 2000000
};

function rpcErrMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string'
  ) {
    return (error as { message: string }).message;
  }
  return fallback;
}

export async function fetchCustomerWalletBundle(customerId: string): Promise<CustomerWalletBundle> {
  const supabase = getSupabaseClient();
  const { data, error } = await callSupabaseRpc<
    { wallet: CustomerWallet; settings: WalletSettings } | null
  >('ensure_customer_wallet', {});

  if (error || !data?.wallet) {
    throw new Error(rpcErrMessage(error, 'Unable to load your Trimly Wallet right now.'));
  }

  const { data: grants } = await supabase
    .from('wallet_credit_grants' as never)
    .select('*')
    .eq('customer_id', customerId)
    .gt('remaining_paise', 0)
    .is('expired_at', null)
    .order('expires_at', { ascending: true });

  return {
    wallet: data.wallet,
    settings: data.settings ?? DEFAULT_WALLET_SETTINGS,
    activeGrants: Array.isArray(grants) ? (grants as unknown as WalletCreditGrant[]) : []
  };
}

export async function fetchWalletTransactions(
  customerId: string,
  options?: {
    limit?: number;
    offset?: number;
    category?: 'all' | 'cash' | 'credits';
  }
): Promise<WalletLedgerEntry[]> {
  const supabase = getSupabaseClient();
  const limit = options?.limit ?? 20;
  const offset = options?.offset ?? 0;

  let query = supabase
    .from('wallet_ledger_entries' as never)
    .select('*')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (options?.category === 'cash') {
    query = query.gt('cash_component_paise', 0);
  } else if (options?.category === 'credits') {
    query = query.gt('credits_component_paise', 0);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message || 'Unable to load wallet transactions.');
  }
  return Array.isArray(data) ? (data as unknown as WalletLedgerEntry[]) : [];
}

export async function fetchCustomerGiftCards(customerId: string): Promise<WalletGiftCard[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('wallet_gift_cards' as never)
    .select('id, last4, amount_paise, purchaser_id, recipient_name, recipient_contact, message, status, redeemed_by, redeemed_at, expires_at, created_at')
    .or(`purchaser_id.eq.${customerId},redeemed_by.eq.${customerId}`)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message || 'Unable to load gift cards.');
  }
  return Array.isArray(data) ? (data as unknown as WalletGiftCard[]) : [];
}

export async function redeemGiftCardCode(code: string): Promise<{ amount_paise: number; balance_after_paise: number }> {
  const { data, error } = await callSupabaseRpc<{
    success: boolean;
    amount_paise: number;
    balance_after_paise: number;
  }>('redeem_wallet_gift_card', { p_code: code });

  if (error || !data?.success) {
    throw new Error(rpcErrMessage(error, 'Could not redeem gift card.'));
  }
  return {
    amount_paise: data.amount_paise,
    balance_after_paise: data.balance_after_paise
  };
}

export async function createWalletTopupOrder(
  amountPaise: number,
  paymentMethod: string,
  idempotencyKey: string
) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('wallet-topup', {
    body: {
      action: 'create_order',
      amount_paise: amountPaise,
      payment_method: paymentMethod,
      idempotency_key: idempotencyKey
    }
  });
  if (error || (data && typeof data === 'object' && 'error' in data)) {
    const msg =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : error?.message || 'Wallet recharge is temporarily unavailable.';
    throw new Error(msg);
  }
  return data;
}

export interface ValidatedTopupVerification {
  ok: true;
  topup_id: string | null;
  already_captured: boolean;
  cash_balance_paise: number | null;
  balance_after_paise: number;
}

/**
 * Strictly validates the backend verify_payment response before allowing any
 * success UI, coin animation, receipt, or haptic feedback.
 * Rejects malformed, null, pending, failed, mismatched, or missing-balance replies.
 */
export function validateWalletTopupVerificationResult(
  data: unknown,
  expectedTopupId?: string
): ValidatedTopupVerification | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const rec = data as Record<string, unknown>;
  if ('error' in rec && rec.error) return null;
  if (rec.ok !== true) return null;
  if (typeof rec.status === 'string' && rec.status !== 'captured' && rec.status !== 'verified') {
    return null;
  }
  if (
    expectedTopupId &&
    typeof rec.topup_id === 'string' &&
    rec.topup_id.trim() &&
    rec.topup_id.trim() !== expectedTopupId
  ) {
    return null;
  }
  const balanceAfter = Number(rec.balance_after_paise);
  if (!Number.isFinite(balanceAfter) || balanceAfter < 0) return null;
  const cashBalance =
    rec.cash_balance_paise !== undefined && rec.cash_balance_paise !== null
      ? Number(rec.cash_balance_paise)
      : null;
  if (cashBalance !== null && (!Number.isFinite(cashBalance) || cashBalance < 0)) return null;

  return {
    ok: true,
    topup_id: typeof rec.topup_id === 'string' ? rec.topup_id : null,
    already_captured: rec.already_captured === true,
    cash_balance_paise: cashBalance,
    balance_after_paise: Math.round(balanceAfter)
  };
}

export async function verifyWalletTopupPayment(
  topupId: string,
  razorpayPaymentId: string,
  razorpaySignature: string
) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('wallet-topup', {
    body: {
      action: 'verify_payment',
      topup_id: topupId,
      razorpay_payment_id: razorpayPaymentId,
      razorpay_signature: razorpaySignature
    }
  });
  if (error || (data && typeof data === 'object' && 'error' in data)) {
    const msg =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : error?.message || 'Could not verify payment.';
    throw new Error(msg);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Invalid payment verification response. Check wallet activity before retrying.');
  }
  const rec = data as Record<string, unknown>;
  if (rec.ok !== true) {
    throw new Error('Payment verification is pending or incomplete. Check wallet activity before retrying.');
  }
  if (typeof rec.status === 'string' && rec.status !== 'captured' && rec.status !== 'verified') {
    throw new Error('Payment verification is not yet captured. Check wallet activity before retrying.');
  }
  if (
    topupId &&
    typeof rec.topup_id === 'string' &&
    rec.topup_id.trim() &&
    rec.topup_id.trim() !== topupId
  ) {
    throw new Error('Payment verification top-up mismatch. Check wallet activity before retrying.');
  }
  const balanceAfter = Number(rec.balance_after_paise);
  if (!Number.isFinite(balanceAfter) || balanceAfter < 0) {
    throw new Error('Verified balance unavailable from server. Check wallet activity before retrying.');
  }
  const cashBalance =
    rec.cash_balance_paise !== undefined && rec.cash_balance_paise !== null
      ? Number(rec.cash_balance_paise)
      : null;
  if (cashBalance !== null && (!Number.isFinite(cashBalance) || cashBalance < 0)) {
    throw new Error('Verified cash balance malformed. Check wallet activity before retrying.');
  }
  return {
    ok: true as const,
    topup_id: typeof rec.topup_id === 'string' ? rec.topup_id : null,
    already_captured: rec.already_captured === true,
    cash_balance_paise: cashBalance,
    balance_after_paise: Math.round(balanceAfter)
  };
}

export async function payBookingFeeUsingWallet(params: {
  bookingType: 'queue_entry' | 'appointment';
  bookingId: string;
  feePaise: number;
  shopId?: string | null;
  idempotencyKey?: string;
}) {
  const { data, error } = await callSupabaseRpc<{
    success: boolean;
    deducted_paise: number;
    cash_component_paise: number;
    credits_component_paise: number;
    balance_after_paise?: number;
  }>('pay_booking_fee_with_wallet', {
    p_booking_type: params.bookingType,
    p_booking_id: params.bookingId,
    p_fee_paise: params.feePaise,
    p_shop_id: params.shopId ?? null,
    p_idempotency_key: params.idempotencyKey ?? null
  });

  if (error || !data?.success) {
    throw new Error(rpcErrMessage(error, 'Could not process wallet payment.'));
  }
  return data;
}

export async function refundBookingFeeToWallet(
  bookingType: 'queue_entry' | 'appointment',
  bookingId: string,
  reason = 'Booking cancelled'
) {
  const { data, error } = await callSupabaseRpc<{
    success: boolean;
    amount_paise?: number;
    cash_restored_paise?: number;
    credits_restored_paise?: number;
  }>('refund_wallet_booking_fee', {
    p_booking_type: bookingType,
    p_booking_id: bookingId,
    p_reason: reason
  });

  if (error) {
    throw new Error(rpcErrMessage(error, 'Could not refund wallet fee.'));
  }
  return data;
}
