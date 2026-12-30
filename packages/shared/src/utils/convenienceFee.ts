export const DEFAULT_CONVENIENCE_FEE_PAISE = 500;
export const OWNER_COMMISSION_RATE = 0;

export type SettlementStatus =
  'open' | 'pending' | 'partially_paid' | 'paid' | 'overdue' | 'disputed' | 'adjusted' | 'reversed';

export interface OnlinePaymentBreakdown {
  servicePricePaise: number;
  discountPaise: number;
  finalServicePaise: number;
  convenienceFeePaise: number;
  customerTotalPaise: number;
  ownerServiceRevenuePaise: number;
  quickCutFeePaise: number;
  ownerSettlementDuePaise: 0;
  ownerCommissionPaise: 0;
}

export interface WalkinPaymentBreakdown {
  servicePricePaise: number;
  discountPaise: number;
  finalServicePaise: number;
  convenienceFeePaise: number;
  customerTotalPaise: number;
  ownerCollectsPaise: number;
  ownerServiceRevenuePaise: number;
  ownerSettlementDuePaise: number;
  ownerCommissionPaise: 0;
}

function clampPaise(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.round(value));
}

export function calculateOnlineBreakdown(
  servicePricePaise: number,
  discountPaise = 0,
  feePaise = DEFAULT_CONVENIENCE_FEE_PAISE
): OnlinePaymentBreakdown {
  const safePrice = clampPaise(servicePricePaise);
  const safeDiscount = Math.min(safePrice, clampPaise(discountPaise));
  const finalServicePaise = safePrice - safeDiscount;
  const convenienceFeePaise = clampPaise(feePaise);

  return {
    servicePricePaise: safePrice,
    discountPaise: safeDiscount,
    finalServicePaise,
    convenienceFeePaise,
    customerTotalPaise: finalServicePaise + convenienceFeePaise,
    ownerServiceRevenuePaise: finalServicePaise,
    quickCutFeePaise: convenienceFeePaise,
    ownerSettlementDuePaise: 0,
    ownerCommissionPaise: 0
  };
}

export function calculateWalkinBreakdown(
  servicePricePaise: number,
  discountPaise = 0,
  feePaise = DEFAULT_CONVENIENCE_FEE_PAISE,
  feeCollected = true
): WalkinPaymentBreakdown {
  const safePrice = clampPaise(servicePricePaise);
  const safeDiscount = Math.min(safePrice, clampPaise(discountPaise));
  const finalServicePaise = safePrice - safeDiscount;
  const convenienceFeePaise = clampPaise(feePaise);
  const collectedFee = feeCollected ? convenienceFeePaise : 0;

  return {
    servicePricePaise: safePrice,
    discountPaise: safeDiscount,
    finalServicePaise,
    convenienceFeePaise,
    customerTotalPaise: finalServicePaise + collectedFee,
    ownerCollectsPaise: finalServicePaise + collectedFee,
    ownerServiceRevenuePaise: finalServicePaise,
    ownerSettlementDuePaise: collectedFee,
    ownerCommissionPaise: 0
  };
}

export function calculateOwnerCommission(servicePricePaise: number): {
  commissionPaise: 0;
  ownerKeepsPaise: number;
} {
  return {
    commissionPaise: 0,
    ownerKeepsPaise: clampPaise(servicePricePaise)
  };
}

export function deriveSettlementStatus(params: {
  balancePaise: number;
  settledPaise: number;
  openDisputes?: number;
  reversedPaise?: number;
  isOverdue?: boolean;
}): SettlementStatus {
  if ((params.openDisputes ?? 0) > 0) return 'disputed';
  if (params.balancePaise < 0) return 'adjusted';
  if (params.balancePaise === 0) {
    if (params.settledPaise > 0) return 'paid';
    if ((params.reversedPaise ?? 0) > 0) return 'reversed';
    return 'open';
  }
  if (params.isOverdue) return 'overdue';
  if (params.settledPaise > 0) return 'partially_paid';
  return 'pending';
}

export function applySettlementPayment(
  currentBalancePaise: number,
  paymentPaise: number
): { acceptedPaise: number; remainingBalancePaise: number } {
  const safeBalance = Math.max(0, Math.round(currentBalancePaise));
  const safePayment = Math.round(paymentPaise);
  if (!Number.isSafeInteger(safePayment) || safePayment <= 0) {
    throw new Error('Settlement payment must be a positive integer paise amount.');
  }
  if (safePayment > safeBalance) {
    throw new Error('Settlement payment cannot exceed outstanding balance.');
  }
  return {
    acceptedPaise: safePayment,
    remainingBalancePaise: safeBalance - safePayment
  };
}

export interface MixedTransactionInput {
  channel: 'online' | 'walkin';
  status: 'completed' | 'cancelled' | 'no_show' | 'waiting' | 'in_service';
  finalPricePaise: number | null;
  feePaise: number;
  feeCollected?: boolean;
  refunded?: boolean;
}

export function summarizeMixedTransactions(
  items: MixedTransactionInput[],
  settledPaise = 0
): {
  ownerServiceRevenuePaise: number;
  onlineFeeCollectedPaise: number;
  walkinFeeCollectedPaise: number;
  walkinFeeUncollectedPaise: number;
  refundedOnlineFeePaise: number;
  quickCutTotalFeesPaise: number;
  ownerSettlementDuePaise: number;
  unknownPriceCount: number;
} {
  let ownerServiceRevenuePaise = 0;
  let onlineFeeCollectedPaise = 0;
  let walkinFeeCollectedPaise = 0;
  let walkinFeeUncollectedPaise = 0;
  let refundedOnlineFeePaise = 0;
  let unknownPriceCount = 0;

  for (const item of items) {
    const fee = clampPaise(item.feePaise);

    if (item.channel === 'online') {
      if (item.status === 'cancelled' || item.status === 'no_show') {
        if (item.refunded) refundedOnlineFeePaise += fee;
        continue;
      }
      if (item.status === 'completed') {
        if (item.finalPricePaise == null) unknownPriceCount++;
        else ownerServiceRevenuePaise += clampPaise(item.finalPricePaise);
        onlineFeeCollectedPaise += fee;
      }
      continue;
    }

    // Walk-in channel
    if (item.status === 'cancelled' || item.status === 'no_show') {
      continue; // No retained settlement obligation for cancelled/no-show walk-ins
    }
    if (item.status === 'completed') {
      if (item.finalPricePaise == null) unknownPriceCount++;
      else ownerServiceRevenuePaise += clampPaise(item.finalPricePaise);

      if (item.feeCollected) walkinFeeCollectedPaise += fee;
      else walkinFeeUncollectedPaise += fee;
    }
  }

  const quickCutTotalFeesPaise = onlineFeeCollectedPaise + walkinFeeCollectedPaise;
  const safeSettled = Math.min(walkinFeeCollectedPaise, clampPaise(settledPaise));
  const ownerSettlementDuePaise = Math.max(0, walkinFeeCollectedPaise - safeSettled);

  return {
    ownerServiceRevenuePaise,
    onlineFeeCollectedPaise,
    walkinFeeCollectedPaise,
    walkinFeeUncollectedPaise,
    refundedOnlineFeePaise,
    quickCutTotalFeesPaise,
    ownerSettlementDuePaise,
    unknownPriceCount
  };
}

/**
 * Formats dynamic convenience fee communication without ever hardcoding ₹5.
 */
export function formatDynamicConvenienceFeeCopy(
  feePaise: number,
  feeEnabled = true
): {
  label: string;
  explanation: string | null;
  isFree: boolean;
} {
  const safeFee = feeEnabled ? clampPaise(feePaise) : 0;
  if (safeFee <= 0) {
    return {
      label: 'Convenience fee: FREE',
      explanation: null,
      isFree: true
    };
  }
  const rupees = safeFee % 100 === 0 ? String(safeFee / 100) : (safeFee / 100).toFixed(2);
  return {
    label: `Convenience fee: ₹${rupees}`,
    explanation: `A small ₹${rupees} convenience fee helps us maintain Trimmly and improve your booking experience. Thank you for supporting us.`,
    isFree: false
  };
}
