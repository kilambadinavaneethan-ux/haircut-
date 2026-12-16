import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { validSignature } from './signature.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info'
};

const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: cors });

function required(name: string): string {
  const val = Deno.env.get(name)?.trim();
  if (!val) throw new Error(`Missing server configuration: ${name}`);
  return val;
}

async function razorFetch(path: string, body?: Record<string, unknown>) {
  const keyId = required('RAZORPAY_KEY_ID');
  const keySecret = required('RAZORPAY_KEY_SECRET');
  const auth = btoa(`${keyId}:${keySecret}`);

  const res = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json'
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.description || 'Razorpay gateway error');
  }
  return data;
}

async function creditTopupAtomically(
  admin: SupabaseClient,
  topupId: string,
  paymentId: string,
  paymentMethod?: string
) {
  const { data: topup } = await admin
    .from('wallet_topups')
    .select('*')
    .eq('id', topupId)
    .maybeSingle();

  if (!topup) throw new Error('Top-up order not found');
  if (topup.status === 'captured') {
    return { alreadyCaptured: true, topup };
  }

  const { data: wallet } = await admin
    .from('customer_wallets')
    .select('*')
    .eq('id', topup.wallet_id)
    .single();

  if (!wallet) throw new Error('Wallet not found');

  const before = Number(wallet.cash_paise) + Number(wallet.credits_paise);
  const after = before + Number(topup.amount_paise);
  const idemKey = `topup:${topup.id}`;

  const { error: ledErr } = await admin.from('wallet_ledger_entries').insert({
    wallet_id: wallet.id,
    customer_id: topup.customer_id,
    entry_type: 'topup_credit',
    direction: 'credit',
    status: 'completed',
    amount_paise: topup.amount_paise,
    cash_component_paise: topup.amount_paise,
    credits_component_paise: 0,
    balance_before_paise: before,
    balance_after_paise: after,
    payment_method: paymentMethod || topup.payment_method || 'razorpay',
    payment_reference: paymentId,
    idempotency_key: idemKey,
    description: 'Wallet Recharge'
  });

  if (ledErr && !String(ledErr.message).toLowerCase().includes('unique')) {
    throw ledErr;
  }

  if (!ledErr) {
    await admin
      .from('customer_wallets')
      .update({
        cash_paise: Number(wallet.cash_paise) + Number(topup.amount_paise),
        updated_at: new Date().toISOString()
      })
      .eq('id', wallet.id);
  }

  await admin
    .from('wallet_topups')
    .update({
      status: 'captured',
      razorpay_payment_id: paymentId,
      payment_method: paymentMethod || topup.payment_method,
      verified_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    })
    .eq('id', topup.id);

  return { alreadyCaptured: false, balanceAfterPaise: after };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  try {
    const supabaseUrl = required('SUPABASE_URL');
    const serviceRole = required('SUPABASE_SERVICE_ROLE_KEY');
    const admin = createClient(supabaseUrl, serviceRole);

    // 1. Razorpay Webhook Verification
    const webhookSig = req.headers.get('x-razorpay-signature');
    if (webhookSig) {
      const rawBody = await req.text();
      const webhookSecret = required('RAZORPAY_WEBHOOK_SECRET');
      const ok = await validSignature(rawBody, webhookSig, webhookSecret);
      if (!ok) return reply({ error: 'Invalid webhook signature' }, 401);

      const event = JSON.parse(rawBody);
      const eventId = String(event?.payload?.payment?.entity?.id || '') + ':' + String(event?.event || '');
      const { error: dupErr } = await admin.from('wallet_webhook_events').insert({
        provider: 'razorpay',
        event_id: eventId,
        event_type: String(event?.event || 'unknown'),
        payload: event
      });
      if (dupErr) {
        return reply({ ok: true, deduplicated: true });
      }

      const payment = event?.payload?.payment?.entity;
      if (event?.event === 'payment.captured' && payment?.order_id) {
        const { data: topup } = await admin
          .from('wallet_topups')
          .select('*')
          .eq('razorpay_order_id', payment.order_id)
          .maybeSingle();

        if (
          topup &&
          Number(payment.amount) === Number(topup.amount_paise) &&
          String(payment.currency).toUpperCase() === 'INR'
        ) {
          await creditTopupAtomically(admin, topup.id, String(payment.id), payment.method);
        }
      } else if (event?.event === 'payment.failed' && payment?.order_id) {
        await admin
          .from('wallet_topups')
          .update({
            status: 'failed',
            failure_reason: payment.error_description || 'Payment failed',
            updated_at: new Date().toISOString()
          })
          .eq('razorpay_order_id', payment.order_id)
          .neq('status', 'captured');
      }

      return reply({ ok: true });
    }

    // 2. Authenticated Customer Actions
    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) return reply({ error: 'Authentication required' }, 401);

    const { data: authData, error: authErr } = await admin.auth.getUser(token);
    if (authErr || !authData?.user) return reply({ error: 'Invalid session' }, 401);
    const userId = authData.user.id;

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');

    const { data: settings } = await admin.from('wallet_settings').select('*').eq('id', 1).single();
    if (!settings || settings.operating_mode === 'free' || !settings.recharge_enabled) {
      return reply(
        { error: 'Wallet recharge is temporarily unavailable.', code: 'RECHARGE_DISABLED' },
        503
      );
    }

    const env = settings.operating_mode === 'live' ? 'live' : 'sandbox';

    if (action === 'create_order') {
      const amountPaise = Number(body.amount_paise);
      if (
        !Number.isInteger(amountPaise) ||
        amountPaise < settings.min_topup_paise ||
        amountPaise > settings.max_topup_paise
      ) {
        return reply({ error: 'Invalid top-up amount.' }, 400);
      }

      await admin
        .from('customer_wallets')
        .upsert({ customer_id: userId, environment: env }, { onConflict: 'customer_id,environment' });

      const { data: wallet } = await admin
        .from('customer_wallets')
        .select('*')
        .eq('customer_id', userId)
        .eq('environment', env)
        .single();

      if (!wallet || wallet.status !== 'active') {
        return reply({ error: 'Wallet is not active.' }, 403);
      }
      if (wallet.cash_paise + wallet.credits_paise + amountPaise > settings.max_wallet_balance_paise) {
        return reply({ error: 'Maximum wallet balance limit exceeded.' }, 400);
      }

      const idempotencyKey =
        typeof body.idempotency_key === 'string' && body.idempotency_key.trim()
          ? body.idempotency_key.trim()
          : crypto.randomUUID();

      const { data: existing } = await admin
        .from('wallet_topups')
        .select('*')
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle();

      if (existing) {
        return reply({ topup: existing, razorpay_key_id: required('RAZORPAY_KEY_ID') });
      }

      const order = await razorFetch('orders', {
        amount: amountPaise,
        currency: 'INR',
        receipt: `trimly_wt_${idempotencyKey.slice(0, 20)}`,
        notes: { customer_id: userId, environment: env }
      });

      const { data: created, error: insErr } = await admin
        .from('wallet_topups')
        .insert({
          wallet_id: wallet.id,
          customer_id: userId,
          environment: env,
          amount_paise: amountPaise,
          currency: 'INR',
          payment_method: typeof body.payment_method === 'string' ? body.payment_method : 'upi',
          razorpay_order_id: order.id,
          status: 'created',
          idempotency_key: idempotencyKey
        })
        .select('*')
        .single();

      if (insErr) throw insErr;
      return reply({ topup: created, razorpay_key_id: required('RAZORPAY_KEY_ID') });
    }

    if (action === 'verify_payment') {
      const topupId = String(body.topup_id || '');
      const razorpayPaymentId = String(body.razorpay_payment_id || '');
      const razorpaySignature = String(body.razorpay_signature || '');

      const { data: topup } = await admin
        .from('wallet_topups')
        .select('*')
        .eq('id', topupId)
        .eq('customer_id', userId)
        .maybeSingle();

      if (!topup || !topup.razorpay_order_id) {
        return reply({ error: 'Top-up order not found.' }, 404);
      }

      const keySecret = required('RAZORPAY_KEY_SECRET');
      const sigOk = await validSignature(
        `${topup.razorpay_order_id}|${razorpayPaymentId}`,
        razorpaySignature,
        keySecret
      );
      if (!sigOk) {
        return reply({ error: 'Invalid payment signature.' }, 400);
      }

      const paymentEntity = await razorFetch(`payments/${razorpayPaymentId}`);
      if (
        paymentEntity.order_id !== topup.razorpay_order_id ||
        Number(paymentEntity.amount) !== Number(topup.amount_paise) ||
        String(paymentEntity.currency).toUpperCase() !== 'INR' ||
        paymentEntity.status !== 'captured'
      ) {
        return reply({ error: 'Payment not captured or mismatched.' }, 409);
      }

      const result = await creditTopupAtomically(
        admin,
        topup.id,
        razorpayPaymentId,
        paymentEntity.method
      );
      return reply({ ok: true, ...result });
    }

    return reply({ error: 'Unsupported action' }, 400);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Wallet top-up error';
    return reply({ error: msg }, 500);
  }
});
