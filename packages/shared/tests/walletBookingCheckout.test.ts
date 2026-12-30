import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildWalletCheckoutButtonLabel,
  calculateCustomWalletAllocation,
  resolveWalletRefundSplit
} from '../src/utils/dualPayments';

const REPO_ROOT = path.resolve(process.cwd());
const read = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8').replace(/\r/g, '');

test('Scenarios 1–6: Pay at Salon fee, Full Wallet payment & Partial Wallet + Razorpay split', () => {
  // Pay at Salon + Wallet covering ₹5 fee
  const payAtSalon = calculateCustomWalletAllocation({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    paymentMode: 'pay_at_salon',
    walletCashAvailablePaise: 40000,
    walletCreditsAvailablePaise: 2500,
    useWallet: true
  });
  assert.equal(payAtSalon.walletCreditsUsedPaise, 500); // credits prioritized for fee
  assert.equal(payAtSalon.walletCashUsedPaise, 0);
  assert.equal(payAtSalon.razorpayDuePaise, 0);
  assert.equal(payAtSalon.payAtSalonPaise, 18000);
  assert.equal(payAtSalon.ownerOnlineEntitlementPaise, 0);
  assert.equal(payAtSalon.remainingCreditsAfterPaise, 2000);
  assert.equal(payAtSalon.isBalanced, true);
  assert.equal(
    buildWalletCheckoutButtonLabel({
      bookingKind: 'live_queue',
      totalWalletUsedPaise: payAtSalon.totalWalletUsedPaise,
      razorpayDuePaise: payAtSalon.razorpayDuePaise
    }),
    'Pay ₹5 from Wallet & Join Queue'
  );

  // Full online + sufficient wallet (₹400 cash + ₹25 credits; service ₹180 + fee ₹5)
  const fullWallet = calculateCustomWalletAllocation({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    paymentMode: 'pay_full_online',
    walletCashAvailablePaise: 40000,
    walletCreditsAvailablePaise: 2500,
    useWallet: true
  });
  assert.equal(fullWallet.walletCreditsUsedPaise, 500); // fee covered by credits
  assert.equal(fullWallet.walletCashUsedPaise, 18000); // service covered by cash (promo blocked for service)
  assert.equal(fullWallet.totalWalletUsedPaise, 18500);
  assert.equal(fullWallet.razorpayDuePaise, 0);
  assert.equal(fullWallet.payAtSalonPaise, 0);
  assert.equal(fullWallet.remainingCashAfterPaise, 22000);
  assert.equal(fullWallet.remainingCreditsAfterPaise, 2000);
  assert.equal(fullWallet.remainingTotalWalletAfterPaise, 24000);
  assert.equal(fullWallet.ownerOnlineEntitlementPaise, 18000);
  assert.equal(fullWallet.fundingSource, 'trimly_wallet');
  assert.equal(
    buildWalletCheckoutButtonLabel({
      bookingKind: 'appointment',
      totalWalletUsedPaise: fullWallet.totalWalletUsedPaise,
      razorpayDuePaise: fullWallet.razorpayDuePaise
    }),
    'Pay ₹185 from Wallet & Confirm'
  );

  // Partial Wallet (₹100 cash) + Razorpay (₹85)
  const split = calculateCustomWalletAllocation({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    paymentMode: 'pay_full_online',
    walletCashAvailablePaise: 10000,
    walletCreditsAvailablePaise: 0,
    useWallet: true
  });
  assert.equal(split.totalWalletUsedPaise, 10000);
  assert.equal(split.razorpayDuePaise, 8500);
  assert.equal(split.fundingSource, 'wallet_plus_razorpay');
  assert.equal(split.isBalanced, true);
  assert.equal(
    buildWalletCheckoutButtonLabel({
      bookingKind: 'appointment',
      totalWalletUsedPaise: split.totalWalletUsedPaise,
      razorpayDuePaise: split.razorpayDuePaise
    }),
    'Pay ₹85 & Confirm Appointment'
  );
});

test('Scenarios 7–12 & 22: Zero balance, promo restrictions, FREE fee, custom amount validation & Admin disable', () => {
  // Zero wallet balance
  const zero = calculateCustomWalletAllocation({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    paymentMode: 'pay_at_salon',
    walletCashAvailablePaise: 0,
    walletCreditsAvailablePaise: 0,
    useWallet: true
  });
  assert.equal(zero.totalWalletUsedPaise, 0);
  assert.equal(zero.razorpayDuePaise, 500);

  // Promo credits cannot cover salon services by default
  const promoOnly = calculateCustomWalletAllocation({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    paymentMode: 'pay_full_online',
    walletCashAvailablePaise: 0,
    walletCreditsAvailablePaise: 30000,
    useWallet: true,
    promoCreditsAllowedForServices: false
  });
  assert.equal(promoOnly.walletCreditsUsedPaise, 500); // fee only!
  assert.equal(promoOnly.razorpayDuePaise, 18000);

  // Free convenience fee + Pay at Salon -> zero Razorpay order
  const freeAtSalon = calculateCustomWalletAllocation({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 0,
    feesEnabled: false,
    paymentMode: 'pay_at_salon',
    walletCashAvailablePaise: 50000,
    useWallet: true
  });
  assert.equal(freeAtSalon.totalWalletUsedPaise, 0);
  assert.equal(freeAtSalon.razorpayDuePaise, 0);
  assert.equal(freeAtSalon.feeDisplayMode, 'free');
  assert.equal(
    buildWalletCheckoutButtonLabel({
      bookingKind: 'appointment',
      totalWalletUsedPaise: 0,
      razorpayDuePaise: 0
    }),
    'Confirm Appointment'
  );

  // Custom wallet amount (₹100 of ₹185)
  const custom = calculateCustomWalletAllocation({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    paymentMode: 'pay_full_online',
    walletCashAvailablePaise: 42500,
    useWallet: true,
    customWalletPaise: 10000
  });
  assert.equal(custom.totalWalletUsedPaise, 10000);
  assert.equal(custom.razorpayDuePaise, 8500);
  assert.equal(custom.validationError, null);

  // Negative & over-balance custom amount rejected
  const neg = calculateCustomWalletAllocation({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    paymentMode: 'pay_full_online',
    walletCashAvailablePaise: 42500,
    useWallet: true,
    customWalletPaise: -100
  });
  assert.ok(neg.validationError?.includes('negative'));

  const over = calculateCustomWalletAllocation({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    paymentMode: 'pay_full_online',
    walletCashAvailablePaise: 5000,
    useWallet: true,
    customWalletPaise: 10000
  });
  assert.ok(over.validationError?.includes('exceeds'));

  // Admin disables wallet service payments
  const adminOff = calculateCustomWalletAllocation({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    paymentMode: 'pay_full_online',
    walletCashAvailablePaise: 50000,
    walletServicePaymentsEnabled: false,
    useWallet: true
  });
  assert.equal(adminOff.walletCashUsedPaise, 500); // fee only
  assert.equal(adminOff.razorpayDuePaise, 18000);
});

test('Scenarios 17–18: Split refund restores Razorpay, Trimmly Cash & Credits accurately', () => {
  const full = resolveWalletRefundSplit({
    requestedRefundPaise: 18500,
    paidCashPaise: 10000,
    paidCreditsPaise: 500,
    paidRazorpayPaise: 8000
  });
  assert.deepEqual(full, {
    cashRestoredPaise: 10000,
    creditsRestoredPaise: 500,
    razorpayRefundPaise: 8000,
    totalRefundPaise: 18500
  });

  const partial = resolveWalletRefundSplit({
    requestedRefundPaise: 12000,
    paidCashPaise: 10000,
    paidCreditsPaise: 500,
    paidRazorpayPaise: 8000
  });
  assert.equal(partial.razorpayRefundPaise, 8000); // external funds refunded first
  assert.equal(partial.cashRestoredPaise, 4000);
  assert.equal(partial.creditsRestoredPaise, 0);
  assert.equal(partial.totalRefundPaise, 12000);
});

test('Migration, Customer WalletCheckoutCard & Admin Wallet Settings contracts', () => {
  const sql = read(
    'supabase/migrations/20261227000003_wallet_booking_payments_and_reservations.sql'
  );
  assert.ok(sql.includes('wallet_service_payments_enabled BOOLEAN NOT NULL DEFAULT false'));
  assert.ok(sql.includes('reserve_wallet_for_booking'));
  assert.ok(sql.includes('release_wallet_booking_reservation'));
  assert.ok(sql.includes('release_expired_wallet_reservations'));
  assert.ok(sql.includes('admin_update_wallet_booking_controls'));
  assert.ok(sql.includes('FOR UPDATE'));
  assert.ok(sql.includes('SET search_path = public'));

  assert.ok(
    read('apps/customer/src/screens/ShopDetail/WalletCheckoutCard.tsx').includes('Trimmly Wallet')
  );
  assert.ok(
    read('apps/customer/src/screens/ShopDetail/ShopDetailModal.tsx').includes('<WalletCheckoutCard')
  );
  assert.ok(
    read('apps/customer/src/screens/ShopDetail/CheckoutPriceBreakdown.tsx').includes(
      'Trimmly Credits applied'
    )
  );
  assert.ok(
    read('apps/admin/mobile/src/screens/Fees/FeesPaymentControlsTab.tsx').includes(
      'Wallet Booking Settings'
    )
  );
});
