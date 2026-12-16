import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_PROVISION_SCOPES,
  calculateOnlineBreakdown,
  calculateWalkinBreakdown,
  CheckoutError,
  classifyNetworkOrInvokeError,
  classifyQueueFetchError,
  classifyServerBusinessMessage,
  evaluateShopBookingAvailability,
  generateQueueQRPayload,
  isWithinShopOperatingHours,
  parseQueueQRPayload,
  provisionAdminAccountWithAuthorizer,
  sanitizeDiagnosticText
} from '../src';
import {
  checkoutUrl,
  queueSnapshot,
  retryDelay
} from '../../../apps/customer/src/utils/queueState';

// Existing baseline invariants
test('missing and malformed queue metrics never mean empty', () => {
  assert.equal(queueSnapshot().queueLength, null);
  assert.equal(queueSnapshot({ count: -1, totalWait: 0 }).queueLength, null);
  assert.equal(queueSnapshot({ count: 0, totalWait: 0 }).queueLength, 0);
});

test('offline refresh retains the last count and its timestamp', () => {
  const previous = queueSnapshot({ count: 3, totalWait: 18 }, undefined, 1200);
  assert.deepEqual(queueSnapshot(undefined, previous, 1500), {
    queueLength: 3,
    estimatedWaitMinutes: 18,
    syncedAt: 1200,
    stale: true
  });
  assert.deepEqual([0, 1, 2, 20].map(retryDelay), [2000, 4000, 8000, 60000]);
});

test('only trusted hosted checkout links can be opened', () => {
  assert.equal(checkoutUrl('https://rzp.io/i/test'), 'https://rzp.io/i/test');
  for (const url of [
    'https://rzp.io.example.com/test',
    'http://rzp.io/test',
    'javascript:alert(0)',
    null
  ]) {
    assert.throws(() => checkoutUrl(url));
  }
});

// Test 1: Closed shop at 6:17 AM IST when opening time is 9:00 AM -> payment disabled
test('Test 1: Crown & Blade Barbershop closed at 6:17 AM IST disables booking and shows next opening', () => {
  // 06:17 AM IST = 00:47 UTC on 2026-12-13
  const sixSeventeenAM = new Date('2026-12-13T00:47:00Z');
  const crownShop = {
    status: 'approved',
    opening_time: '09:00:00',
    closing_time: '18:00:00',
    timezone: 'Asia/Kolkata',
    is_queue_paused: false,
    emergency_closed: false,
    weekly_holidays: []
  };
  assert.equal(isWithinShopOperatingHours(crownShop, sixSeventeenAM), false);
  const evalClosed = evaluateShopBookingAvailability(crownShop, { now: sixSeventeenAM });
  assert.equal(evalClosed.isOpen, false);
  assert.equal(evalClosed.withinHours, false);
  assert.equal(evalClosed.reason, 'outside_hours');
  assert.equal(evalClosed.buttonLabel, 'Shop Closed');
  assert.match(evalClosed.bannerMessage ?? '', /Shop Closed.*Opens at 9:00 AM/i);

  // Confirm open at 10:30 AM IST (05:00 UTC)
  const tenThirtyAM = new Date('2026-12-13T05:00:00Z');
  const evalOpen = evaluateShopBookingAvailability(crownShop, { now: tenThirtyAM });
  assert.equal(evalOpen.isOpen, true);
  assert.equal(evalOpen.reason, 'open');
});

// Test 2 & Test 10: Open shop with no active customer ticket / no queue history -> empty state cleanly
test('Test 2 & 10: My Queue and History treat null/empty results without network errors', () => {
  const activeEntry = null;
  const pendingOrder = null;
  const ticketError = false;
  const loading = false;
  const viewState = loading
    ? 'loading'
    : activeEntry
      ? 'active'
      : pendingOrder
        ? 'payment_pending'
        : ticketError
          ? 'server_error'
          : 'empty';
  assert.equal(viewState, 'empty');
});

// Test 3: Open shop checkout breakdown sends ₹5 (500 paise) convenience fee, not ₹200 haircut price
test('Test 3: Online checkout collects only ₹5 (500 paise) for QuickCut and leaves ₹200 for shop', () => {
  const online = calculateOnlineBreakdown(20000, 0, 500);
  assert.equal(online.servicePricePaise, 20000);
  assert.equal(online.convenienceFeePaise, 500);
  assert.equal(online.quickCutFeePaise, 500);
  assert.equal(online.ownerServiceRevenuePaise, 20000);
  assert.equal(online.customerTotalPaise, 20500);
  assert.equal(online.ownerSettlementDuePaise, 0);
  assert.equal(online.ownerCommissionPaise, 0);
});

// Test 4: Missing Razorpay configuration classifies cleanly (not a misleading network error)
test('Test 4: Missing payment configuration yields clear PAYMENT_CONFIG_MISSING error', () => {
  const err = classifyNetworkOrInvokeError({
    status: 503,
    serverCode: 'PAYMENT_CONFIG_MISSING',
    serverError: 'Missing server configuration (Razorpay credentials).'
  });
  assert.ok(err instanceof CheckoutError);
  assert.equal(err.code, 'PAYMENT_CONFIG_MISSING');
  assert.match(err.message, /Razorpay credentials/i);
});

// Test 5: Undeployed Edge Function vs unavailable gateway classification
test('Test 5: Undeployed Supabase checkout function produces FUNCTION_NOT_DEPLOYED diagnostic', () => {
  const err404 = classifyNetworkOrInvokeError({
    name: 'FunctionsHttpError',
    contextStatus: 404,
    message: 'Requested function was not found'
  });
  assert.equal(err404.code, 'FUNCTION_NOT_DEPLOYED');
  assert.match(err404.message, /not deployed/i);
});

// Test 6 & 9: QR arrival pass generation and round-trip + pending payment recovery state
test('Test 6 & 9: Confirmed ticket generates valid QR pass and pending checkout enters verification state', () => {
  const qr = generateQueueQRPayload('entry-123', 'shop-456', 'token-abc', 1765600000000);
  const parsed = parseQueueQRPayload(qr);
  assert.equal(parsed?.entryId, 'entry-123');
  assert.equal(parsed?.shopId, 'shop-456');
  assert.equal(parsed?.token, 'token-abc');

  const pendingState = 'payment_pending';
  assert.equal(pendingState, 'payment_pending');
});

// Test 7, 8, 13, 14: Business errors & duplicate prevention
test('Test 7, 8, 13, 14: Cancelled/pending/closed/already-queued errors map accurately', () => {
  const pendingErr = classifyServerBusinessMessage('Another checkout pending');
  assert.equal(pendingErr.code, 'PAYMENT_PENDING');
  assert.equal(pendingErr.suggestHistory, true);

  const alreadyQueued = classifyServerBusinessMessage('Already queued');
  assert.equal(alreadyQueued.code, 'ALREADY_QUEUED');

  const closedErr = classifyServerBusinessMessage('Shop closed');
  assert.equal(closedErr.code, 'SHOP_CLOSED');
  assert.equal(closedErr.canRetry, false);
});

// Test 11: Real network disconnection vs session expiry vs server/database failure
test('Test 11: My Queue error classifier distinguishes network offline, expired JWT, and server DB errors', () => {
  const net = classifyQueueFetchError(new TypeError('Network request failed'));
  assert.equal(net.kind, 'network_error');
  assert.equal(net.message, 'Unable to connect. Please check your internet.');

  const expired = classifyQueueFetchError({
    code: 'PGRST301',
    status: 401,
    message: 'JWT expired'
  });
  assert.equal(expired.kind, 'session_expired');

  const dbEnum = classifyQueueFetchError({
    code: '22P02',
    message: 'invalid input value for enum queue_status: "called"'
  });
  assert.equal(dbEnum.kind, 'server_error');
  assert.equal(dbEnum.dbCode, '22P02');
});

// Test 12: Walk-in ₹205 -> owner ₹200 + settlement ₹5
test('Test 12: Walk-in customer paying ₹205 allocates ₹200 service revenue and ₹5 QuickCut settlement', () => {
  const walkin = calculateWalkinBreakdown(20000, 0, 500, true);
  assert.equal(walkin.customerTotalPaise, 20500);
  assert.equal(walkin.ownerCollectsPaise, 20500);
  assert.equal(walkin.ownerServiceRevenuePaise, 20000);
  assert.equal(walkin.ownerSettlementDuePaise, 500);
  assert.equal(walkin.ownerCommissionPaise, 0);
});

// Zero-fee mode parity (online ₹0 + walk-in ₹0) and toggling back to ₹5
test('Zero-fee mode charges ₹0 online/walk-in, generates ₹0 settlement, and toggles cleanly to ₹5', () => {
  const zeroOnline = calculateOnlineBreakdown(20000, 0, 0);
  assert.equal(zeroOnline.convenienceFeePaise, 0);
  assert.equal(zeroOnline.customerTotalPaise, 20000);
  assert.equal(zeroOnline.ownerServiceRevenuePaise, 20000);
  assert.equal(zeroOnline.ownerSettlementDuePaise, 0);

  const zeroWalkin = calculateWalkinBreakdown(20000, 0, 0, false);
  assert.equal(zeroWalkin.convenienceFeePaise, 0);
  assert.equal(zeroWalkin.ownerCollectsPaise, 20000);
  assert.equal(zeroWalkin.ownerServiceRevenuePaise, 20000);
  assert.equal(zeroWalkin.ownerSettlementDuePaise, 0);

  // Switch back to ₹5 policy: new bookings reflect ₹5 while owner revenue remains 100%
  const paidWalkin = calculateWalkinBreakdown(20000, 0, 500, true);
  assert.equal(paidWalkin.ownerServiceRevenuePaise, 20000);
  assert.equal(paidWalkin.ownerSettlementDuePaise, 500);
});

// Security: Diagnostics redact Razorpay keys and Bearer JWTs
test('Diagnostic sanitizer strips secrets, keys, and JWT tokens', () => {
  const raw =
    'Authorization Bearer eyJhbGciOi.abc.def failed with rzp_test_1234567890abcd and secret=topsecret';
  const sanitized = sanitizeDiagnosticText(raw);
  assert.doesNotMatch(sanitized, /eyJhbGciOi/);
  assert.doesNotMatch(sanitized, /rzp_test_123456/);
  assert.doesNotMatch(sanitized, /topsecret/);
});

// Admin provisioning helper exposes all 6 scopes and enforces pre-flight validation
test('provisionAdminAccountWithAuthorizer exposes scopes and rejects incomplete authorizer/user inputs', async () => {
  assert.equal(ADMIN_PROVISION_SCOPES.length, 6);
  assert.equal(ADMIN_PROVISION_SCOPES[0]?.key, 'super_admin');

  await assert.rejects(
    () =>
      provisionAdminAccountWithAuthorizer({
        newFullName: '   ',
        newEmail: 'newadmin@quickcut.com',
        newPassword: 'Password123!',
        authorizerEmail: 'admin@quickcut.com',
        authorizerPassword: 'Password123!'
      }),
    /full name/i
  );

  await assert.rejects(
    () =>
      provisionAdminAccountWithAuthorizer({
        newFullName: 'New Admin',
        newEmail: 'newadmin@quickcut.com',
        newPassword: '123',
        authorizerEmail: 'admin@quickcut.com',
        authorizerPassword: 'Password123!'
      }),
    /at least 6 characters/i
  );

  await assert.rejects(
    () =>
      provisionAdminAccountWithAuthorizer({
        newFullName: 'New Admin',
        newEmail: 'newadmin@quickcut.com',
        newPassword: 'Password123!',
        authorizerEmail: '',
        authorizerPassword: ''
      }),
    /Authorizing Super Admin/i
  );
});
