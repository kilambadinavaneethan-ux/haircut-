import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  aggregateMultiSalonOwnerWallets,
  buildDualCheckoutButtonLabel,
  buildDualPaymentNotifications,
  calculateDualPaymentBreakdown,
  calculateDualPaymentRefundAllocation,
  calculateNetPlatformEconomics,
  DEFAULT_PLATFORM_PAYMENT_CONTROLS,
  estimateGatewayChargePaise,
  reconcileOwnerWalletLedger,
  resolveEffectivePaymentControls,
  resolveStaffPaymentBadge,
  validateOwnerSettlementRequest,
  validatePlatformPaymentControlUpdate,
  type OwnerLedgerEntryType
} from '../src/utils/dualPayments';

const REPO_ROOT = path.resolve(process.cwd());
const read = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8').replace(/\r/g, '');

test('Scenarios 1 & 2: ₹180 service + ₹5 fee — Pay at Salon vs Full Online', () => {
  const payAtSalon = calculateDualPaymentBreakdown({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    feesEnabled: true,
    paymentMode: 'pay_at_salon'
  });
  assert.equal(payAtSalon.payOnlineNowPaise, 500);
  assert.equal(payAtSalon.payAtSalonPaise, 18000);
  assert.equal(payAtSalon.grossTotalPaise, 18500);
  assert.equal(payAtSalon.ownerOnlineEntitlementPaise, 0);
  assert.equal(payAtSalon.ownerSalonOutstandingPaise, 18000);
  assert.equal(payAtSalon.trimlyGrossFeePaise, 500);
  assert.equal(payAtSalon.ownerCommissionPaise, 0);
  assert.equal(payAtSalon.isBalanced, true);
  assert.equal(
    buildDualCheckoutButtonLabel({
      paymentMode: 'pay_at_salon',
      bookingKind: 'appointment',
      razorpayDuePaise: 500,
      totalOnlineNowPaise: 500
    }),
    'Pay ₹5 & Confirm Appointment →'
  );
  assert.equal(
    buildDualCheckoutButtonLabel({
      paymentMode: 'pay_at_salon',
      bookingKind: 'live_queue',
      razorpayDuePaise: 500,
      totalOnlineNowPaise: 500
    }),
    'Pay ₹5 & Join Queue →'
  );

  const fullOnline = calculateDualPaymentBreakdown({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    feesEnabled: true,
    paymentMode: 'pay_full_online'
  });
  assert.equal(fullOnline.payOnlineNowPaise, 18500);
  assert.equal(fullOnline.payAtSalonPaise, 0);
  assert.equal(fullOnline.ownerOnlineEntitlementPaise, 18000);
  assert.equal(fullOnline.ownerSalonOutstandingPaise, 0);
  assert.equal(fullOnline.trimlyGrossFeePaise, 500);
  assert.equal(fullOnline.isBalanced, true);
  assert.equal(
    buildDualCheckoutButtonLabel({
      paymentMode: 'pay_full_online',
      bookingKind: 'appointment',
      razorpayDuePaise: 18500,
      totalOnlineNowPaise: 18500
    }),
    'Pay ₹185 & Confirm Appointment →'
  );
});

test('Scenarios 3, 4 & 33: Zero convenience fee, multiple services & zero-amount checkout', () => {
  const freeAtSalon = calculateDualPaymentBreakdown({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    feesEnabled: false,
    paymentMode: 'pay_at_salon'
  });
  assert.equal(freeAtSalon.requiresRazorpay, false);
  assert.equal(freeAtSalon.payOnlineNowPaise, 0);
  assert.equal(freeAtSalon.feeDisplayMode, 'free');
  assert.equal(freeAtSalon.feeExplanation, null);
  assert.equal(
    buildDualCheckoutButtonLabel({
      paymentMode: 'pay_at_salon',
      bookingKind: 'appointment',
      razorpayDuePaise: 0,
      totalOnlineNowPaise: 0
    }),
    'Confirm Appointment →'
  );

  const freeFullOnline = calculateDualPaymentBreakdown({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    feesEnabled: false,
    paymentMode: 'pay_full_online'
  });
  assert.equal(freeFullOnline.requiresRazorpay, true);
  assert.equal(freeFullOnline.payOnlineNowPaise, 18000);
  assert.equal(freeFullOnline.ownerOnlineEntitlementPaise, 18000);
  assert.equal(freeFullOnline.trimlyGrossFeePaise, 0);

  const multiService = calculateDualPaymentBreakdown({
    serviceAmountPaise: 18000 + 12000 + 25000, // ₹550 multi-service
    discountPaise: 5000,
    convenienceFeePaise: 500,
    paymentMode: 'pay_full_online'
  });
  assert.equal(multiService.finalServicePaise, 50000);
  assert.equal(multiService.grossTotalPaise, 50500);
  assert.equal(multiService.isBalanced, true);

  const zeroTotal = calculateDualPaymentBreakdown({
    serviceAmountPaise: 0,
    convenienceFeePaise: 0,
    feesEnabled: false,
    paymentMode: 'pay_at_salon'
  });
  assert.equal(zeroTotal.isZeroTotal, true);
  assert.equal(zeroTotal.requiresRazorpay, false);
});

test('Scenarios 5, 6, 7 & 8: Wallet-only, Wallet+Razorpay split, promo restrictions & insufficient balance', () => {
  // Wallet + Razorpay split (₹180 + ₹5 = ₹185, ₹50 cash wallet -> ₹135 Razorpay)
  const split = calculateDualPaymentBreakdown({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    paymentMode: 'pay_full_online',
    useWallet: true,
    walletCashAvailablePaise: 5000,
    walletCreditsAvailablePaise: 0
  });
  assert.equal(split.walletCashUsedPaise, 5000);
  assert.equal(split.razorpayDuePaise, 13500);
  assert.equal(split.ownerOnlineEntitlementPaise, 18000);
  assert.equal(split.trimlyGrossFeePaise, 500);
  assert.equal(split.isBalanced, true);

  // Promo credits restricted to convenience fee by default (NEVER subsidize service silently!)
  const promoRestricted = calculateDualPaymentBreakdown({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    paymentMode: 'pay_full_online',
    useWallet: true,
    walletCashAvailablePaise: 0,
    walletCreditsAvailablePaise: 5000, // ₹50 credits
    promoCreditsAllowedForServices: false
  });
  assert.equal(promoRestricted.walletCreditsUsedPaise, 500); // ONLY ₹5 fee waived!
  assert.equal(promoRestricted.razorpayDuePaise, 18000);
  assert.equal(promoRestricted.feeDisplayMode, 'waived');
  assert.equal(promoRestricted.promoFundingSource, 'platform_promo_budget');

  // Wallet-only payment covering entire ₹185
  const walletOnly = calculateDualPaymentBreakdown({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    paymentMode: 'pay_full_online',
    useWallet: true,
    walletCashAvailablePaise: 20000,
    walletCreditsAvailablePaise: 500
  });
  assert.equal(walletOnly.requiresRazorpay, false);
  assert.equal(walletOnly.razorpayDuePaise, 0);
  assert.equal(walletOnly.walletCreditsUsedPaise, 500);
  assert.equal(walletOnly.walletCashUsedPaise, 18000);

  // Insufficient wallet with partial disabled -> leaves full Razorpay due
  const noPartial = calculateDualPaymentBreakdown({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    paymentMode: 'pay_full_online',
    useWallet: true,
    walletCashAvailablePaise: 1000,
    partialWalletAllowed: false
  });
  assert.equal(noPartial.totalWalletUsedPaise, 0);
  assert.equal(noPartial.razorpayDuePaise, 18500);
});

test('Scenarios 17–21 & 28: Owner wallet lifecycle, settlements, duplicates, failures & multi-salon', () => {
  const entries: Array<{ entryType: OwnerLedgerEntryType; amountPaise: number }> = [
    { entryType: 'online_service_pending_credit', amountPaise: 18000 },
    { entryType: 'online_service_release_to_available', amountPaise: 18000 },
    { entryType: 'settlement_reserve', amountPaise: 18000 },
    { entryType: 'settlement_failed_release', amountPaise: 18000 },
    { entryType: 'settlement_reserve', amountPaise: 18000 },
    { entryType: 'settlement_completed', amountPaise: 18000 }
  ];
  const recon = reconcileOwnerWalletLedger(
    { pendingPaise: 0, availablePaise: 0, processingPaise: 0, settledTotalPaise: 18000 },
    entries
  );
  assert.equal(recon.isBalanced, true);
  assert.equal(recon.discrepancyPaise, 0);

  const settleOk = validateOwnerSettlementRequest({
    availablePaise: 100000,
    requestedPaise: 50000,
    minSettlementPaise: 50000,
    maxWithdrawalPaise: 5000000,
    withdrawalsToday: 0,
    maxWithdrawalsPerDay: 3,
    merchantStatus: 'verified',
    manualRequestsEnabled: true
  });
  assert.equal(settleOk.allowed, true);

  // Unverified merchant blocked (Scenario 30)
  const unverified = validateOwnerSettlementRequest({
    availablePaise: 100000,
    requestedPaise: 50000,
    minSettlementPaise: 50000,
    maxWithdrawalPaise: 5000000,
    withdrawalsToday: 0,
    maxWithdrawalsPerDay: 3,
    merchantStatus: 'onboarding_required',
    manualRequestsEnabled: true
  });
  assert.equal(unverified.allowed, false);

  // Multi-salon aggregation (Scenario 28)
  const multi = aggregateMultiSalonOwnerWallets([
    {
      shopId: 's1',
      pendingPaise: 18000,
      availablePaise: 50000,
      processingPaise: 0,
      settledTotalPaise: 200000,
      refundDeductionsPaise: 0,
      disputedPaise: 0,
      salonCollectionsPaise: 90000
    },
    {
      shopId: 's2',
      pendingPaise: 36000,
      availablePaise: 70000,
      processingPaise: 20000,
      settledTotalPaise: 100000,
      refundDeductionsPaise: 5000,
      disputedPaise: 0,
      salonCollectionsPaise: 40000
    }
  ]);
  assert.equal(multi.salonCount, 2);
  assert.equal(multi.availablePaise, 120000);
  assert.equal(multi.pendingPaise, 54000);
  assert.equal(multi.salonCollectionsPaise, 130000);
});

test('Scenarios 22–27: Full refund, partial refund, post-transfer recovery & funding preservation', () => {
  // Full refund of ₹185 paid via Razorpay
  const full = calculateDualPaymentRefundAllocation({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    walletCreditsUsedPaise: 0,
    walletCashUsedPaise: 0,
    razorpayPaidPaise: 18500,
    requestedRefundPaise: 18500,
    ownerEarningStage: 'pending'
  });
  assert.equal(full.isValid, true);
  assert.equal(full.ownerPendingReversalPaise, 18000);
  assert.equal(full.trimlyFeeReversalPaise, 500);
  assert.equal(full.razorpayRefundPaise, 18500);

  // Refund after settlement transfer requires recovery (Scenario 26)
  const postTransfer = calculateDualPaymentRefundAllocation({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    walletCreditsUsedPaise: 500,
    walletCashUsedPaise: 5000,
    razorpayPaidPaise: 13000,
    requestedRefundPaise: 18500,
    ownerEarningStage: 'settled'
  });
  assert.equal(postTransfer.transferRecoveryRequiredPaise, 18000);
  assert.equal(postTransfer.razorpayRefundPaise, 13000);
  assert.equal(postTransfer.walletCashRestorePaise, 5000);
  assert.equal(postTransfer.walletCreditsRestorePaise, 500);

  // Never allow refund > collected
  const overRefund = calculateDualPaymentRefundAllocation({
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500,
    walletCreditsUsedPaise: 0,
    walletCashUsedPaise: 0,
    razorpayPaidPaise: 18500,
    requestedRefundPaise: 20000,
    ownerEarningStage: 'pending'
  });
  assert.equal(overRefund.isValid, false);
  assert.equal(overRefund.totalRefundPaise, 18500);
});

test('Scenarios 29, 30 & 35: Admin toggles, platform override, unverified merchant & net economics', () => {
  // Salon cannot re-enable Full Online when platform disables it
  const eff = resolveEffectivePaymentControls({
    platform: { ...DEFAULT_PLATFORM_PAYMENT_CONTROLS, fullOnlinePaymentEnabled: false },
    salon: { fullOnlinePaymentEnabled: true },
    merchantStatus: 'active'
  });
  assert.equal(eff.fullOnlinePaymentEnabled, false);
  assert.equal(eff.payAtSalonEnabled, true);

  // Unverified merchant disables Full Online cleanly
  const unv = resolveEffectivePaymentControls({
    platform: DEFAULT_PLATFORM_PAYMENT_CONTROLS,
    merchantStatus: 'verification_pending'
  });
  assert.equal(unv.fullOnlinePaymentEnabled, false);
  assert.equal(unv.payAtSalonEnabled, true);

  // Reject invalid zero-option toggle update
  const invalid = validatePlatformPaymentControlUpdate({
    onlinePaymentsEnabled: false,
    payAtSalonEnabled: false,
    fullOnlinePaymentEnabled: false,
    convenienceFeeEnabled: false
  });
  assert.equal(invalid.valid, false);

  // 100 full online bookings @ ₹180 + ₹5 fee (Scenario 35)
  // Razorpay 2% on ₹18,500 = ₹370 + 18% GST = ₹66.60 -> ₹436.60 total gateway cost
  // Gross fee ₹500 - ₹436.60 = ₹63.40 net (NOT ₹500!)
  const cost = estimateGatewayChargePaise(1850000, 200, 1800);
  const econ = calculateNetPlatformEconomics({
    grossCustomerCollectionsPaise: 1850000, // ₹18,500
    salonOwnerEarningsPaise: 1800000, // ₹18,000
    trimlyGrossConvenienceFeesPaise: 50000, // ₹500 gross
    gatewayChargesPaise: cost.gatewayPaise,
    taxesOnGatewayPaise: cost.gstPaise,
    refundsPaise: 0
  });
  assert.equal(econ.grossCustomerCollectionsPaise, 1850000);
  assert.equal(econ.salonOwnerEarningsPaise, 1800000);
  assert.equal(econ.trimlyGrossConvenienceFeesPaise, 50000);
  assert.equal(econ.netPlatformEarningsPaise, 6340);
  assert.equal(econ.feeCoversProcessingCost, true);

  // Higher-ticket ₹250 + ₹5 booking: 2% + 18% GST = ₹6.02 > ₹5 fee -> loss flagged!
  const lossCost = estimateGatewayChargePaise(25500, 200, 1800);
  const lossEcon = calculateNetPlatformEconomics({
    grossCustomerCollectionsPaise: 25500,
    salonOwnerEarningsPaise: 25000,
    trimlyGrossConvenienceFeesPaise: 500,
    gatewayChargesPaise: lossCost.gatewayPaise,
    taxesOnGatewayPaise: lossCost.gstPaise,
    refundsPaise: 0
  });
  assert.equal(lossEcon.feeCoversProcessingCost, false);
  assert.ok(lossEcon.netPlatformEarningsPaise < 0);
});

test('Staff badges, Notifications & Monorepo wiring contracts (Scenarios 9–16, 31, 32, 34)', () => {
  const bSalon = resolveStaffPaymentBadge({
    paymentMode: 'pay_at_salon',
    paymentStatus: 'convenience_fee_paid',
    serviceAmountPaise: 18000,
    convenienceFeePaidPaise: 500
  });
  assert.equal(bSalon.headline, 'Convenience fee paid');
  assert.equal(bSalon.subline, 'Collect ₹180 at salon');
  assert.equal(bSalon.canCollectAtSalon, true);

  const bOnline = resolveStaffPaymentBadge({
    paymentMode: 'pay_full_online',
    paymentStatus: 'fully_paid_online',
    serviceAmountPaise: 18000
  });
  assert.equal(bOnline.headline, 'Fully paid online');
  assert.equal(bOnline.subline, '₹0 to collect');
  assert.equal(bOnline.canCollectAtSalon, false);

  const bPending = resolveStaffPaymentBadge({
    paymentStatus: 'pending_verification',
    serviceAmountPaise: 18000
  });
  assert.equal(bPending.headline, 'Payment verification pending');
  assert.equal(bPending.canCollectAtSalon, false);

  const bRefunded = resolveStaffPaymentBadge({
    paymentStatus: 'refunded',
    serviceAmountPaise: 18000,
    refundedPaise: 18500
  });
  assert.equal(bRefunded.headline, 'Payment refunded');

  const notif = buildDualPaymentNotifications({
    paymentMode: 'pay_full_online',
    bookingKind: 'appointment',
    serviceAmountPaise: 18000,
    convenienceFeePaise: 500
  });
  assert.equal(notif.customer.title, 'Payment successful');
  assert.equal(notif.owner?.body, '₹180 has been added to your pending earnings.');

  // File & SQL migration contracts
  const sql = read('supabase/migrations/20261227000001_dual_payments_owner_wallet_route.sql');
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.platform_payment_controls'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.owner_earnings_wallets'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.owner_earnings_ledger'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.salon_merchant_accounts'));
  assert.ok(sql.includes('record_dual_payment_allocation'));
  assert.ok(sql.includes('release_owner_pending_earning'));
  assert.ok(sql.includes('record_salon_collection'));
  assert.ok(sql.includes('request_owner_settlement'));
  assert.ok(sql.includes('update_platform_payment_controls'));
  assert.ok(sql.includes('get_admin_financial_overview'));
  assert.ok(sql.includes('razorpay_route_enabled BOOLEAN NOT NULL DEFAULT false'));

  const checkout = read('supabase/functions/checkout/index.ts');
  assert.ok(checkout.includes('transfer.processed'));
  assert.ok(checkout.includes('record_dual_payment_allocation'));
  assert.ok(checkout.includes('MERCHANT_NOT_VERIFIED'));

  const selector = read('apps/customer/src/screens/ShopDetail/PaymentOptionSelector.tsx');
  assert.ok(selector.includes('Choose payment option'));
  assert.ok(selector.includes('Pay at Salon'));
  assert.ok(selector.includes('Pay Full Online'));
  assert.ok(selector.includes('Full online payment is currently unavailable at this salon.'));
  assert.ok(!selector.includes('breakdownBox'));
  assert.ok(!selector.includes('bank verification is complete'));

  const breakdownSrc = read('apps/customer/src/screens/ShopDetail/CheckoutPriceBreakdown.tsx');
  assert.ok(breakdownSrc.includes('Why a convenience fee?'));
  assert.ok(
    breakdownSrc.includes(
      'This small fee helps us maintain and improve Trimmly. Thank you for supporting us.'
    )
  );
  assert.ok(breakdownSrc.includes('FREE'));
  assert.ok(breakdownSrc.includes('View price breakdown'));

  const footerSrc = read('apps/customer/src/screens/ShopDetail/JoinQueueFooter.tsx');
  assert.ok(!footerSrc.includes('<ScrollView'));
  assert.ok(!footerSrc.includes('ScrollView,'));
  assert.ok(!footerSrc.includes('PaymentOptionSelector'));
  assert.ok(!footerSrc.includes('feeNoteBox'));
  assert.ok(!footerSrc.includes('expandedBox'));
  assert.ok(!footerSrc.includes('Pay ₹5'));

  const modalSrc = read('apps/customer/src/screens/ShopDetail/ShopDetailModal.tsx');
  assert.ok(modalSrc.includes('<PaymentOptionSelector'));
  assert.ok(modalSrc.includes('<CheckoutPriceBreakdown'));
  assert.ok(modalSrc.includes('scrollToEndSignal'));

  const unverifiedCtrl = resolveEffectivePaymentControls({
    platform: DEFAULT_PLATFORM_PAYMENT_CONTROLS,
    merchantStatus: 'not_configured'
  });
  assert.equal(unverifiedCtrl.fullOnlinePaymentEnabled, false);
  assert.equal(
    unverifiedCtrl.fullOnlineUnavailableReason,
    'Full online payment is currently unavailable at this salon.'
  );

  const staffCard = read('apps/staff/src/components/QueueItemCard.tsx');
  assert.ok(staffCard.includes('<BookingPaymentBadge'));

  const ownerScreen = read('apps/owner/mobile/src/screens/Settlements/SettlementsScreen.tsx');
  assert.ok(ownerScreen.includes('<OwnerEarningsWalletCard'));

  const adminScreen = read('apps/admin/mobile/src/screens/Fees/FeesScreen.tsx');
  assert.ok(adminScreen.includes('<FeesPaymentControlsTab'));
});
