import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  evaluatePasswordPolicy,
  formatCurrencyIndianPaise,
  formatFriendlyDateTime,
  formatFriendlyDistance,
  formatFriendlyDuration,
  formatIndianGrouping,
  formatMaskedBankAccount,
  formatPhoneDisplay,
  formatSettingChangeSummary,
  formatTrimlyIdentifier,
  getQueuePositionChangeMessage,
  shouldShowInlineError,
  updateRecentSearches,
  validateMoneyAmountInline
} from '../src/utils/uxFormatting';

const REPO_ROOT = path.resolve(process.cwd());
const read = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8').replace(/\r/g, '');

test('Principle 1 (Chunking): phone, Indian currency, IDs, masked bank, dates, duration & distance', () => {
  // Mobile numbers
  assert.equal(formatPhoneDisplay('9876543210'), '+91 98765 43210');
  assert.equal(formatPhoneDisplay('+91 9876543210'), '+91 98765 43210');
  assert.equal(formatPhoneDisplay('09876543210'), '+91 98765 43210');
  assert.equal(formatPhoneDisplay('9876'), '+91 9876');
  assert.equal(formatPhoneDisplay(''), '');

  // Indian currency lakh/crore grouping
  assert.equal(formatIndianGrouping(1000), '1,000');
  assert.equal(formatIndianGrouping(12500), '12,500');
  assert.equal(formatIndianGrouping(125000), '1,25,000');
  assert.equal(formatIndianGrouping(1250000), '12,50,000');
  assert.equal(formatIndianGrouping(12500000), '1,25,00,000');
  assert.equal(formatCurrencyIndianPaise(12500000), '₹1,25,000');
  assert.equal(formatCurrencyIndianPaise(1250050, { decimals: 2 }), '₹12,500.50');
  assert.equal(formatCurrencyIndianPaise(-5000, { showSign: true }), '-₹50');
  assert.equal(formatCurrencyIndianPaise(18000, { showSign: true }), '+₹180');

  // Identifiers
  assert.equal(formatTrimlyIdentifier('worker', 'TR-ST-100251'), 'TR-ST-100251');
  assert.equal(formatTrimlyIdentifier('customer', '100251'), 'TR-CU-100251');
  assert.equal(formatTrimlyIdentifier('booking', '102345'), 'TR-BK-102345');

  // Masked bank account
  assert.equal(formatMaskedBankAccount('3456'), '•••• •••• •••• 3456');
  assert.equal(formatMaskedBankAccount('123456783456'), '•••• •••• •••• 3456');
  assert.equal(formatMaskedBankAccount(''), 'Not linked');

  // Friendly dates (IST)
  const now = Date.parse('2026-12-27T05:00:00Z'); // 10:30 AM IST
  assert.ok(formatFriendlyDateTime(now, now).startsWith('Today,'));
  assert.ok(formatFriendlyDateTime(now + 86_400_000, now).startsWith('Tomorrow,'));
  assert.ok(formatFriendlyDateTime('2026-12-30T05:00:00Z', now).includes('30 Dec 2026'));

  // Friendly duration
  assert.equal(formatFriendlyDuration(15), '15 minutes');
  assert.equal(formatFriendlyDuration(80), '1 hr 20 min');
  assert.equal(formatFriendlyDuration(150), '2 hrs 30 min');

  // Friendly distance
  assert.equal(formatFriendlyDistance(0.85), '850 m');
  assert.equal(formatFriendlyDistance(1.2), '1.2 km');
  assert.equal(formatFriendlyDistance(12.5), '12.5 km');
});

test('Principle 2 (Inline Validation): touch gating, password policy & money amounts', () => {
  assert.equal(
    shouldShowInlineError({ touched: false, submitted: false, error: 'Required' }),
    false
  );
  assert.equal(shouldShowInlineError({ touched: true, submitted: false, error: 'Required' }), true);
  assert.equal(shouldShowInlineError({ touched: false, submitted: true, error: 'Required' }), true);

  const weak = evaluatePasswordPolicy('abc');
  assert.equal(weak.valid, false);
  assert.equal(weak.strengthLabel, 'Too short');

  const fair = evaluatePasswordPolicy('abcdef');
  assert.equal(fair.valid, true);
  assert.equal(fair.strengthLabel, 'Fair');

  const strong = evaluatePasswordPolicy('Trimly@2026');
  assert.equal(strong.valid, true);
  assert.equal(strong.strengthLabel, 'Strong');

  assert.equal(validateMoneyAmountInline('', { minPaise: 5000 }), null);
  assert.equal(validateMoneyAmountInline('abc'), 'Enter a valid amount.');
  assert.equal(
    validateMoneyAmountInline('300', { availablePaise: 22500, kind: 'withdrawal' }),
    'Withdrawal amount exceeds your available balance (₹225).'
  );
  assert.equal(
    validateMoneyAmountInline('300', { availablePaise: 22500, kind: 'generic' }),
    'Insufficient wallet balance. Your available balance is ₹225.'
  );
});

test('Principles 4 & 5 (Recognition & Change Blindness): recent searches, queue & admin diff', () => {
  const updated = updateRecentSearches(['Salon A', 'Haircut'], 'haircut');
  assert.deepEqual(updated, ['haircut', 'Salon A']);
  // Sensitive values blocked from recent searches
  assert.deepEqual(updateRecentSearches(['Haircut'], '123456'), ['Haircut']);
  assert.deepEqual(updateRecentSearches(['Haircut'], 'password123'), ['Haircut']);

  assert.equal(getQueuePositionChangeMessage(5, 4), "You're moving up!");
  assert.equal(getQueuePositionChangeMessage(2, 1), "You're next. Please be ready.");
  assert.equal(getQueuePositionChangeMessage(4, 4), null);
  assert.equal(
    formatSettingChangeSummary('Convenience fee', '₹5', '₹3'),
    'Convenience fee updated from ₹5 to ₹3.'
  );
});

test('All 4 apps integrate shared UX components cleanly', () => {
  const uiIndex = read('packages/ui/src/components/index.ts');
  assert.ok(uiIndex.includes("export * from './ux';"));

  assert.ok(
    read('apps/customer/src/screens/ShopDetail/JoinQueueFooter.tsx').includes(
      'View price breakdown'
    )
  );
  assert.ok(read('apps/customer/src/screens/Wallet/WalletScreen.tsx').includes('<ChangeHighlight'));
  assert.ok(read('apps/staff/src/components/QueueItemCard.tsx').includes('<ChangeHighlight'));
  assert.ok(
    read('apps/owner/mobile/src/screens/Wallet/OwnerWalletScreen.tsx').includes(
      'formatMaskedBankAccount'
    )
  );
  assert.ok(
    read('apps/owner/mobile/src/screens/Wallet/OwnerWalletScreen.tsx').includes(
      '<ExpandableSection'
    )
  );
  assert.ok(
    read('apps/owner/src/screens/Dashboard/OwnerWalletWebTab.tsx').includes(
      'formatCurrencyIndianPaise'
    )
  );
  assert.ok(
    read('apps/admin/mobile/src/screens/Fees/FeesPaymentControlsTab.tsx').includes(
      '<ExpandableSection'
    )
  );
  assert.ok(
    read('apps/admin/mobile/src/screens/Fees/FeesOwnerWalletsTab.tsx').includes(
      '<FormattedIdentifier'
    )
  );
});
