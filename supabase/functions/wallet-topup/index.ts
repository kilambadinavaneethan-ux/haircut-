import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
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

function getWebhookSecret(): string {
  return (
    Deno.env.get('RAZORPAY_WALLET_WEBHOOK_SECRET')?.trim() || required('RAZORPAY_WEBHOOK_SECRET')
  );
}

function detectEnvironment(): 'development' | 'staging' | 'production' {
  const raw = (Deno.env.get('APP_ENV') || Deno.env.get('TRIMLY_ENV') || 'staging').toLowerCase();
  if (raw === 'production') return 'production';
  if (raw === 'development') return 'development';
  return 'staging';
}

function sanitizeWebhookPayload(event: Record<string, unknown>): Record<string, unknown> {
  const payload = (event.payload || {}) as Record<string, unknown>;
  const payment = ((payload.payment as Record<string, unknown> | undefined)?.entity ||
    {}) as Record<string, unknown>;
  const refund = ((payload.refund as Record<string, unknown> | undefined)?.entity || {}) as Record<
    string,
    unknown
  >;
  const dispute = ((payload.dispute as Record<string, unknown> | undefined)?.entity ||
    {}) as Record<string, unknown>;
  const order = ((payload.order as Record<string, unknown> | undefined)?.entity || {}) as Record<
    string,
    unknown
  >;
  return {
    event: event.event ?? 'unknown',
    created_at: event.created_at ?? null,
    payment_id: payment.id ?? refund.payment_id ?? dispute.payment_id ?? null,
    order_id: payment.order_id ?? order.id ?? null,
    refund_id: refund.id ?? null,
    dispute_id: dispute.id ?? null,
    amount: payment.amount ?? refund.amount ?? dispute.amount ?? order.amount ?? null,
    currency: payment.currency ?? refund.currency ?? order.currency ?? 'INR',
    status: payment.status ?? refund.status ?? dispute.status ?? order.status ?? null,
    method: payment.method ?? null,
    error_code: payment.error_code ?? null
  };
}

function safeErrorText(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err || 'Processing error');
  return msg
    .replace(/rzp_(?:live|test)_[a-zA-Z0-9]+/gi, '[REDACTED_KEY]')
    .replace(/sb_secret_[a-zA-Z0-9_-]+/gi, '[REDACTED_SECRET]')
    .slice(0, 300);
}

async function razorFetch(path: string, body?: Record<string, unknown>) {
  const keyId = required('RAZORPAY_KEY_ID');
  const env = detectEnvironment();
  if (env !== 'production' && !keyId.startsWith('rzp_test_')) {
    throw new Error('SAFETY BLOCK: Non-production wallet-topup requires rzp_test_* credentials.');
  }
  if (env === 'production' && !keyId.startsWith('rzp_live_')) {
    throw new Error('SAFETY BLOCK: Production wallet-topup requires rzp_live_* credentials.');
  }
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

const SUPPORTED_WALLET_EVENTS = new Set([
  'payment.authorized',
  'payment.captured',
  'payment.failed',
  'order.paid',
  'refund.created',
  'refund.processed',
  'refund.failed',
  'payment.dispute.created',
  'payment.dispute.won',
  'payment.dispute.lost'
]);

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  if (req.method === 'GET') {
    const keyId = Deno.env.get('RAZORPAY_KEY_ID')?.trim() || '';
    const hasSecret = Boolean(Deno.env.get('RAZORPAY_KEY_SECRET')?.trim());
    const hasWebhookSecret = Boolean(
      Deno.env.get('RAZORPAY_WALLET_WEBHOOK_SECRET')?.trim() ||
      Deno.env.get('RAZORPAY_WEBHOOK_SECRET')?.trim()
    );
    return reply({
      ok: true,
      razorpay_configured: Boolean(keyId && hasSecret && hasWebhookSecret),
      test_mode_keys: keyId.startsWith('rzp_test_')
    });
  }

  try {
    const supabaseUrl = required('SUPABASE_URL');
    const serviceRole = required('SUPABASE_SERVICE_ROLE_KEY');
    const admin = createClient(supabaseUrl, serviceRole, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const runtimeEnv = detectEnvironment();

    // 1. Razorpay Signed Webhook Handler (ALWAYS active even if new recharges are disabled!)
    const webhookSig = req.headers.get('x-razorpay-signature');
    if (webhookSig) {
      const startedAt = Date.now();
      const rawBody = await req.text();
      const webhookSecret = getWebhookSecret();
      const sigOk = await validSignature(rawBody, webhookSig, webhookSecret);
      if (!sigOk) {
        return reply({ error: 'Invalid webhook signature', code: 'INVALID_SIGNATURE' }, 401);
      }

      const event = JSON.parse(rawBody) as Record<string, unknown>;
      const eventType = String(event.event || 'unknown');
      const payload = (event.payload || {}) as Record<string, unknown>;
      const payment = ((payload.payment as Record<string, unknown> | undefined)?.entity ||
        {}) as Record<string, unknown>;
      const refund = ((payload.refund as Record<string, unknown> | undefined)?.entity ||
        {}) as Record<string, unknown>;
      const dispute = ((payload.dispute as Record<string, unknown> | undefined)?.entity ||
        {}) as Record<string, unknown>;
      const order = ((payload.order as Record<string, unknown> | undefined)?.entity ||
        {}) as Record<string, unknown>;

      const headerEventId = req.headers.get('x-razorpay-event-id')?.trim();
      const fallbackId = [
        eventType,
        String(payment.id || refund.id || dispute.id || order.id || 'none'),
        String(event.created_at || '')
      ].join(':');
      const eventId = headerEventId || fallbackId;

      const paymentId = payment.id
        ? String(payment.id)
        : refund.payment_id
          ? String(refund.payment_id)
          : dispute.payment_id
            ? String(dispute.payment_id)
            : null;
      const rzpOrderId = payment.order_id
        ? String(payment.order_id)
        : order.id
          ? String(order.id)
          : null;
      const refundId = refund.id ? String(refund.id) : null;
      const disputeId = dispute.id ? String(dispute.id) : null;
      const amountPaise = Number.isFinite(
        Number(payment.amount ?? refund.amount ?? dispute.amount ?? order.amount)
      )
        ? Number(payment.amount ?? refund.amount ?? dispute.amount ?? order.amount)
        : null;
      const currency = String(
        payment.currency ?? refund.currency ?? order.currency ?? 'INR'
      ).toUpperCase();

      // Atomic DB claim — NEVER treats unrelated DB errors as duplicate!
      const { data: claim, error: claimErr } = await admin.rpc('claim_webhook_event', {
        p_source: 'wallet_topup',
        p_event_id: eventId,
        p_event_type: eventType,
        p_payment_id: paymentId,
        p_order_id: null,
        p_razorpay_order_id: rzpOrderId,
        p_refund_id: refundId,
        p_dispute_id: disputeId,
        p_amount_paise: amountPaise,
        p_currency: currency,
        p_environment: runtimeEnv,
        p_payload: sanitizeWebhookPayload(event)
      });

      if (claimErr) {
        // Return 503 so Razorpay retries instead of silently dropping the event!
        return reply({ error: 'Webhook persistence unavailable', code: 'CLAIM_FAILED' }, 503);
      }

      if (claim?.claim === 'duplicate') {
        return reply({ ok: true, deduplicated: true, event_id: eventId });
      }
      if (claim?.claim === 'in_progress') {
        return reply({ error: 'Event currently processing', code: 'CONCURRENT_PROCESSING' }, 409);
      }

      try {
        if (!SUPPORTED_WALLET_EVENTS.has(eventType)) {
          await admin.rpc('complete_webhook_event', {
            p_source: 'wallet_topup',
            p_event_id: eventId,
            p_status: 'ignored',
            p_duration_ms: Date.now() - startedAt,
            p_error: null,
            p_schedule_retry: false
          });
          return reply({ ok: true, ignored: true, event_id: eventId });
        }

        // payment.authorized is NOT captured — never credit wallet on authorized alone!
        if (eventType === 'payment.authorized') {
          if (rzpOrderId) {
            await admin
              .from('wallet_topups')
              .update({
                status: 'pending',
                razorpay_payment_id: paymentId,
                updated_at: new Date().toISOString()
              })
              .eq('razorpay_order_id', rzpOrderId)
              .eq('status', 'created');
          }
        } else if (eventType === 'payment.captured' || eventType === 'order.paid') {
          if (!rzpOrderId) {
            await admin.rpc('complete_webhook_event', {
              p_source: 'wallet_topup',
              p_event_id: eventId,
              p_status: 'ignored',
              p_duration_ms: Date.now() - startedAt,
              p_error: 'Missing order_id',
              p_schedule_retry: false
            });
            return reply({ ok: true, ignored: true });
          }

          const { data: topup, error: topupErr } = await admin
            .from('wallet_topups')
            .select('*')
            .eq('razorpay_order_id', rzpOrderId)
            .maybeSingle();
          if (topupErr) throw topupErr;

          if (!topup) {
            // Order belongs to checkout (not wallet_topup) — acknowledge safely as ignored
            await admin.rpc('complete_webhook_event', {
              p_source: 'wallet_topup',
              p_event_id: eventId,
              p_status: 'ignored',
              p_duration_ms: Date.now() - startedAt,
              p_error: 'Not a wallet top-up order',
              p_schedule_retry: false
            });
            return reply({ ok: true, ignored: true });
          }

          // Strict amount & currency validation before crediting
          if (currency !== 'INR' || amountPaise !== Number(topup.amount_paise)) {
            await admin.rpc('complete_webhook_event', {
              p_source: 'wallet_topup',
              p_event_id: eventId,
              p_status: 'reconciliation_required',
              p_duration_ms: Date.now() - startedAt,
              p_error: `Amount/currency mismatch (expected INR ${topup.amount_paise}, got ${currency} ${amountPaise})`,
              p_schedule_retry: false
            });
            return reply({ ok: true, reconciliation_required: true });
          }

          // For order.paid without payment entity, verify payment from Razorpay API
          let verifiedPaymentId = paymentId;
          let verifiedMethod = payment.method ? String(payment.method) : 'razorpay';
          if (!verifiedPaymentId && eventType === 'order.paid') {
            const fetched = await razorFetch(`orders/${rzpOrderId}/payments`);
            const captured = (fetched?.items || []).find(
              (p: { status?: string; amount?: number; currency?: string }) =>
                p.status === 'captured' &&
                Number(p.amount) === Number(topup.amount_paise) &&
                String(p.currency).toUpperCase() === 'INR'
            );
            if (!captured?.id) {
              throw new Error('No captured payment found for order.paid yet');
            }
            verifiedPaymentId = String(captured.id);
            verifiedMethod = String(captured.method || 'razorpay');
          }

          if (!verifiedPaymentId) {
            throw new Error('Missing verified payment_id for capture');
          }

          // Atomic row-locked single-transaction credit (prevents payment.captured + order.paid double credit!)
          const { error: credErr } = await admin.rpc('credit_wallet_topup_atomic', {
            p_topup_id: topup.id,
            p_payment_id: verifiedPaymentId,
            p_amount_paise: amountPaise,
            p_currency: currency,
            p_payment_method: verifiedMethod,
            p_razorpay_order_id: rzpOrderId
          });
          if (credErr) throw credErr;
        } else if (eventType === 'payment.failed') {
          if (rzpOrderId) {
            await admin
              .from('wallet_topups')
              .update({
                status: 'failed',
                failure_reason: safeErrorText(payment.error_description || 'Payment failed'),
                updated_at: new Date().toISOString()
              })
              .eq('razorpay_order_id', rzpOrderId)
              .neq('status', 'captured');
          }
        } else if (
          eventType === 'refund.created' ||
          eventType === 'refund.processed' ||
          eventType === 'refund.failed'
        ) {
          if (paymentId && refundId && amountPaise && amountPaise > 0) {
            const refundState =
              eventType === 'refund.processed'
                ? 'processed'
                : eventType === 'refund.failed'
                  ? 'failed'
                  : 'created';
            const { data: refRes, error: refErr } = await admin.rpc(
              'record_wallet_topup_refund_atomic',
              {
                p_payment_id: paymentId,
                p_refund_id: refundId,
                p_amount_paise: amountPaise,
                p_refund_status: refundState
              }
            );
            if (refErr) throw refErr;
            if (refRes?.reconciliation_required) {
              await admin.rpc('complete_webhook_event', {
                p_source: 'wallet_topup',
                p_event_id: eventId,
                p_status: 'reconciliation_required',
                p_duration_ms: Date.now() - startedAt,
                p_error: String(refRes.reason || 'Refund requires manual reconciliation'),
                p_schedule_retry: false
              });
              return reply({ ok: true, reconciliation_required: true });
            }
          }
        } else if (eventType.startsWith('payment.dispute.')) {
          if (disputeId && paymentId) {
            await admin.rpc('record_payment_dispute_event', {
              p_dispute_id: disputeId,
              p_payment_id: paymentId,
              p_source: 'wallet_topup',
              p_event_type: eventType,
              p_amount_paise: amountPaise,
              p_reason_code: dispute.reason_code ? String(dispute.reason_code) : null,
              p_environment: runtimeEnv
            });
          }
        }

        await admin.rpc('complete_webhook_event', {
          p_source: 'wallet_topup',
          p_event_id: eventId,
          p_status: 'processed',
          p_duration_ms: Date.now() - startedAt,
          p_error: null,
          p_schedule_retry: false
        });
        return reply({ ok: true, event_id: eventId });
      } catch (procErr) {
        const cleanErr = safeErrorText(procErr);
        await admin.rpc('complete_webhook_event', {
          p_source: 'wallet_topup',
          p_event_id: eventId,
          p_status: 'failed',
          p_duration_ms: Date.now() - startedAt,
          p_error: cleanErr,
          p_schedule_retry: true
        });
        // Non-2xx ensures Razorpay retries delivery as well!
        return reply({ error: cleanErr, code: 'WEBHOOK_PROCESSING_FAILED' }, 503);
      }
    }

    // 2. Authenticated Customer Actions (create_order / verify_payment)
    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) return reply({ error: 'Authentication required' }, 401);

    const { data: authData, error: authErr } = await admin.auth.getUser(token);
    if (authErr || !authData?.user) return reply({ error: 'Invalid session' }, 401);
    const userId = authData.user.id;

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');

    if (action === 'health') {
      const keyId = Deno.env.get('RAZORPAY_KEY_ID')?.trim() || '';
      const secret = Deno.env.get('RAZORPAY_KEY_SECRET')?.trim() || '';
      const sharedWebhook = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')?.trim() || '';
      const walletWebhook = Deno.env.get('RAZORPAY_WALLET_WEBHOOK_SECRET')?.trim() || '';
      return reply({
        ok: true,
        environment: detectEnvironment(),
        razorpay_configured: Boolean(keyId && secret),
        webhook_secret_configured: Boolean(walletWebhook || sharedWebhook),
        separate_wallet_secret: Boolean(walletWebhook),
        test_mode_keys: keyId.startsWith('rzp_test_'),
        live_mode_keys: keyId.startsWith('rzp_live_')
      });
    }

    const [{ data: settings }, { data: webhookCfg }] = await Promise.all([
      admin.from('wallet_settings').select('*').eq('id', 1).single(),
      admin
        .from('webhook_control_settings')
        .select('wallet_recharge_enabled, maintenance_mode')
        .eq('id', 1)
        .maybeSingle()
    ]);

    const isNewRecharge = action === 'create_order';
    if (
      !settings ||
      settings.operating_mode === 'free' ||
      (isNewRecharge &&
        (!settings.recharge_enabled ||
          webhookCfg?.maintenance_mode === true ||
          webhookCfg?.wallet_recharge_enabled === false))
    ) {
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
        .upsert(
          { customer_id: userId, environment: env },
          { onConflict: 'customer_id,environment' }
        );

      const { data: wallet } = await admin
        .from('customer_wallets')
        .select('*')
        .eq('customer_id', userId)
        .eq('environment', env)
        .single();

      if (!wallet || wallet.status !== 'active') {
        return reply({ error: 'Wallet is not active.' }, 403);
      }
      if (
        wallet.cash_paise + wallet.credits_paise + wallet.gift_card_paise + amountPaise >
        settings.max_wallet_balance_paise
      ) {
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
        notes: { customer_id: userId, environment: env, app_env: runtimeEnv }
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

      const { data: result, error: credErr } = await admin.rpc('credit_wallet_topup_atomic', {
        p_topup_id: topup.id,
        p_payment_id: razorpayPaymentId,
        p_amount_paise: Number(paymentEntity.amount),
        p_currency: String(paymentEntity.currency).toUpperCase(),
        p_payment_method: paymentEntity.method || 'razorpay',
        p_razorpay_order_id: topup.razorpay_order_id
      });
      if (credErr) throw credErr;
      return reply({ ok: true, ...(result || {}) });
    }

    return reply({ error: 'Unsupported action' }, 400);
  } catch (err) {
    return reply({ error: safeErrorText(err) }, 500);
  }
});
