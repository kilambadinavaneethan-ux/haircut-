/**
 * Official Razorpay Route Transfer & Reversal Integration Helpers.
 *
 * Strictly feature-flagged OFF by default until:
 *   1. Razorpay Route is enabled on the merchant account.
 *   2. Linked accounts (shops) pass KYC / bank verification.
 *   3. Server-side RAZORPAY_ROUTE_ENABLED=true is explicitly set.
 *
 * Uses ONLY officially documented Razorpay Route endpoints:
 *   - POST /v1/payments/:payment_id/transfers
 *   - POST /v1/transfers/:transfer_id/reversals
 *   - GET  /v1/transfers/:transfer_id
 */

export interface RouteTransferRequest {
  providerAccountId: string;
  amountPaise: number;
  currency?: 'INR';
  onHold: boolean;
  onHoldUntilUnix?: number;
  notes?: Record<string, string>;
}

export function isRouteEnabled(): boolean {
  return (Deno.env.get('RAZORPAY_ROUTE_ENABLED') ?? '').trim().toLowerCase() === 'true';
}

export function buildOfficialRouteTransferPayload(req: RouteTransferRequest): {
  transfers: Array<{
    account: string;
    amount: number;
    currency: 'INR';
    on_hold: 0 | 1;
    on_hold_until?: number;
    notes: Record<string, string>;
  }>;
} {
  if (!req.providerAccountId.startsWith('acc_')) {
    throw new Error('Invalid Razorpay linked account ID (expected acc_*).');
  }
  const safeAmount = Math.round(req.amountPaise);
  if (!Number.isSafeInteger(safeAmount) || safeAmount <= 0) {
    throw new Error('Route transfer amount must be a positive integer in paise.');
  }
  return {
    transfers: [
      {
        account: req.providerAccountId,
        amount: safeAmount,
        currency: req.currency ?? 'INR',
        on_hold: req.onHold ? 1 : 0,
        ...(req.onHold && req.onHoldUntilUnix ? { on_hold_until: req.onHoldUntilUnix } : {}),
        notes: req.notes ?? {}
      }
    ]
  };
}

export function buildOfficialRouteReversalPayload(
  amountPaise: number,
  notes: Record<string, string> = {}
): { amount: number; notes: Record<string, string> } {
  const safeAmount = Math.round(amountPaise);
  if (!Number.isSafeInteger(safeAmount) || safeAmount <= 0) {
    throw new Error('Reversal amount must be a positive integer in paise.');
  }
  return { amount: safeAmount, notes };
}
