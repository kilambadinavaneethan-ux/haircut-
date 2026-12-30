import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { calculateBookingRefundPlan } from '../src/utils/refundPolicy';

const REPO_ROOT = path.resolve(process.cwd());
const read = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8').replace(/\r/g, '');

test('Full wallet refund restores Cash to Cash and Credits to Credits (never converts cash to promo)', () => {
  const plan = calculateBookingRefundPlan({
    reason: 'customer_cancellation',
    servicePaidPaise: 18000,
    convenienceFeePaidPaise: 500,
    paidCashPaise: 18000,
    paidCreditsPaise: 500,
    paidRazorpayPaise: 0
  });
  assert.equal(plan.eligible, true);
  assert.equal(plan.totalRefundPaise, 18500);
  assert.equal(plan.cashToWalletPaise, 18000);
  assert.equal(plan.creditsToWalletPaise, 500);
  assert.equal(plan.razorpayToOriginalPaise, 0);
  assert.equal(plan.ownerReversalPaise, 18000);
  assert.equal(plan.destination, 'trimly_wallet');
  assert.equal(plan.destinationLabel, 'Trimmly Wallet');
});

test('Razorpay payment preserves original-source refund unless explicit opt-in consent given', () => {
  const defaultPlan = calculateBookingRefundPlan({
    reason: 'salon_cancellation',
    servicePaidPaise: 18000,
    convenienceFeePaidPaise: 500,
    paidCashPaise: 0,
    paidCreditsPaise: 0,
    paidRazorpayPaise: 18500,
    alternativeWalletRefundAllowed: true,
    customerConsentedWalletAlternative: false
  });
  assert.equal(defaultPlan.destination, 'razorpay_original');
  assert.equal(defaultPlan.razorpayToOriginalPaise, 18500);
  assert.equal(defaultPlan.cashToWalletPaise, 0);
  assert.equal(defaultPlan.requiresConsentForWalletAlternative, true);

  const consented = calculateBookingRefundPlan({
    reason: 'salon_cancellation',
    servicePaidPaise: 18000,
    convenienceFeePaidPaise: 500,
    paidCashPaise: 0,
    paidCreditsPaise: 0,
    paidRazorpayPaise: 18500,
    alternativeWalletRefundAllowed: true,
    customerConsentedWalletAlternative: true
  });
  assert.equal(consented.destination, 'trimly_wallet');
  assert.equal(consented.cashToWalletPaise, 18500); // cash, NEVER expiring promo credits!
  assert.equal(consented.creditsToWalletPaise, 0);
  assert.equal(consented.razorpayToOriginalPaise, 0);
});

test('Mixed payment refunds each component to original source & prevents over-refund', () => {
  const mixed = calculateBookingRefundPlan({
    reason: 'booking_confirmation_failure',
    servicePaidPaise: 18000,
    convenienceFeePaidPaise: 500,
    paidCashPaise: 10000,
    paidCreditsPaise: 0,
    paidRazorpayPaise: 8500
  });
  assert.equal(mixed.destination, 'mixed_original_sources');
  assert.equal(mixed.razorpayToOriginalPaise, 8500);
  assert.equal(mixed.cashToWalletPaise, 10000);

  // Already refunded -> ineligible (prevents duplicate refunds)
  const dup = calculateBookingRefundPlan({
    reason: 'duplicate_payment',
    servicePaidPaise: 18000,
    convenienceFeePaidPaise: 500,
    paidCashPaise: 18500,
    paidCreditsPaise: 0,
    paidRazorpayPaise: 0,
    alreadyRefundedPaise: 18500
  });
  assert.equal(dup.eligible, false);
  assert.equal(dup.totalRefundPaise, 0);
});

test('Partial service cancellation & strict cancellation policy work accurately', () => {
  const partial = calculateBookingRefundPlan({
    reason: 'partial_service_cancellation',
    servicePaidPaise: 30000,
    convenienceFeePaidPaise: 500,
    paidCashPaise: 30500,
    paidCreditsPaise: 0,
    paidRazorpayPaise: 0,
    partialServiceRefundPaise: 12000
  });
  assert.equal(partial.eligible, true);
  assert.equal(partial.totalRefundPaise, 12000);
  assert.equal(partial.feeRefundPaise, 0);
  assert.equal(partial.ownerReversalPaise, 12000);

  const strict = calculateBookingRefundPlan({
    reason: 'customer_cancellation',
    servicePaidPaise: 18000,
    convenienceFeePaidPaise: 500,
    paidCashPaise: 18500,
    paidCreditsPaise: 0,
    paidRazorpayPaise: 0,
    cancellationRefundPolicy: 'strict'
  });
  assert.equal(strict.eligible, false);
});

test('Refund SQL migration, Customer modals & Admin Refund Settings contracts', () => {
  const sql = read('supabase/migrations/20261227000004_wallet_refund_policy_and_rpc.sql');
  assert.ok(sql.includes('process_booking_refund_atomic'));
  assert.ok(sql.includes('admin_update_refund_settings'));
  assert.ok(sql.includes('alternative_wallet_refund_enabled BOOLEAN NOT NULL DEFAULT false'));
  assert.ok(sql.includes('refund_reversal_pending'));
  assert.ok(sql.includes('transfer_reversal_recovery'));
  assert.ok(sql.includes('FOR UPDATE'));
  assert.ok(sql.includes('SET search_path = public'));

  assert.ok(
    read('apps/customer/src/components/refunds/CancelRefundModal.tsx').includes('Cancel Booking?')
  );
  assert.ok(
    read('apps/customer/src/components/refunds/CancelRefundModal.tsx').includes('Cancel & Refund')
  );
  assert.ok(
    read('apps/customer/src/components/refunds/RefundSuccessModal.tsx').includes('backendConfirmed')
  );
  assert.ok(
    read('apps/customer/src/components/refunds/RefundSuccessModal.tsx').includes(
      'Refund Successful!'
    )
  );
  assert.ok(
    read('apps/admin/mobile/src/screens/Fees/FeesPaymentControlsTab.tsx').includes(
      'Refund Settings'
    )
  );
});
