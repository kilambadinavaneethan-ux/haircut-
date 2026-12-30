/**
 * Trimmly Dual Payment, Automatic Allocation, Owner Earnings Wallet &
 * Razorpay Route Settlement Engine (Pure Integer Paise — Zero Floats).
 *
 * Business model invariant:
 *   - Trimmly earns ONLY the dynamic convenience fee (zero service commission).
 *   - Shop owner receives 100% of booked service amount (no silent deductions).
 *   - Gateway charges, taxes, refunds & promo funding are tracked separately.
 *   - Gross customer collections are NEVER counted as Trimmly revenue.
 */

export type BookingPaymentMode = 'pay_at_salon' | 'pay_full_online';

export type BookingPaymentStatus =
  | 'pending_verification'
  | 'convenience_fee_paid'
  | 'fully_paid_online'
  | 'not_required'
  | 'collected_at_salon'
  | 'partially_refunded'
  | 'refunded'
  | 'disputed'
  | 'failed';

export type MerchantVerificationStatus =
  | 'not_configured'
  | 'onboarding_required'
  | 'verification_pending'
  | 'verified'
  | 'active'
  | 'restricted'
  | 'settlement_failed';

export type SettlementScheduleMode =
  'automatic' | 'daily' | 'weekly' | 'manual_request' | 'admin_approved';

export type OwnerLedgerEntryType =
  | 'online_service_pending_credit'
  | 'online_service_release_to_available'
  | 'settlement_reserve'
  | 'settlement_completed'
  | 'settlement_failed_release'
  | 'refund_reversal_pending'
  | 'refund_reversal_available'
  | 'transfer_reversal_recovery'
  | 'dispute_hold'
  | 'dispute_release'
  | 'salon_collection_info'
  | 'admin_adjustment';

export type OwnerSettlementStatus =
  'requested' | 'pending_approval' | 'processing' | 'completed' | 'failed' | 'cancelled';

export interface PlatformPaymentControls {
  onlinePaymentsEnabled: boolean;
  payAtSalonEnabled: boolean;
  fullOnlinePaymentEnabled: boolean;
  convenienceFeeEnabled: boolean;
  customerWalletPaymentsEnabled: boolean;
  partialWalletPaymentsEnabled: boolean;
  promoCreditUsageEnabled: boolean;
  promoCreditsAllowedForServices: boolean;
  ownerEarningsWalletEnabled: boolean;
  autoOwnerSettlementEnabled: boolean;
  manualWithdrawalRequestsEnabled: boolean;
  autoRefundsEnabled: boolean;
  razorpayRouteEnabled: boolean;
  settlementSchedule: SettlementScheduleMode;
  minSettlementPaise: number;
  maxWithdrawalPaise: number;
  settlementHoldHours: number;
  maxWithdrawalsPerDay: number;
  requireMerchantVerification: boolean;
  defaultGatewayFeeBps: number;
  defaultGstOnFeeBps: number;
}

export const DEFAULT_PLATFORM_PAYMENT_CONTROLS: PlatformPaymentControls = {
  onlinePaymentsEnabled: true,
  payAtSalonEnabled: true,
  fullOnlinePaymentEnabled: true,
  convenienceFeeEnabled: true,
  customerWalletPaymentsEnabled: true,
  partialWalletPaymentsEnabled: true,
  promoCreditUsageEnabled: true,
  promoCreditsAllowedForServices: false, // Never subsidize salon services unless explicitly funded
  ownerEarningsWalletEnabled: true,
  autoOwnerSettlementEnabled: false, // Disabled until Razorpay Route activation & verification
  manualWithdrawalRequestsEnabled: true,
  autoRefundsEnabled: false,
  razorpayRouteEnabled: false, // Feature-flagged off until Route approval & live/test credentials
  settlementSchedule: 'manual_request',
  minSettlementPaise: 50000, // ₹500
  maxWithdrawalPaise: 5000000, // ₹50,000
  settlementHoldHours: 24,
  maxWithdrawalsPerDay: 3,
  requireMerchantVerification: true,
  defaultGatewayFeeBps: 200, // 2.00% estimate for analytics only (never deducted silently from owner)
  defaultGstOnFeeBps: 1800 // 18.00% GST on gateway fee
};

export interface SalonPaymentControlsOverride {
  payAtSalonEnabled?: boolean | null;
  fullOnlinePaymentEnabled?: boolean | null;
  walletPaymentsEnabled?: boolean | null;
  autoSettlementEnabled?: boolean | null;
}

export interface EffectivePaymentControls {
  onlinePaymentsEnabled: boolean;
  payAtSalonEnabled: boolean;
  fullOnlinePaymentEnabled: boolean;
  convenienceFeeEnabled: boolean;
  customerWalletPaymentsEnabled: boolean;
  partialWalletPaymentsEnabled: boolean;
  promoCreditUsageEnabled: boolean;
  promoCreditsAllowedForServices: boolean;
  ownerEarningsWalletEnabled: boolean;
  autoOwnerSettlementEnabled: boolean;
  manualWithdrawalRequestsEnabled: boolean;
  autoRefundsEnabled: boolean;
  razorpayRouteEnabled: boolean;
  hasValidOption: boolean;
  fullOnlineUnavailableReason: string | null;
  payAtSalonUnavailableReason: string | null;
}

function clampPaise(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value));
}

export function isMerchantEligibleForOnlineServices(
  status: MerchantVerificationStatus | null | undefined,
  requireVerification = true
): boolean {
  if (!requireVerification) return true;
  return status === 'verified' || status === 'active';
}

/**
 * Resolves effective checkout controls. Platform restrictions ALWAYS override salon overrides.
 */
export function resolveEffectivePaymentControls(params: {
  platform: PlatformPaymentControls;
  salon?: SalonPaymentControlsOverride | null;
  merchantStatus?: MerchantVerificationStatus | null;
}): EffectivePaymentControls {
  const { platform, salon, merchantStatus = 'not_configured' } = params;

  const payAtSalonEnabled = platform.payAtSalonEnabled && (salon?.payAtSalonEnabled ?? true);

  let fullOnlineUnavailableReason: string | null = null;
  let fullOnlinePaymentEnabled =
    platform.onlinePaymentsEnabled &&
    platform.fullOnlinePaymentEnabled &&
    platform.ownerEarningsWalletEnabled &&
    (salon?.fullOnlinePaymentEnabled ?? true);

  if (!platform.onlinePaymentsEnabled) {
    fullOnlinePaymentEnabled = false;
    fullOnlineUnavailableReason = 'Online payments are currently disabled by Trimmly.';
  } else if (!platform.fullOnlinePaymentEnabled || !platform.ownerEarningsWalletEnabled) {
    fullOnlinePaymentEnabled = false;
    fullOnlineUnavailableReason = 'Full online payment is temporarily unavailable.';
  } else if (salon?.fullOnlinePaymentEnabled === false) {
    fullOnlinePaymentEnabled = false;
    fullOnlineUnavailableReason = 'This salon accepts payment directly at the counter.';
  } else if (
    !isMerchantEligibleForOnlineServices(merchantStatus, platform.requireMerchantVerification)
  ) {
    fullOnlinePaymentEnabled = false;
    fullOnlineUnavailableReason = 'Full online payment is currently unavailable at this salon.';
  }

  let payAtSalonUnavailableReason: string | null = null;
  if (!payAtSalonEnabled) {
    payAtSalonUnavailableReason = 'Pay at Salon is currently unavailable for this booking.';
  }

  const customerWalletPaymentsEnabled =
    platform.customerWalletPaymentsEnabled && (salon?.walletPaymentsEnabled ?? true);

  const autoOwnerSettlementEnabled =
    platform.autoOwnerSettlementEnabled &&
    platform.razorpayRouteEnabled &&
    (salon?.autoSettlementEnabled ?? true);

  return {
    onlinePaymentsEnabled: platform.onlinePaymentsEnabled,
    payAtSalonEnabled,
    fullOnlinePaymentEnabled,
    convenienceFeeEnabled: platform.convenienceFeeEnabled,
    customerWalletPaymentsEnabled,
    partialWalletPaymentsEnabled:
      customerWalletPaymentsEnabled && platform.partialWalletPaymentsEnabled,
    promoCreditUsageEnabled: platform.promoCreditUsageEnabled,
    promoCreditsAllowedForServices: platform.promoCreditsAllowedForServices,
    ownerEarningsWalletEnabled: platform.ownerEarningsWalletEnabled,
    autoOwnerSettlementEnabled,
    manualWithdrawalRequestsEnabled: platform.manualWithdrawalRequestsEnabled,
    autoRefundsEnabled: platform.autoRefundsEnabled,
    razorpayRouteEnabled: platform.razorpayRouteEnabled,
    hasValidOption: payAtSalonEnabled || fullOnlinePaymentEnabled,
    fullOnlineUnavailableReason,
    payAtSalonUnavailableReason
  };
}

export interface DualPaymentCalculationInput {
  serviceAmountPaise: number;
  discountPaise?: number;
  convenienceFeePaise: number;
  feesEnabled?: boolean;
  paymentMode: BookingPaymentMode;
  walletCashAvailablePaise?: number;
  walletCreditsAvailablePaise?: number;
  useWallet?: boolean;
  promoCreditsAllowedForServices?: boolean;
  promoCreditsEnabled?: boolean;
  partialWalletAllowed?: boolean;
}

export interface DualPaymentBreakdown {
  paymentMode: BookingPaymentMode;
  serviceAmountPaise: number;
  discountPaise: number;
  finalServicePaise: number;
  convenienceFeePaise: number;
  grossTotalPaise: number;
  walletCreditsUsedPaise: number;
  walletCashUsedPaise: number;
  totalWalletUsedPaise: number;
  razorpayDuePaise: number;
  payOnlineNowPaise: number;
  payAtSalonPaise: number;
  ownerOnlineEntitlementPaise: number;
  ownerSalonOutstandingPaise: number;
  trimlyGrossFeePaise: number;
  ownerCommissionPaise: 0;
  requiresRazorpay: boolean;
  requiresOnlinePayment: boolean;
  isZeroTotal: boolean;
  promoFundingSource: 'platform_promo_budget' | 'none';
  isBalanced: boolean;
  feeDisplayMode: 'free' | 'waived' | 'paid';
  feeExplanation: string | null;
}

/**
 * Computes exact balanced integer-paise allocations for Pay at Salon and Full Online modes.
 * Enforces Trimmly's invariant: owner keeps 100% of finalServicePaise, Trimmly earns fee only.
 */
export function calculateDualPaymentBreakdown(
  input: DualPaymentCalculationInput
): DualPaymentBreakdown {
  const safeService = clampPaise(input.serviceAmountPaise);
  const safeDiscount = Math.min(safeService, clampPaise(input.discountPaise ?? 0));
  const finalServicePaise = safeService - safeDiscount;
  const convenienceFeePaise =
    input.feesEnabled === false ? 0 : clampPaise(input.convenienceFeePaise);
  const grossTotalPaise = finalServicePaise + convenienceFeePaise;

  const isFullOnline = input.paymentMode === 'pay_full_online';
  const grossOnlineDue = isFullOnline ? grossTotalPaise : convenienceFeePaise;
  const payAtSalonPaise = isFullOnline ? 0 : finalServicePaise;

  const useWallet = Boolean(input.useWallet);
  const availCash = useWallet ? clampPaise(input.walletCashAvailablePaise ?? 0) : 0;
  const availCredits =
    useWallet && input.promoCreditsEnabled !== false
      ? clampPaise(input.walletCreditsAvailablePaise ?? 0)
      : 0;
  const partialAllowed = input.partialWalletAllowed !== false;

  let walletCreditsUsedPaise = 0;
  let walletCashUsedPaise = 0;

  if (useWallet && grossOnlineDue > 0) {
    // Promo credits cover convenience fee first; salon service portion only if explicitly funded!
    const maxCreditEligiblePaise = input.promoCreditsAllowedForServices
      ? grossOnlineDue
      : Math.min(grossOnlineDue, convenienceFeePaise);
    const desiredCredits = Math.min(availCredits, maxCreditEligiblePaise);
    const remainingAfterCredits = grossOnlineDue - desiredCredits;
    const desiredCash = Math.min(availCash, remainingAfterCredits);
    const totalCoverable = desiredCredits + desiredCash;

    if (partialAllowed || totalCoverable >= grossOnlineDue) {
      walletCreditsUsedPaise = desiredCredits;
      walletCashUsedPaise = desiredCash;
    }
  }

  const totalWalletUsedPaise = walletCreditsUsedPaise + walletCashUsedPaise;
  const razorpayDuePaise = Math.max(0, grossOnlineDue - totalWalletUsedPaise);

  const ownerOnlineEntitlementPaise = isFullOnline ? finalServicePaise : 0;
  const ownerSalonOutstandingPaise = isFullOnline ? 0 : finalServicePaise;
  const trimlyGrossFeePaise = convenienceFeePaise;

  const isBalanced =
    totalWalletUsedPaise + razorpayDuePaise + payAtSalonPaise === grossTotalPaise &&
    ownerOnlineEntitlementPaise + ownerSalonOutstandingPaise === finalServicePaise;

  const feeDisplayMode: 'free' | 'waived' | 'paid' =
    convenienceFeePaise === 0
      ? 'free'
      : walletCreditsUsedPaise >= convenienceFeePaise
        ? 'waived'
        : 'paid';

  const feeExplanation =
    feeDisplayMode === 'paid'
      ? 'This small fee helps us maintain and improve Trimmly. Thank you for supporting us.'
      : null;

  return {
    paymentMode: input.paymentMode,
    serviceAmountPaise: safeService,
    discountPaise: safeDiscount,
    finalServicePaise,
    convenienceFeePaise,
    grossTotalPaise,
    walletCreditsUsedPaise,
    walletCashUsedPaise,
    totalWalletUsedPaise,
    razorpayDuePaise,
    payOnlineNowPaise: grossOnlineDue,
    payAtSalonPaise,
    ownerOnlineEntitlementPaise,
    ownerSalonOutstandingPaise,
    trimlyGrossFeePaise,
    ownerCommissionPaise: 0,
    requiresRazorpay: razorpayDuePaise > 0,
    requiresOnlinePayment: grossOnlineDue > 0,
    isZeroTotal: grossOnlineDue === 0 && payAtSalonPaise === 0,
    promoFundingSource: walletCreditsUsedPaise > 0 ? 'platform_promo_budget' : 'none',
    isBalanced,
    feeDisplayMode,
    feeExplanation
  };
}

/**
 * Formats integer paise for compact button/badge labels without decimal clutter.
 */
export function formatCompactRupees(paise: number): string {
  const safe = clampPaise(paise);
  return safe % 100 === 0 ? `₹${safe / 100}` : `₹${(safe / 100).toFixed(2)}`;
}

export function buildDualCheckoutButtonLabel(params: {
  paymentMode: BookingPaymentMode;
  bookingKind: 'appointment' | 'live_queue';
  razorpayDuePaise: number;
  totalOnlineNowPaise: number;
  busy?: boolean;
}): string {
  if (params.busy) return 'Processing...';
  const suffix = params.bookingKind === 'appointment' ? 'Confirm Appointment →' : 'Join Queue →';
  if (params.razorpayDuePaise > 0) {
    return `Pay ${formatCompactRupees(params.razorpayDuePaise)} & ${suffix}`;
  }
  if (params.totalOnlineNowPaise > 0) {
    return `Use Wallet & ${suffix}`;
  }
  return suffix;
}

export type BookingFundingSource =
  'razorpay' | 'trimly_wallet' | 'wallet_plus_razorpay' | 'salon_direct' | 'promo_credits' | 'free';

export interface CustomWalletAllocationInput extends DualPaymentCalculationInput {
  /** Optional explicit wallet amount requested by customer (integer paise). Null = use max eligible. */
  customWalletPaise?: number | null;
  minWalletUsagePaise?: number;
  maxWalletUsagePaise?: number;
  maxPromoCreditUsagePaise?: number;
  walletFeePaymentsEnabled?: boolean;
  walletServicePaymentsEnabled?: boolean;
}

export interface CustomWalletAllocationResult extends DualPaymentBreakdown {
  maxEligibleWalletPaise: number;
  remainingCashAfterPaise: number;
  remainingCreditsAfterPaise: number;
  remainingTotalWalletAfterPaise: number;
  fundingSource: BookingFundingSource;
  validationError: string | null;
}

/**
 * Computes exact wallet deduction respecting custom amounts, promotional credit rules,
 * cash-vs-credits priority (credits first for fee only unless service funding allowed),
 * and Admin limits. Integer paise only.
 */
export function calculateCustomWalletAllocation(
  input: CustomWalletAllocationInput
): CustomWalletAllocationResult {
  const safeService = clampPaise(input.serviceAmountPaise);
  const safeDiscount = Math.min(safeService, clampPaise(input.discountPaise ?? 0));
  const finalServicePaise = safeService - safeDiscount;
  const convenienceFeePaise =
    input.feesEnabled === false ? 0 : clampPaise(input.convenienceFeePaise);
  const grossTotalPaise = finalServicePaise + convenienceFeePaise;
  const isFullOnline = input.paymentMode === 'pay_full_online';
  const grossOnlineDue = isFullOnline ? grossTotalPaise : convenienceFeePaise;
  const payAtSalonPaise = isFullOnline ? 0 : finalServicePaise;

  const availCashRaw = clampPaise(input.walletCashAvailablePaise ?? 0);
  const availCreditsRaw =
    input.promoCreditsEnabled !== false ? clampPaise(input.walletCreditsAvailablePaise ?? 0) : 0;

  const feeWalletAllowed = input.walletFeePaymentsEnabled !== false;
  const serviceWalletAllowed = isFullOnline && input.walletServicePaymentsEnabled !== false;

  const maxFeeByCredit = feeWalletAllowed
    ? Math.min(
        convenienceFeePaise,
        availCreditsRaw,
        input.maxPromoCreditUsagePaise != null
          ? clampPaise(input.maxPromoCreditUsagePaise)
          : availCreditsRaw
      )
    : 0;
  const maxServiceByCredit =
    serviceWalletAllowed && input.promoCreditsAllowedForServices
      ? Math.min(
          finalServicePaise,
          Math.max(0, availCreditsRaw - maxFeeByCredit),
          input.maxPromoCreditUsagePaise != null
            ? Math.max(0, clampPaise(input.maxPromoCreditUsagePaise) - maxFeeByCredit)
            : availCreditsRaw
        )
      : 0;
  const maxCreditsEligible = maxFeeByCredit + maxServiceByCredit;

  const maxCashTarget =
    (feeWalletAllowed ? Math.max(0, convenienceFeePaise - maxFeeByCredit) : 0) +
    (serviceWalletAllowed ? Math.max(0, finalServicePaise - maxServiceByCredit) : 0);
  const maxCashEligible = Math.min(availCashRaw, maxCashTarget);

  const rawMaxEligible = maxCreditsEligible + maxCashEligible;
  const adminCap =
    input.maxWalletUsagePaise != null ? clampPaise(input.maxWalletUsagePaise) : rawMaxEligible;
  const maxEligibleWalletPaise = Math.min(grossOnlineDue, rawMaxEligible, adminCap);

  let validationError: string | null = null;
  let desiredTotal = 0;

  if (input.useWallet && grossOnlineDue > 0) {
    if (input.customWalletPaise != null) {
      if (!Number.isFinite(input.customWalletPaise) || input.customWalletPaise < 0) {
        validationError = 'Wallet amount cannot be negative.';
      } else {
        const requested = Math.round(input.customWalletPaise);
        if (requested > grossOnlineDue) {
          validationError = `Cannot exceed online payable amount (${formatCompactRupees(grossOnlineDue)}).`;
        } else if (requested > availCashRaw + availCreditsRaw) {
          validationError = 'Amount exceeds your available Trimmly Wallet balance.';
        } else if (requested > maxEligibleWalletPaise) {
          validationError = `Maximum eligible wallet amount is ${formatCompactRupees(maxEligibleWalletPaise)}.`;
        } else if (
          requested > 0 &&
          input.minWalletUsagePaise != null &&
          requested < input.minWalletUsagePaise &&
          requested !== grossOnlineDue
        ) {
          validationError = `Minimum wallet amount is ${formatCompactRupees(input.minWalletUsagePaise)}.`;
        } else {
          desiredTotal = requested;
        }
      }
    } else {
      desiredTotal = maxEligibleWalletPaise;
    }

    // If partial wallet payments are disabled, require covering full online due
    if (
      validationError == null &&
      input.partialWalletAllowed === false &&
      desiredTotal > 0 &&
      desiredTotal < grossOnlineDue
    ) {
      desiredTotal = 0;
    }
  }

  // Credits first (up to maxCreditsEligible), then Trimmly Cash
  const walletCreditsUsedPaise = Math.min(desiredTotal, maxCreditsEligible);
  const walletCashUsedPaise = Math.min(
    Math.max(0, desiredTotal - walletCreditsUsedPaise),
    maxCashEligible
  );
  const totalWalletUsedPaise = walletCreditsUsedPaise + walletCashUsedPaise;
  const razorpayDuePaise = Math.max(0, grossOnlineDue - totalWalletUsedPaise);

  const remainingCashAfterPaise = Math.max(0, availCashRaw - walletCashUsedPaise);
  const remainingCreditsAfterPaise = Math.max(0, availCreditsRaw - walletCreditsUsedPaise);
  const remainingTotalWalletAfterPaise = remainingCashAfterPaise + remainingCreditsAfterPaise;

  const ownerOnlineEntitlementPaise = isFullOnline ? finalServicePaise : 0;
  const ownerSalonOutstandingPaise = isFullOnline ? 0 : finalServicePaise;

  const fundingSource: BookingFundingSource =
    grossOnlineDue === 0
      ? payAtSalonPaise > 0
        ? 'salon_direct'
        : 'free'
      : totalWalletUsedPaise === 0
        ? 'razorpay'
        : razorpayDuePaise === 0
          ? walletCashUsedPaise === 0
            ? 'promo_credits'
            : 'trimly_wallet'
          : 'wallet_plus_razorpay';

  const feeDisplayMode: 'free' | 'waived' | 'paid' =
    convenienceFeePaise === 0
      ? 'free'
      : walletCreditsUsedPaise >= convenienceFeePaise
        ? 'waived'
        : 'paid';

  const isBalanced =
    totalWalletUsedPaise + razorpayDuePaise + payAtSalonPaise === grossTotalPaise &&
    ownerOnlineEntitlementPaise + ownerSalonOutstandingPaise === finalServicePaise;

  return {
    paymentMode: input.paymentMode,
    serviceAmountPaise: safeService,
    discountPaise: safeDiscount,
    finalServicePaise,
    convenienceFeePaise,
    grossTotalPaise,
    walletCreditsUsedPaise,
    walletCashUsedPaise,
    totalWalletUsedPaise,
    razorpayDuePaise,
    payOnlineNowPaise: grossOnlineDue,
    payAtSalonPaise,
    ownerOnlineEntitlementPaise,
    ownerSalonOutstandingPaise,
    trimlyGrossFeePaise: convenienceFeePaise,
    ownerCommissionPaise: 0,
    requiresRazorpay: razorpayDuePaise > 0,
    requiresOnlinePayment: grossOnlineDue > 0,
    isZeroTotal: grossOnlineDue === 0 && payAtSalonPaise === 0,
    promoFundingSource: walletCreditsUsedPaise > 0 ? 'platform_promo_budget' : 'none',
    isBalanced,
    feeDisplayMode,
    feeExplanation:
      feeDisplayMode === 'paid'
        ? 'This small fee helps us maintain and improve Trimmly. Thank you for supporting us.'
        : null,
    maxEligibleWalletPaise,
    remainingCashAfterPaise,
    remainingCreditsAfterPaise,
    remainingTotalWalletAfterPaise,
    fundingSource,
    validationError
  };
}

export function buildWalletCheckoutButtonLabel(params: {
  bookingKind: 'appointment' | 'live_queue';
  totalWalletUsedPaise: number;
  razorpayDuePaise: number;
  busy?: boolean;
}): string {
  if (params.busy) return 'Processing...';
  const suffix = params.bookingKind === 'appointment' ? 'Confirm' : 'Join Queue';
  const longSuffix = params.bookingKind === 'appointment' ? 'Confirm Appointment' : 'Join Queue';

  if (params.razorpayDuePaise > 0) {
    return `Pay ${formatCompactRupees(params.razorpayDuePaise)} & ${longSuffix}`;
  }
  if (params.totalWalletUsedPaise > 0) {
    return `Pay ${formatCompactRupees(params.totalWalletUsedPaise)} from Wallet & ${suffix}`;
  }
  return longSuffix;
}

/**
 * Splits a refund strictly back to original funding sources (zero lost paise).
 * Priority on partial refunds: Razorpay first (external funds), then Cash, then Promo Credits.
 */
export function resolveWalletRefundSplit(params: {
  requestedRefundPaise: number;
  paidCashPaise: number;
  paidCreditsPaise: number;
  paidRazorpayPaise: number;
}): {
  cashRestoredPaise: number;
  creditsRestoredPaise: number;
  razorpayRefundPaise: number;
  totalRefundPaise: number;
} {
  const cash = clampPaise(params.paidCashPaise);
  const credits = clampPaise(params.paidCreditsPaise);
  const rzp = clampPaise(params.paidRazorpayPaise);
  const maxRefundable = cash + credits + rzp;
  let remaining = Math.min(clampPaise(params.requestedRefundPaise), maxRefundable);

  const razorpayRefundPaise = Math.min(remaining, rzp);
  remaining -= razorpayRefundPaise;

  const cashRestoredPaise = Math.min(remaining, cash);
  remaining -= cashRestoredPaise;

  const creditsRestoredPaise = Math.min(remaining, credits);

  return {
    cashRestoredPaise,
    creditsRestoredPaise,
    razorpayRefundPaise,
    totalRefundPaise: razorpayRefundPaise + cashRestoredPaise + creditsRestoredPaise
  };
}

export interface StaffPaymentBadge {
  tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  headline: string;
  subline: string;
  canCollectAtSalon: boolean;
  remainingAtSalonPaise: number;
}

export function resolveStaffPaymentBadge(params: {
  paymentMode?: BookingPaymentMode | null;
  paymentStatus?: BookingPaymentStatus | null;
  serviceAmountPaise: number;
  salonCollectedPaise?: number;
  refundedPaise?: number;
  convenienceFeePaidPaise?: number;
}): StaffPaymentBadge {
  const service = clampPaise(params.serviceAmountPaise);
  const collected = clampPaise(params.salonCollectedPaise ?? 0);
  const refunded = clampPaise(params.refundedPaise ?? 0);
  const status = params.paymentStatus;

  if (status === 'refunded') {
    return {
      tone: 'danger',
      headline: 'Payment refunded',
      subline: refunded > 0 ? `${formatCompactRupees(refunded)} refunded` : 'No collection due',
      canCollectAtSalon: false,
      remainingAtSalonPaise: 0
    };
  }
  if (status === 'partially_refunded') {
    const netRemaining = Math.max(0, service - refunded - collected);
    return {
      tone: 'warning',
      headline: 'Partially refunded',
      subline: `${formatCompactRupees(refunded)} refunded · Net service ${formatCompactRupees(Math.max(0, service - refunded))}`,
      canCollectAtSalon: params.paymentMode !== 'pay_full_online' && netRemaining > 0,
      remainingAtSalonPaise: params.paymentMode === 'pay_full_online' ? 0 : netRemaining
    };
  }
  if (status === 'pending_verification') {
    return {
      tone: 'warning',
      headline: 'Payment verification pending',
      subline: 'Do not collect until server confirms',
      canCollectAtSalon: false,
      remainingAtSalonPaise: 0
    };
  }
  if (status === 'disputed') {
    return {
      tone: 'danger',
      headline: 'Payment disputed',
      subline: 'Hold settlement pending review',
      canCollectAtSalon: false,
      remainingAtSalonPaise: 0
    };
  }
  if (status === 'fully_paid_online' || params.paymentMode === 'pay_full_online') {
    return {
      tone: 'success',
      headline: 'Fully paid online',
      subline: '₹0 to collect',
      canCollectAtSalon: false,
      remainingAtSalonPaise: 0
    };
  }
  if (status === 'collected_at_salon' || (collected >= service && service > 0)) {
    return {
      tone: 'success',
      headline: 'Paid at salon',
      subline: `${formatCompactRupees(collected)} collected · ₹0 due`,
      canCollectAtSalon: false,
      remainingAtSalonPaise: 0
    };
  }
  const remaining = Math.max(0, service - collected);
  const feePaid = (params.convenienceFeePaidPaise ?? 0) > 0 || status === 'convenience_fee_paid';
  return {
    tone: 'info',
    headline: feePaid ? 'Convenience fee paid' : 'Pay at salon',
    subline: `Collect ${formatCompactRupees(remaining)} at salon`,
    canCollectAtSalon: remaining > 0,
    remainingAtSalonPaise: remaining
  };
}

export interface NetPlatformEconomics {
  grossCustomerCollectionsPaise: number;
  salonOwnerEarningsPaise: number;
  trimlyGrossConvenienceFeesPaise: number;
  gatewayChargesPaise: number;
  taxesOnGatewayPaise: number;
  refundsPaise: number;
  promoCreditsFundedPaise: number;
  netPlatformEarningsPaise: number;
  feeCoversProcessingCost: boolean;
}

/**
 * Separates gross collections, owner earnings, gateway fees, taxes & net platform earnings.
 * Never counts gross customer collections or gross convenience fees as net profit.
 */
export function calculateNetPlatformEconomics(input: {
  grossCustomerCollectionsPaise: number;
  salonOwnerEarningsPaise: number;
  trimlyGrossConvenienceFeesPaise: number;
  gatewayChargesPaise: number;
  taxesOnGatewayPaise: number;
  refundsPaise: number;
  promoCreditsFundedPaise?: number;
}): NetPlatformEconomics {
  const gross = clampPaise(input.grossCustomerCollectionsPaise);
  const owner = clampPaise(input.salonOwnerEarningsPaise);
  const fees = clampPaise(input.trimlyGrossConvenienceFeesPaise);
  const gateway = clampPaise(input.gatewayChargesPaise);
  const tax = clampPaise(input.taxesOnGatewayPaise);
  const refunds = clampPaise(input.refundsPaise);
  const promo = clampPaise(input.promoCreditsFundedPaise ?? 0);

  const netPlatformEarningsPaise = fees - gateway - tax - refunds - promo;
  return {
    grossCustomerCollectionsPaise: gross,
    salonOwnerEarningsPaise: owner,
    trimlyGrossConvenienceFeesPaise: fees,
    gatewayChargesPaise: gateway,
    taxesOnGatewayPaise: tax,
    refundsPaise: refunds,
    promoCreditsFundedPaise: promo,
    netPlatformEarningsPaise,
    feeCoversProcessingCost: fees >= gateway + tax
  };
}

export function estimateGatewayChargePaise(
  onlineAmountPaise: number,
  feeBps = DEFAULT_PLATFORM_PAYMENT_CONTROLS.defaultGatewayFeeBps,
  gstBps = DEFAULT_PLATFORM_PAYMENT_CONTROLS.defaultGstOnFeeBps
): { gatewayPaise: number; gstPaise: number; totalCostPaise: number } {
  const amt = clampPaise(onlineAmountPaise);
  const gatewayPaise = Math.round((amt * Math.max(0, feeBps)) / 10000);
  const gstPaise = Math.round((gatewayPaise * Math.max(0, gstBps)) / 10000);
  return { gatewayPaise, gstPaise, totalCostPaise: gatewayPaise + gstPaise };
}

export interface RefundAllocation {
  totalRefundPaise: number;
  ownerPendingReversalPaise: number;
  ownerAvailableReversalPaise: number;
  transferRecoveryRequiredPaise: number;
  trimlyFeeReversalPaise: number;
  walletCreditsRestorePaise: number;
  walletCashRestorePaise: number;
  razorpayRefundPaise: number;
  isValid: boolean;
}

/**
 * Computes exact proportional refund reversal preserving original funding breakdown.
 * Never refunds more than originally collected.
 */
export function calculateDualPaymentRefundAllocation(params: {
  serviceAmountPaise: number;
  convenienceFeePaise: number;
  walletCreditsUsedPaise: number;
  walletCashUsedPaise: number;
  razorpayPaidPaise: number;
  requestedRefundPaise: number;
  alreadyRefundedPaise?: number;
  ownerEarningStage: 'none' | 'pending' | 'available' | 'settled';
  includeFeeInRefund?: boolean;
}): RefundAllocation {
  const maxCollected =
    clampPaise(params.walletCreditsUsedPaise) +
    clampPaise(params.walletCashUsedPaise) +
    clampPaise(params.razorpayPaidPaise);
  const already = clampPaise(params.alreadyRefundedPaise ?? 0);
  const refundableRemaining = Math.max(0, maxCollected - already);
  const requested = clampPaise(params.requestedRefundPaise);
  const valid = requested > 0 && requested <= refundableRemaining;
  const totalRefundPaise = Math.min(requested, refundableRemaining);

  const feeTarget =
    params.includeFeeInRefund !== false
      ? Math.min(totalRefundPaise, clampPaise(params.convenienceFeePaise))
      : 0;
  const serviceTarget = Math.max(
    0,
    Math.min(clampPaise(params.serviceAmountPaise), totalRefundPaise - feeTarget)
  );

  let ownerPendingReversalPaise = 0;
  let ownerAvailableReversalPaise = 0;
  let transferRecoveryRequiredPaise = 0;
  if (params.ownerEarningStage === 'pending') ownerPendingReversalPaise = serviceTarget;
  else if (params.ownerEarningStage === 'available') ownerAvailableReversalPaise = serviceTarget;
  else if (params.ownerEarningStage === 'settled') transferRecoveryRequiredPaise = serviceTarget;

  // Restore original funding sources in safe priority: Razorpay -> Trimmly Cash -> Trimmly Credits
  let rem = totalRefundPaise;
  const razorpayRefundPaise = Math.min(rem, clampPaise(params.razorpayPaidPaise));
  rem -= razorpayRefundPaise;
  const walletCashRestorePaise = Math.min(rem, clampPaise(params.walletCashUsedPaise));
  rem -= walletCashRestorePaise;
  const walletCreditsRestorePaise = Math.min(rem, clampPaise(params.walletCreditsUsedPaise));

  return {
    totalRefundPaise,
    ownerPendingReversalPaise,
    ownerAvailableReversalPaise,
    transferRecoveryRequiredPaise,
    trimlyFeeReversalPaise: feeTarget,
    walletCreditsRestorePaise,
    walletCashRestorePaise,
    razorpayRefundPaise,
    isValid: valid
  };
}

export function validateOwnerSettlementRequest(params: {
  availablePaise: number;
  requestedPaise: number;
  minSettlementPaise: number;
  maxWithdrawalPaise: number;
  withdrawalsToday: number;
  maxWithdrawalsPerDay: number;
  merchantStatus: MerchantVerificationStatus;
  manualRequestsEnabled: boolean;
}): { allowed: boolean; error: string | null } {
  if (!params.manualRequestsEnabled) {
    return {
      allowed: false,
      error: 'Manual withdrawal requests are currently disabled by Trimmly.'
    };
  }
  if (!isMerchantEligibleForOnlineServices(params.merchantStatus, true)) {
    return {
      allowed: false,
      error: 'Complete bank account verification before requesting a settlement.'
    };
  }
  const req = Math.round(params.requestedPaise);
  if (!Number.isSafeInteger(req) || req <= 0) {
    return { allowed: false, error: 'Enter a valid settlement amount.' };
  }
  if (req < params.minSettlementPaise) {
    return {
      allowed: false,
      error: `Minimum settlement amount is ${formatCompactRupees(params.minSettlementPaise)}.`
    };
  }
  if (req > params.maxWithdrawalPaise) {
    return {
      allowed: false,
      error: `Maximum withdrawal amount is ${formatCompactRupees(params.maxWithdrawalPaise)}.`
    };
  }
  if (req > clampPaise(params.availablePaise)) {
    return { allowed: false, error: 'Requested amount exceeds available online earnings.' };
  }
  if (params.withdrawalsToday >= params.maxWithdrawalsPerDay) {
    return { allowed: false, error: 'Daily withdrawal request limit reached. Try again tomorrow.' };
  }
  return { allowed: true, error: null };
}

export interface OwnerWalletSnapshot {
  shopId: string;
  pendingPaise: number;
  availablePaise: number;
  processingPaise: number;
  settledTotalPaise: number;
  refundDeductionsPaise: number;
  disputedPaise: number;
  salonCollectionsPaise: number;
}

export function aggregateMultiSalonOwnerWallets(
  wallets: readonly OwnerWalletSnapshot[]
): Omit<OwnerWalletSnapshot, 'shopId'> & { salonCount: number } {
  const sum = {
    salonCount: wallets.length,
    pendingPaise: 0,
    availablePaise: 0,
    processingPaise: 0,
    settledTotalPaise: 0,
    refundDeductionsPaise: 0,
    disputedPaise: 0,
    salonCollectionsPaise: 0
  };
  for (const w of wallets) {
    sum.pendingPaise += clampPaise(w.pendingPaise);
    sum.availablePaise += clampPaise(w.availablePaise);
    sum.processingPaise += clampPaise(w.processingPaise);
    sum.settledTotalPaise += clampPaise(w.settledTotalPaise);
    sum.refundDeductionsPaise += clampPaise(w.refundDeductionsPaise);
    sum.disputedPaise += clampPaise(w.disputedPaise);
    sum.salonCollectionsPaise += clampPaise(w.salonCollectionsPaise);
  }
  return sum;
}

export function buildDualPaymentNotifications(params: {
  paymentMode: BookingPaymentMode;
  bookingKind: 'appointment' | 'live_queue';
  serviceAmountPaise: number;
  convenienceFeePaise: number;
}): {
  customer: { title: string; body: string };
  owner: { title: string; body: string } | null;
  staff: { title: string; body: string };
} {
  const svc = formatCompactRupees(params.serviceAmountPaise);
  const total = formatCompactRupees(params.serviceAmountPaise + params.convenienceFeePaise);
  const noun = params.bookingKind === 'appointment' ? 'appointment' : 'queue ticket';
  if (params.paymentMode === 'pay_full_online') {
    return {
      customer: {
        title: 'Payment successful',
        body: `${total} paid successfully. Your ${noun} is confirmed.`
      },
      owner: {
        title: 'New online payment',
        body: `${svc} has been added to your pending earnings.`
      },
      staff: {
        title: 'Fully paid online',
        body: 'Customer has paid online. No service payment is due.'
      }
    };
  }
  return {
    customer: {
      title: 'Convenience fee paid',
      body: `Please pay ${svc} directly at the salon.`
    },
    owner: null,
    staff: {
      title: 'Pay at salon',
      body: `Convenience fee paid. Collect ${svc} at salon.`
    }
  };
}

/**
 * Validates that an Admin payment settings update does not leave checkout with zero valid options.
 */
export function validatePlatformPaymentControlUpdate(
  next: Pick<
    PlatformPaymentControls,
    | 'onlinePaymentsEnabled'
    | 'payAtSalonEnabled'
    | 'fullOnlinePaymentEnabled'
    | 'convenienceFeeEnabled'
  >
): { valid: boolean; error: string | null } {
  if (!next.payAtSalonEnabled && !next.fullOnlinePaymentEnabled) {
    return {
      valid: false,
      error:
        'At least one booking payment option (Pay at Salon or Full Online) must remain enabled.'
    };
  }
  if (!next.onlinePaymentsEnabled && next.fullOnlinePaymentEnabled && !next.payAtSalonEnabled) {
    return {
      valid: false,
      error: 'Cannot disable Online Payments while Full Online is the only active booking option.'
    };
  }
  return { valid: true, error: null };
}

export const RAZORPAY_ROUTE_EVENTS = [
  'transfer.processed',
  'transfer.failed',
  'transfer.reversed',
  'settlement.processed'
] as const;

export const OWNER_EARNINGS_TABS = [
  'overview',
  'earnings',
  'transactions',
  'settlements',
  'bank_account',
  'refunds',
  'reports'
] as const;

export type OwnerEarningsTabKey = (typeof OWNER_EARNINGS_TABS)[number];

/**
 * Reconciles owner wallet balances against immutable ledger entries.
 */
export function reconcileOwnerWalletLedger(
  wallet: Pick<
    OwnerWalletSnapshot,
    'pendingPaise' | 'availablePaise' | 'processingPaise' | 'settledTotalPaise'
  >,
  entries: readonly { entryType: OwnerLedgerEntryType; amountPaise: number }[]
): {
  ledgerPendingPaise: number;
  ledgerAvailablePaise: number;
  ledgerProcessingPaise: number;
  ledgerSettledPaise: number;
  isBalanced: boolean;
  discrepancyPaise: number;
} {
  let pending = 0;
  let available = 0;
  let processing = 0;
  let settled = 0;

  for (const e of entries) {
    const amt = clampPaise(e.amountPaise);
    switch (e.entryType) {
      case 'online_service_pending_credit':
        pending += amt;
        break;
      case 'online_service_release_to_available':
        pending -= amt;
        available += amt;
        break;
      case 'settlement_reserve':
        available -= amt;
        processing += amt;
        break;
      case 'settlement_completed':
        processing -= amt;
        settled += amt;
        break;
      case 'settlement_failed_release':
        processing -= amt;
        available += amt;
        break;
      case 'refund_reversal_pending':
        pending -= amt;
        break;
      case 'refund_reversal_available':
        available -= amt;
        break;
      case 'dispute_hold':
        available -= amt;
        break;
      case 'dispute_release':
        available += amt;
        break;
      default:
        break;
    }
  }

  const discrepancyPaise =
    Math.abs(pending - wallet.pendingPaise) +
    Math.abs(available - wallet.availablePaise) +
    Math.abs(processing - wallet.processingPaise) +
    Math.abs(settled - wallet.settledTotalPaise);

  return {
    ledgerPendingPaise: pending,
    ledgerAvailablePaise: available,
    ledgerProcessingPaise: processing,
    ledgerSettledPaise: settled,
    isBalanced: discrepancyPaise === 0,
    discrepancyPaise
  };
}
