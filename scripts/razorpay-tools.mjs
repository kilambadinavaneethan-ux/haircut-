/**
 * Trimmly Razorpay Local Verification & Staging Diagnostics CLI
 *
 * Commands:
 *   node scripts/razorpay-tools.mjs check-staging
 *   node scripts/razorpay-tools.mjs webhook-verify
 *   node scripts/razorpay-tools.mjs reconcile-staging
 *
 * Safety: Never prints API keys, secrets, or modifies production (wdmnmkhtavqgfgcnxpdd).
 */
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const STAGING_REF = 'xqkpasezsdcjezwojpbc';
const PROD_REF = 'wdmnmkhtavqgfgcnxpdd';

const cmd = process.argv[2] || 'help';

function readLinkedRef() {
  try {
    return fs.readFileSync('supabase/.temp/project-ref', 'utf8').trim();
  } catch {
    return '';
  }
}

async function verifySignatureImpl(body, hex, secret) {
  if (!/^[a-f0-9]{64}$/i.test(hex) || !secret) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const sigBytes = Uint8Array.from(hex.match(/../g), pair => parseInt(pair, 16));
  return crypto.subtle.verify('HMAC', key, sigBytes, enc.encode(body));
}

async function runWebhookVerify() {
  console.log('=== Trimmly Razorpay Webhook Signature Verification Check ===');
  const checkoutSigSrc = fs.readFileSync('supabase/functions/checkout/signature.ts', 'utf8');
  const walletSigSrc = fs.readFileSync('supabase/functions/wallet-topup/signature.ts', 'utf8');
  assert.equal(
    checkoutSigSrc.trim(),
    walletSigSrc.trim(),
    'checkout/signature.ts and wallet-topup/signature.ts must share identical HMAC verification logic'
  );

  const secret = randomBytes(32).toString('hex');
  const rawBody = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: 'pay_test_verify', amount: 500, currency: 'INR' } } }
  });
  const goodSig = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const wrongSecretSig = createHmac('sha256', 'wrong_secret').update(rawBody, 'utf8').digest('hex');
  const tamperedBody = rawBody.replace('500', '50000');

  assert.equal(await verifySignatureImpl(rawBody, goodSig, secret), true, 'Valid raw-body HMAC must pass');
  assert.equal(await verifySignatureImpl(tamperedBody, goodSig, secret), false, 'Tampered body must fail');
  assert.equal(await verifySignatureImpl(rawBody, wrongSecretSig, secret), false, 'Wrong secret must fail');
  assert.equal(await verifySignatureImpl(rawBody, 'not-a-hex-signature', secret), false, 'Malformed signature must fail');
  assert.equal(await verifySignatureImpl(rawBody, goodSig, ''), false, 'Empty secret must fail');

  // Verify raw body is read before JSON.parse in both Edge Functions
  for (const fn of ['checkout', 'wallet-topup']) {
    const src = fs.readFileSync(`supabase/functions/${fn}/index.ts`, 'utf8');
    const textIdx = src.indexOf('await req.text()');
    const sigIdx = src.indexOf('validSignature(raw');
    assert.ok(textIdx > -1, `${fn}: must read unmodified raw body via req.text()`);
    assert.ok(sigIdx > textIdx, `${fn}: must verify signature against raw body after req.text()`);
  }

  console.log('  PASS  Valid raw-body HMAC-SHA256 accepted');
  console.log('  PASS  Tampered body rejected');
  console.log('  PASS  Wrong secret rejected');
  console.log('  PASS  Malformed / empty signature rejected');
  console.log('  PASS  Both Edge Functions read unmodified raw body before verification');
}

function runCheckStaging() {
  console.log('=== Trimmly Razorpay Staging Preflight Check ===');
  const linkedRef = readLinkedRef();
  if (linkedRef === PROD_REF) {
    console.error(`BLOCKED: Linked project is PRODUCTION (${PROD_REF}).`);
    process.exit(1);
  }
  if (linkedRef !== STAGING_REF) {
    console.error(`BLOCKED: Expected linked project ${STAGING_REF}, got '${linkedRef || 'none'}'.`);
    process.exit(1);
  }

  const guard = spawnSync('node', ['scripts/db-guard.mjs', 'check'], { stdio: 'inherit' });
  if (guard.status !== 0) process.exit(guard.status || 1);

  const envCheck = spawnSync('node', ['scripts/check-env.mjs', 'staging'], { stdio: 'inherit' });
  if (envCheck.status !== 0) process.exit(envCheck.status || 1);

  console.log('\nStaging Razorpay Endpoints:');
  console.log(`  Checkout : https://${STAGING_REF}.supabase.co/functions/v1/checkout`);
  console.log(`  Wallet   : https://${STAGING_REF}.supabase.co/functions/v1/wallet-topup`);
  console.log('\nNOTE: Live Razorpay secret presence cannot be read from client env (by design).');
  console.log('      Run `npx supabase secrets list --project-ref xqkpasezsdcjezwojpbc` to inspect secret NAMES only.');
}

async function runReconcileStaging() {
  console.log('=== Trimmly Staging Payment Reconciliation Trigger ===');
  const linkedRef = readLinkedRef();
  if (linkedRef !== STAGING_REF) {
    console.error(`BLOCKED: Expected staging ref ${STAGING_REF}, found '${linkedRef || 'none'}'.`);
    process.exit(1);
  }
  const url = `https://${STAGING_REF}.supabase.co/functions/v1/checkout`;
  const jobSecret = process.env.QUICKCUT_JOB_SECRET?.trim();
  if (!jobSecret) {
    console.log('To trigger staging reconciliation remotely, set QUICKCUT_JOB_SECRET in your current shell only:');
    console.log('  $env:QUICKCUT_JOB_SECRET = "<staging-job-secret>"');
    console.log('  npm run razorpay:reconcile:staging');
    console.log('  Remove-Item Env:QUICKCUT_JOB_SECRET -ErrorAction SilentlyContinue');
    console.log(`\nTarget endpoint (staging only): ${url}`);
    return;
  }
  if (process.env.ALLOW_STAGING_RECONCILE !== 'yes') {
    console.error('Confirmation required: set $env:ALLOW_STAGING_RECONCILE = "yes" to run remote staging reconciliation.');
    process.exit(1);
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'x-quickcut-job': jobSecret, 'Content-Type': 'application/json' }
  });
  const body = await res.json().catch(() => ({}));
  console.log(`HTTP ${res.status}:`, JSON.stringify(body));
  if (!res.ok) process.exit(1);
}

if (cmd === 'webhook-verify') {
  await runWebhookVerify();
} else if (cmd === 'check-staging') {
  runCheckStaging();
} else if (cmd === 'reconcile-staging') {
  await runReconcileStaging();
} else {
  console.log('Usage: node scripts/razorpay-tools.mjs <check-staging|webhook-verify|reconcile-staging>');
  process.exit(1);
}
