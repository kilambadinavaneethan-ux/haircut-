import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { validSignature } from '../../../supabase/functions/checkout/signature';
test('Webhook authenticates the exact payload and rejects malformed signatures', async () => {
  const raw = '{"amount":500}',
    key = 'test-only';
  const sig = createHmac('sha256', key).update(raw).digest('hex');
  assert.equal(await validSignature(raw, sig, key), true);
  assert.equal(await validSignature(raw + ' ', sig, key), false);
  assert.equal(await validSignature(raw, sig, 'invalid'), false);
  assert.equal(await validSignature(raw, '', key), false);
});

import { translate } from '../src/utils/language';
test('Tamil navigation and English fallback', () => {
  assert.equal(translate('Home', 'ta'), 'முகப்பு');
  assert.equal(translate('Home', 'en'), 'Home');
  assert.equal(translate('unknown', 'ta'), 'unknown');
});
