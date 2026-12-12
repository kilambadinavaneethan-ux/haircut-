import test from 'node:test';
import assert from 'node:assert/strict';
import {
  queueSnapshot,
  checkoutUrl,
  retryDelay
} from '../../../apps/customer/src/utils/queueState';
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
  ])
    assert.throws(() => checkoutUrl(url));
});
