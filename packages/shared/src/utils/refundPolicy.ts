/**
 * Trimmly Refund Eligibility, Destination Rules & Owner Reversal Engine
 * (Pure Integer Paise — Zero Floats — Never Refunds More Than Collected).
 *
 * Core invariants:
 *   - Trimmly Cash refunds strictly to Trimmly Cash (never converted to expiring promo credits).
 *   - Trimmly Credits restore to Trimmly Credits per existing credit rules.
 *   - Razorpay refunds preserve original-source refund by default.
 *   - Alternative wallet refund for Razorpay requires explicit opt-in consent & provider/legal flag.
 *   - Mixed payments return each component to its original funding source.
 */

export type RefundReason =
  | 'customer_cancellation'
  | 'salon_cancellation'
  | 'salon_closure'
  | 'staff_unavailable'
  | 'booking_confirmation_failure'
  | 'duplicate_payment'
  | 'appointment_rejection'
  | 'eligible_queue_cancellation'
  | 'partial_service_cancellation';

export type FeeRefundPolicy = 'always_refund' | 'salon_fault_only' | 'never_refund';
export type CancellationRefundPolicy = 'full_before_service' | 'service_only' | 'strict';
export type RefundDestination = 'trimly_wallet' | 'razorpay_original' | 'mixed_original_sources';

export const SALON_OR_PLATFORM_FAULT_REASONS: ReadonlySet<RefundReason> = new Set([
  'salon_cancellation',
  'salon_closure',
  'staff_unavailable',
  'booking_confirmation_failure',
  'duplicate_payment',
  'appointment_rejection'
]);

export interface RefundCalculationInput {
  reason: RefundReason;
  servicePaidPaise: number;
  convenienceFeePaidPaise: number;
  paidCashPaise: number;
  paidCreditsPaise: number;
  paidRazorpayPaise: number;
  /** Optional explicit partial refund amount for partial_service_cancellation. */
  partialServiceRefundPaise?: number | null;
  feeRefundPolicy?: FeeRefundPolicy;
  cancellationRefundPolicy?: CancellationRefundPolicy;
  alreadyRefundedPaise?: number;
  /** True ONLY when provider + legal rules allow AND customer explicitly consented. */
  customerConsentedWalletAlternative?: boolean;
  alternativeWalletRefundAllowed?: boolean;
}

export interface RefundCalculationResult {
  eligible: boolean;
  totalCollectedPaise: number;
  serviceRefundPaise: number;
  feeRefundPaise: number;
  totalRefundPaise: number;
  cashToWalletPaise: number;
  creditsToWalletPaise: number;
  razorpayToOriginalPaise: number;
  ownerReversalPaise: number;
  trimlyFeeReversalPaise: number;
  destination: RefundDestination;
  destinationLabel: string;
  requiresConsentForWalletAlternative: boolean;
  summaryMessage: string;
}

function clamp(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.round(v));
}

export function calculateBookingRefundPlan(input: RefundCalculationInput): RefundCalculationResult {
  const paidCash = clamp(input.paidCashPaise);
  const paidCredits = clamp(input.paidCreditsPaise);
  const paidRazorpay = clamp(input.paidRazorpayPaise);
  const totalCollectedPaise = paidCash + paidCredits + paidRazorpay;
  const alreadyRefunded = clamp(input.alreadyRefundedPaise ?? 0);
  const maxRemaining = Math.max(0, totalCollectedPaise - alreadyRefunded);

  if (maxRemaining === 0) {
    return {
      eligible: false,
      totalCollectedPaise,
      serviceRefundPaise: 0,
      feeRefundPaise: 0,
      totalRefundPaise: 0,
      cashToWalletPaise: 0,
      creditsToWalletPaise: 0,
      razorpayToOriginalPaise: 0,
      ownerReversalPaise: 0,
      trimlyFeeReversalPaise: 0,
      destination: 'trimly_wallet',
      destinationLabel: 'No refund due',
      requiresConsentForWalletAlternative: false,
      summaryMessage: 'No refundable balance remains for this booking.'
    };
  }

  const isFault = SALON_OR_PLATFORM_FAULT_REASONS.has(input.reason);
  const feePolicy: FeeRefundPolicy = input.feeRefundPolicy ?? 'salon_fault_only';
  const cancelPolicy: CancellationRefundPolicy =
    input.cancellationRefundPolicy ?? 'full_before_service';

  const svcPaid = clamp(input.servicePaidPaise);
  const feePaid = clamp(input.convenienceFeePaidPaise);

  let serviceRefundPaise: number;
  let feeRefundPaise: number;

  if (input.reason === 'partial_service_cancellation') {
    serviceRefundPaise = Math.min(svcPaid, clamp(input.partialServiceRefundPaise ?? 0));
    feeRefundPaise = 0;
  } else if (isFault) {
    serviceRefundPaise = svcPaid;
    feeRefundPaise = feePaid;
  } else if (cancelPolicy === 'strict') {
    serviceRefundPaise = 0;
    feeRefundPaise = 0;
  } else {
    serviceRefundPaise = svcPaid;
    feeRefundPaise =
      feePolicy === 'always_refund'
        ? feePaid
        : feePolicy === 'never_refund'
          ? 0
          : cancelPolicy === 'full_before_service'
            ? feePaid
            : 0;
  }

  const totalRefundPaise = Math.min(maxRemaining, serviceRefundPaise + feeRefundPaise);
  if (totalRefundPaise === 0) {
    return {
      eligible: false,
      totalCollectedPaise,
      serviceRefundPaise: 0,
      feeRefundPaise: 0,
      totalRefundPaise: 0,
      cashToWalletPaise: 0,
      creditsToWalletPaise: 0,
      razorpayToOriginalPaise: 0,
      ownerReversalPaise: 0,
      trimlyFeeReversalPaise: 0,
      destination: 'trimly_wallet',
      destinationLabel: 'Non-refundable',
      requiresConsentForWalletAlternative: false,
      summaryMessage: 'This booking is not eligible for a refund under the current policy.'
    };
  }

  // Clamp component refunds strictly to original funding sources (never exceed collected!)
  // Priority on partial refunds: external Razorpay first, then Trimmly Cash, then Credits.
  let remaining = totalRefundPaise;
  const rawRazorpay = Math.min(remaining, paidRazorpay);
  remaining -= rawRazorpay;
  let cashToWalletPaise = Math.min(remaining, paidCash);
  remaining -= cashToWalletPaise;
  const creditsToWalletPaise = Math.min(remaining, paidCredits);

  const canRedirectRzpToWallet = Boolean(
    input.alternativeWalletRefundAllowed && input.customerConsentedWalletAlternative
  );
  let razorpayToOriginalPaise = rawRazorpay;
  if (canRedirectRzpToWallet && rawRazorpay > 0) {
    // Only redirect to Trimmly Cash (never expiring promo credits!) with explicit consent.
    cashToWalletPaise += rawRazorpay;
    razorpayToOriginalPaise = 0;
  }

  const hasWalletDest = cashToWalletPaise + creditsToWalletPaise > 0;
  const hasRazorpayDest = razorpayToOriginalPaise > 0;

  const destination: RefundDestination =
    hasWalletDest && hasRazorpayDest
      ? 'mixed_original_sources'
      : hasRazorpayDest
        ? 'razorpay_original'
        : 'trimly_wallet';

  const destinationLabel =
    destination === 'trimly_wallet'
      ? 'Trimmly Wallet'
      : destination === 'razorpay_original'
        ? 'Original Payment Method (Razorpay)'
        : 'Original Sources (Trimmly Wallet + Razorpay)';

  const summaryMessage =
    destination === 'trimly_wallet'
      ? 'Your eligible refund will be credited to your Trimmly Wallet. You can use it for future bookings.'
      : destination === 'razorpay_original'
        ? 'Your eligible refund will be returned to your original payment method via Razorpay.'
        : 'Each payment component will be refunded back to its original funding source.';

  const ownerReversalPaise = Math.min(svcPaid, serviceRefundPaise);
  const trimlyFeeReversalPaise = Math.min(feePaid, feeRefundPaise);

  return {
    eligible: true,
    totalCollectedPaise,
    serviceRefundPaise,
    feeRefundPaise,
    totalRefundPaise,
    cashToWalletPaise,
    creditsToWalletPaise,
    razorpayToOriginalPaise,
    ownerReversalPaise,
    trimlyFeeReversalPaise,
    destination,
    destinationLabel,
    requiresConsentForWalletAlternative: Boolean(
      paidRazorpay > 0 &&
      input.alternativeWalletRefundAllowed &&
      !input.customerConsentedWalletAlternative
    ),
    summaryMessage
  };
}
