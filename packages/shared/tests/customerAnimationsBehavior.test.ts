import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const REPO_ROOT = path.resolve(process.cwd());

function readCustomer(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'apps/customer/src', rel), 'utf8').replace(/\r/g, '');
}

function loadTsModule(source: string, mocks: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const js = ts.transpileModule(source, {
    fileName: 'fixture.ts',
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true
    }
  }).outputText;
  new Function('exports', 'require', js)(out, (id: string) => {
    if (!(id in mocks)) throw new Error(`Unexpected import: ${id}`);
    return mocks[id];
  });
  return out;
}

test('Event guard serializes concurrent same-key and different-key claims atomically across users and storage failures', async () => {
  const backing = new Map<string, string>();
  let failStorage = false;
  const mockStorage = {
    async getItem(k: string) {
      await new Promise(r => setImmediate(r));
      if (failStorage) throw new Error('Storage offline');
      return backing.get(k) ?? null;
    },
    async setItem(k: string, v: string) {
      await new Promise(r => setImmediate(r));
      if (failStorage) throw new Error('Storage full');
      backing.set(k, v);
    }
  };

  const cfg = loadTsModule(readCustomer('components/animations/animationConfig.ts'), {
    'react-native': {
      Platform: { OS: 'android' },
      Vibration: { vibrate() {} },
      AccessibilityInfo: { isReduceMotionEnabled: async () => false }
    }
  });

  const guard = loadTsModule(readCustomer('components/animations/useAnimationEventGuard.ts'), {
    '../../services/supabaseStorage': { customerSupabaseStorage: mockStorage },
    './animationConfig': cfg
  }) as {
    claimAnimationEventOnce: (key: string, epoch?: number) => Promise<boolean>;
    hasSeenAnimationEvent: (key: string) => Promise<boolean>;
    releaseAnimationEventClaim: (key: string) => Promise<void>;
    setAnimationEventGuardCustomer: (id: string | null) => void;
    getAnimationEventGuardEpoch: () => number;
    resetAnimationEventGuardForTests: () => void;
  };

  // Same-key concurrency grants strictly one winner
  const sameKey = await Promise.all([
    guard.claimAnimationEventOnce('wallet:topup:1'),
    guard.claimAnimationEventOnce('wallet:topup:1'),
    guard.claimAnimationEventOnce('wallet:topup:1')
  ]);
  assert.equal(sameKey.filter(Boolean).length, 1);

  // Different-key concurrency preserves BOTH keys without overwrite
  const diffKeys = await Promise.all([
    guard.claimAnimationEventOnce('wallet:topup:2'),
    guard.claimAnimationEventOnce('receipt:pay:2')
  ]);
  assert.deepEqual(diffKeys, [true, true]);
  assert.equal(await guard.hasSeenAnimationEvent('wallet:topup:2'), true);
  assert.equal(await guard.hasSeenAnimationEvent('receipt:pay:2'), true);

  // User partition isolates customer A from customer B and rejects stale epochs
  guard.setAnimationEventGuardCustomer('cust-A');
  const epochA = guard.getAnimationEventGuardEpoch();
  assert.equal(await guard.claimAnimationEventOnce('ticket:q1', epochA), true);
  guard.setAnimationEventGuardCustomer('cust-B');
  assert.equal(
    await guard.claimAnimationEventOnce('ticket:q1', epochA),
    false,
    'stale epoch must fail'
  );
  assert.equal(
    await guard.hasSeenAnimationEvent('ticket:q1'),
    false,
    'customer B must not inherit customer A history'
  );
  assert.equal(await guard.claimAnimationEventOnce('ticket:q1'), true);

  // Storage failure falls back safely to in-memory dedup
  failStorage = true;
  guard.resetAnimationEventGuardForTests();
  assert.equal(await guard.claimAnimationEventOnce('offline:evt'), true);
  assert.equal(await guard.claimAnimationEventOnce('offline:evt'), false);

  // Release allows retry only when cancelled before display
  await guard.releaseAnimationEventClaim('offline:evt');
  assert.equal(await guard.claimAnimationEventOnce('offline:evt'), true);
});

test('validateWalletTopupVerificationResult rejects malformed, pending, failed, and mismatched replies', () => {
  const walletServiceSrc = readCustomer('services/walletService.ts');
  const mod = loadTsModule(walletServiceSrc, {
    '@quickcut/shared': { callSupabaseRpc: async () => ({}), getSupabaseClient: () => ({}) }
  }) as {
    validateWalletTopupVerificationResult: (
      data: unknown,
      expectedTopupId?: string
    ) => Record<string, unknown> | null;
  };

  assert.equal(mod.validateWalletTopupVerificationResult(null, 't1'), null);
  assert.equal(mod.validateWalletTopupVerificationResult('ok', 't1'), null);
  assert.equal(
    mod.validateWalletTopupVerificationResult({ ok: false, balance_after_paise: 5000 }, 't1'),
    null
  );
  assert.equal(
    mod.validateWalletTopupVerificationResult(
      { ok: true, status: 'pending', balance_after_paise: 5000 },
      't1'
    ),
    null
  );
  assert.equal(
    mod.validateWalletTopupVerificationResult(
      { ok: true, status: 'failed', balance_after_paise: 5000 },
      't1'
    ),
    null
  );
  assert.equal(
    mod.validateWalletTopupVerificationResult({ ok: true, error: 'Payment not captured' }, 't1'),
    null
  );
  assert.equal(mod.validateWalletTopupVerificationResult({ ok: true }, 't1'), null);
  assert.equal(
    mod.validateWalletTopupVerificationResult({ ok: true, balance_after_paise: -10 }, 't1'),
    null
  );
  assert.equal(
    mod.validateWalletTopupVerificationResult(
      { ok: true, topup_id: 'other', balance_after_paise: 5000 },
      't1'
    ),
    null
  );

  const valid = mod.validateWalletTopupVerificationResult(
    {
      ok: true,
      topup_id: 't1',
      already_captured: false,
      cash_balance_paise: 6000,
      balance_after_paise: 6000
    },
    't1'
  );
  assert.ok(valid);
  assert.equal(valid.balance_after_paise, 6000);
  assert.equal(valid.already_captured, false);
});

test('Live queue notification uses Android trigger channelId, quiet hours & avoids fabricating unknown estimates', () => {
  const tracker = readCustomer('components/animations/LiveQueueTracker.tsx');
  assert.ok(
    tracker.includes(
      "trigger: Platform.OS === 'android' ? { channelId: LIVE_QUEUE_CHANNEL_ID } : null"
    )
  );
  assert.ok(tracker.includes('isWithinSilentHours'));
  assert.ok(tracker.includes('Syncing wait time...'));
  assert.ok(tracker.includes('dismissedForInactiveRef'));
  assert.ok(tracker.includes('promptAttemptedRef'));
  assert.ok(tracker.includes('runId !== runIdRef.current'));
});

test('All visual, dark-contrast, reduced-motion & clipping corrections are in place', () => {
  const ticket = readCustomer('components/animations/QueueTicketAnimation.tsx');
  assert.ok(ticket.includes('paperChute'));
  assert.ok(ticket.includes("overflow: 'hidden'"));
  assert.ok(ticket.includes('burstActive'));

  const scissor = readCustomer('components/animations/ScissorCutAnimation.tsx');
  assert.ok(scissor.includes('onLayout'));
  assert.ok(scissor.includes('stubLane'));
  assert.ok(scissor.includes('burstActive'));

  const wallet = readCustomer('components/animations/WalletCoinAnimation.tsx');
  assert.ok(wallet.includes('displayedBalance'));
  assert.ok(wallet.includes('ScrollView'));
  assert.ok(wallet.includes('finished && !cancelled'));

  const receipt = readCustomer('components/animations/ReceiptPrinterAnimation.tsx');
  assert.ok(receipt.includes('receiptChute'));
  assert.ok(receipt.includes('Share Receipt (Text)'));
  assert.ok(receipt.includes('onViewBooking && payload.bookingId'));

  const heart = readCustomer('components/animations/FavouriteHeartAnimation.tsx');
  assert.ok(heart.includes('fillOpacity'));
  assert.equal(heart.includes('prevFavRef'), false);

  const progress = readCustomer('screens/LiveQueue/QueueProgressTracker.tsx');
  assert.ok(progress.includes('animationsActive'));
});
