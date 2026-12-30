import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { validSignature } from './signature.ts';
import { isRouteEnabled } from './dualPaymentRoute.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info'
};

const reply = (data: unknown, status = 200, correlationId?: string) =>
  Response.json(
    correlationId && typeof data === 'object' && data !== null && !Array.isArray(data)
      ? { ...data, correlation_id: correlationId }
      : data,
    { status, headers: cors }
  );

class GatewayError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  constructor(code: string, message: string, httpStatus = 503) {
    super(message);
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

function required(name: string) {
  const value = Deno.env.get(name)?.trim();
  if (!value) {
    throw new GatewayError(
      'PAYMENT_CONFIG_MISSING',
      `Missing server configuration (${name.startsWith('RAZORPAY') ? 'Razorpay credentials' : 'backend secret'}).`,
      503
    );
  }
  return value;
}

const BUSINESS_ERROR_MAP: Record<string, { code: string; message: string }> = {
  'Inactive account': { code: 'ACCOUNT_INACTIVE', message: 'Your account is currently inactive.' },
  'Another checkout pending': {
    code: 'PAYMENT_PENDING',
    message: 'You already have a pending checkout. Resume or cancel it in History first.'
  },
  'Invalid settlement': {
    code: 'INVALID_SETTLEMENT',
    message: 'Settlement amount is invalid or exceeds outstanding balance.'
  },
  'Unavailable barber': {
    code: 'BARBER_UNAVAILABLE',
    message: 'Selected barber is unavailable. Choose another barber or Any available.'
  },
  'Already queued': {
    code: 'ALREADY_QUEUED',
    message: 'You already hold an active queue ticket. Check My Queue.'
  },
  'Fee changed': {
    code: 'FEE_CHANGED',
    message: 'Convenience fee or price changed. Please refresh shop prices before retrying.'
  },
  'Queue full': {
    code: 'QUEUE_FULL',
    message: 'This shop queue is currently full. Please try again shortly.'
  },
  'Shop closed for holiday': {
    code: 'SHOP_HOLIDAY',
    message: 'Shop is closed today for a scheduled holiday.'
  },
  'Shop closed': {
    code: 'SHOP_CLOSED',
    message: 'Shop is currently closed. Bookings are disabled outside operating hours.'
  },
  'Shop paused': {
    code: 'SHOP_PAUSED',
    message: 'Shop has temporarily paused accepting new bookings.'
  },
  'Shop unavailable': {
    code: 'SHOP_UNAVAILABLE',
    message: 'This shop is not currently accepting bookings.'
  },
  'Service unavailable': {
    code: 'SERVICE_UNAVAILABLE',
    message: 'Selected service is no longer available. Refresh the menu and retry.'
  }
};

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    return String((err as { message: unknown }).message ?? '');
  }
  return '';
}

async function razor(path: string, body?: Record<string, unknown>, key?: string) {
  const id = required('RAZORPAY_KEY_ID');
  if (!id.startsWith('rzp_test_')) {
    throw new GatewayError('TEST_KEYS_REQUIRED', 'Razorpay test keys (rzp_test_*) required.', 503);
  }
  const secret = required('RAZORPAY_KEY_SECRET');
  let response: Response;
  try {
    response = await fetch('https://api.razorpay.com/v1/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Basic ' + btoa(id + ':' + secret),
        'Content-Type': 'application/json',
        ...(key ? { 'X-Refund-Idempotency': key } : {})
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(9000)
    });
  } catch {
    throw new GatewayError('PAYMENT_GATEWAY_UNAVAILABLE', 'Unable to reach Razorpay gateway.', 502);
  }
  if (!response.ok) {
    const errPayload = await response.json().catch(() => null);
    const providerDesc = errPayload?.error?.description;
    throw new GatewayError(
      response.status === 401 ? 'PAYMENT_CONFIG_MISSING' : 'PAYMENT_GATEWAY_UNAVAILABLE',
      typeof providerDesc === 'string' && providerDesc
        ? `Payment gateway error: ${providerDesc.slice(0, 140)}`
        : 'Razorpay payment gateway is temporarily unavailable.',
      response.status >= 500 ? 502 : 503
    );
  }
  return response.json();
}

type PaymentOrderRow = {
  id: string;
  customer_id: string;
  shop_id: string;
  service_id: string | null;
  status: string;
  amount_paise: number;
  provider_link: string | null;
  checkout_url: string | null;
  payment_id: string | null;
  refund_id: string | null;
  queue_id: string | null;
  expires_at: string;
};

async function reconcileOrderRow(
  db: SupabaseClient,
  row: PaymentOrderRow,
  isWebhookRef: boolean
): Promise<{ status: string; queue_id: string | null }> {
  await db
    .from('payment_orders')
    .update({ last_checked: new Date().toISOString() })
    .eq('id', row.id)
    .throwOnError();

  if (row.status === 'refund_pending' || row.status === 'refunding') {
    const refund = row.refund_id
      ? await razor('refunds/' + row.refund_id)
      : await razor(
          'payments/' + row.payment_id + '/refund',
          { amount: row.amount_paise, speed: 'normal' },
          row.id
        );
    if (
      refund.payment_id !== row.payment_id ||
      refund.amount !== row.amount_paise ||
      refund.status === 'failed'
    ) {
      throw Error('Review refund');
    }
    await db
      .rpc('record_refund', {
        ref: row.id,
        provider_ref: refund.id,
        processed: refund.status === 'processed'
      })
      .throwOnError();
    return {
      status: refund.status === 'processed' ? 'refunded' : 'refunding',
      queue_id: row.queue_id
    };
  }

  if (row.status === 'pending' || row.status === 'expired') {
    const link = row.provider_link
      ? await razor('payment_links/' + row.provider_link)
      : (await razor('payment_links?reference_id=' + row.id)).payment_links?.find(
          (l: { reference_id: string }) => l.reference_id === row.id
        );
    if (!link) {
      if (!isWebhookRef && new Date(row.expires_at).getTime() <= Date.now()) {
        await db
          .from('payment_orders')
          .update({ status: 'expired' })
          .eq('id', row.id)
          .eq('status', 'pending')
          .throwOnError();
        return { status: 'expired', queue_id: row.queue_id };
      }
      throw Error('Link unavailable');
    }
    if (
      link.reference_id !== row.id ||
      link.currency !== 'INR' ||
      link.amount !== row.amount_paise
    ) {
      throw Error('Link mismatch');
    }
    if (!row.provider_link) {
      await db
        .from('payment_orders')
        .update({ provider_link: link.id, checkout_url: link.short_url })
        .eq('id', row.id)
        .throwOnError();
    }
    if (link.status === 'paid') {
      const pid = link.payments?.find(
        (p: { status: string }) => p.status === 'captured'
      )?.payment_id;
      if (!pid) throw Error('Capture pending');
      const payment = await razor('payments/' + pid);
      if (
        payment.id !== pid ||
        payment.status !== 'captured' ||
        payment.currency !== 'INR' ||
        payment.amount !== row.amount_paise
      ) {
        throw Error('Capture mismatch');
      }
      const { data: captureStatus } = await db
        .rpc('capture_checkout', {
          ref: row.id,
          link: link.id,
          payment: pid,
          amount: payment.amount,
          charges: payment.fee ?? null
        })
        .throwOnError();
      // Record dual-payment allocation (owner pending credit vs Trimmly gross fee, zero commission)
      await db
        .rpc('record_dual_payment_allocation', {
          p_order_id: row.id,
          p_payment_id: pid,
          p_gateway_charges_paise: Number.isFinite(Number(payment.fee)) ? Number(payment.fee) : 0,
          p_tax_paise: Number.isFinite(Number(payment.tax)) ? Number(payment.tax) : 0
        })
        .catch(() => undefined);
      const { data: refreshed } = await db
        .from('payment_orders')
        .select('status, queue_id')
        .eq('id', row.id)
        .maybeSingle();
      return {
        status: refreshed?.status ?? String(captureStatus || 'paid'),
        queue_id: refreshed?.queue_id ?? row.queue_id
      };
    }
    if (isWebhookRef) throw Error('Retry webhook');
    if (['cancelled', 'expired'].includes(link.status)) {
      await db
        .from('payment_orders')
        .update({ status: 'expired' })
        .eq('id', row.id)
        .eq('status', 'pending')
        .throwOnError();
      return { status: 'expired', queue_id: row.queue_id };
    }
  }

  return { status: row.status, queue_id: row.queue_id };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method === 'GET') {
    const keyId = Deno.env.get('RAZORPAY_KEY_ID')?.trim() || '';
    const secret = Deno.env.get('RAZORPAY_KEY_SECRET')?.trim() || '';
    const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')?.trim() || '';
    return reply({
      ok: true,
      razorpay_configured: Boolean(keyId && secret && webhookSecret),
      test_mode_keys: keyId.startsWith('rzp_test_')
    });
  }
  if (req.method !== 'POST') return reply({}, 405);
  const correlationId = crypto.randomUUID();
  try {
    const db = createClient(required('SUPABASE_URL'), required('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const raw = await req.text();
    const sig = req.headers.get('x-razorpay-signature');
    const job = req.headers.get('x-quickcut-job');

    if (sig || job) {
      let reference: string | undefined;
      let webhookEventId: string | undefined;
      const webhookStartedAt = Date.now();
      const runtimeEnv =
        (Deno.env.get('APP_ENV') || Deno.env.get('TRIMLY_ENV') || 'staging').toLowerCase() ===
        'production'
          ? 'production'
          : 'staging';
      if (sig) {
        const checkoutWebhookSecret =
          Deno.env.get('RAZORPAY_CHECKOUT_WEBHOOK_SECRET')?.trim() ||
          required('RAZORPAY_WEBHOOK_SECRET');
        if (!(await validSignature(raw, sig, checkoutWebhookSecret))) {
          return reply(
            { error: 'Invalid webhook signature', code: 'INVALID_SIGNATURE' },
            401,
            correlationId
          );
        }
        const event = JSON.parse(raw);
        const eventType = String(event.event || 'unknown');
        const linkEnt = event.payload?.payment_link?.entity || {};
        const payEnt = event.payload?.payment?.entity || {};
        const refEnt = event.payload?.refund?.entity || {};
        const dispEnt = event.payload?.dispute?.entity || {};
        const ordEnt = event.payload?.order?.entity || {};

        webhookEventId =
          req.headers.get('x-razorpay-event-id')?.trim() ||
          `${eventType}:${payEnt.id || refEnt.id || dispEnt.id || linkEnt.id || ordEnt.id || 'none'}:${event.created_at || ''}`;
        reference = linkEnt.reference_id || payEnt.notes?.order_id || undefined;
        const payId = payEnt.id || refEnt.payment_id || dispEnt.payment_id || null;
        const amountPaise = Number.isFinite(
          Number(
            payEnt.amount ?? refEnt.amount ?? dispEnt.amount ?? linkEnt.amount ?? ordEnt.amount
          )
        )
          ? Number(
              payEnt.amount ?? refEnt.amount ?? dispEnt.amount ?? linkEnt.amount ?? ordEnt.amount
            )
          : null;
        const currency = String(
          payEnt.currency ?? refEnt.currency ?? linkEnt.currency ?? ordEnt.currency ?? 'INR'
        ).toUpperCase();

        // Atomic DB claim (prevents concurrent race conditions & silent error swallowing!)
        const { data: claim, error: claimErr } = await db.rpc('claim_webhook_event', {
          p_source: 'checkout',
          p_event_id: webhookEventId,
          p_event_type: eventType,
          p_payment_id: payId ? String(payId) : null,
          p_order_id: reference && /^[0-9a-f-]{36}$/i.test(reference) ? reference : null,
          p_razorpay_order_id: payEnt.order_id || ordEnt.id || null,
          p_refund_id: refEnt.id || null,
          p_dispute_id: dispEnt.id || null,
          p_amount_paise: amountPaise,
          p_currency: currency,
          p_environment: runtimeEnv,
          p_payload: {
            event: eventType,
            reference_id: reference ?? null,
            payment_id: payId,
            refund_id: refEnt.id ?? null,
            dispute_id: dispEnt.id ?? null,
            amount_paise: amountPaise,
            currency,
            status: payEnt.status ?? refEnt.status ?? dispEnt.status ?? linkEnt.status ?? null
          }
        });
        if (claimErr) {
          return reply(
            { error: 'Webhook persistence unavailable', code: 'CLAIM_FAILED' },
            503,
            correlationId
          );
        }
        if (claim?.claim === 'duplicate') {
          return reply({ deduplicated: true, event_id: webhookEventId }, 200, correlationId);
        }
        if (claim?.claim === 'in_progress') {
          return reply(
            { error: 'Event currently processing', code: 'CONCURRENT_PROCESSING' },
            409,
            correlationId
          );
        }

        // Handle dispute events cleanly
        if (eventType.startsWith('payment.dispute.') && dispEnt.id && payId) {
          await db.rpc('record_payment_dispute_event', {
            p_dispute_id: String(dispEnt.id),
            p_payment_id: String(payId),
            p_source: 'checkout',
            p_event_type: eventType,
            p_amount_paise: amountPaise,
            p_reason_code: dispEnt.reason_code ? String(dispEnt.reason_code) : null,
            p_environment: runtimeEnv
          });
          await db.rpc('complete_webhook_event', {
            p_source: 'checkout',
            p_event_id: webhookEventId,
            p_status: 'processed',
            p_duration_ms: Date.now() - webhookStartedAt,
            p_error: null,
            p_schedule_retry: false
          });
          return reply({ ok: true, dispute_recorded: true }, 200, correlationId);
        }

        // Handle refund lifecycle events cleanly
        if (
          ['refund.created', 'refund.processed', 'refund.failed'].includes(eventType) &&
          payId &&
          refEnt.id
        ) {
          const { data: ord } = await db
            .from('payment_orders')
            .select('id, amount_paise, status')
            .eq('payment_id', String(payId))
            .maybeSingle();
          if (ord && amountPaise === Number(ord.amount_paise)) {
            if (eventType === 'refund.processed' || eventType === 'refund.created') {
              await db.rpc('record_refund', {
                ref: ord.id,
                provider_ref: String(refEnt.id),
                processed: eventType === 'refund.processed'
              });
            }
          }
          await db.rpc('complete_webhook_event', {
            p_source: 'checkout',
            p_event_id: webhookEventId,
            p_status: ord ? 'processed' : 'ignored',
            p_duration_ms: Date.now() - webhookStartedAt,
            p_error: null,
            p_schedule_retry: false
          });
          return reply({ ok: true, refund_event: eventType }, 200, correlationId);
        }

        // payment.authorized is NOT captured — acknowledge safely without issuing tickets
        if (eventType === 'payment.authorized' || eventType === 'payment.failed') {
          await db.rpc('complete_webhook_event', {
            p_source: 'checkout',
            p_event_id: webhookEventId,
            p_status: eventType === 'payment.authorized' ? 'ignored' : 'processed',
            p_duration_ms: Date.now() - webhookStartedAt,
            p_error:
              eventType === 'payment.failed'
                ? String(payEnt.error_description || 'Payment failed').slice(0, 200)
                : null,
            p_schedule_retry: false
          });
          return reply({ ok: true, event: eventType }, 200, correlationId);
        }

        if (['payment_link.cancelled', 'payment_link.expired'].includes(eventType) && reference) {
          await db
            .from('payment_orders')
            .update({ status: 'expired' })
            .eq('id', reference)
            .eq('status', 'pending')
            .throwOnError();
          await db.rpc('complete_webhook_event', {
            p_source: 'checkout',
            p_event_id: webhookEventId,
            p_status: 'processed',
            p_duration_ms: Date.now() - webhookStartedAt,
            p_error: null,
            p_schedule_retry: false
          });
          return reply({ expired: true }, 200, correlationId);
        }
        // Handle official Razorpay Route transfer & settlement webhook events
        if (
          [
            'transfer.processed',
            'transfer.failed',
            'transfer.reversed',
            'settlement.processed'
          ].includes(eventType)
        ) {
          const trEnt = event.payload?.transfer?.entity || {};
          if (trEnt.id) {
            const nextStatus =
              eventType === 'transfer.processed'
                ? 'processed'
                : eventType === 'transfer.reversed'
                  ? 'reversed'
                  : 'failed';
            await db
              .from('route_transfers')
              .update({ status: nextStatus, updated_at: new Date().toISOString() })
              .eq('provider_transfer_id', String(trEnt.id));
          }
          await db.rpc('complete_webhook_event', {
            p_source: 'checkout',
            p_event_id: webhookEventId,
            p_status: 'processed',
            p_duration_ms: Date.now() - webhookStartedAt,
            p_error: null,
            p_schedule_retry: false
          });
          return reply({ ok: true, route_event: eventType }, 200, correlationId);
        }

        if (!['payment_link.paid', 'payment.captured', 'order.paid'].includes(eventType)) {
          await db.rpc('complete_webhook_event', {
            p_source: 'checkout',
            p_event_id: webhookEventId,
            p_status: 'ignored',
            p_duration_ms: Date.now() - webhookStartedAt,
            p_error: null,
            p_schedule_retry: false
          });
          return reply({ ignored: true }, 200, correlationId);
        }
        if (!reference) {
          await db.rpc('complete_webhook_event', {
            p_source: 'checkout',
            p_event_id: webhookEventId,
            p_status: 'ignored',
            p_duration_ms: Date.now() - webhookStartedAt,
            p_error: 'Missing order reference',
            p_schedule_retry: false
          });
          return reply({ ok: true, ignored: true }, 200, correlationId);
        }
      } else if (job !== required('QUICKCUT_JOB_SECRET')) {
        return reply({ error: 'Unauthorized job key' }, 401, correlationId);
      }

      // Scheduled job also runs reconciliation audit cleanly
      if (job && !sig) {
        await db.rpc('run_payment_reconciliation_audit', { p_trigger: 'scheduled' });
      }

      let query = db.from('payment_orders').select('*');
      if (reference) query = query.eq('id', reference);
      else {
        query = query
          .or(
            'status.in.(pending,refund_pending,refunding),and(status.eq.expired,expires_at.gt.' +
              new Date(Date.now() - 86400000).toISOString() +
              ')'
          )
          .order('last_checked', { nullsFirst: true })
          .limit(10);
      }
      const { data: rows } = await query.throwOnError();
      let failures = 0;
      let lastErr: string | null = null;
      for (const row of rows ?? []) {
        try {
          await reconcileOrderRow(db, row as PaymentOrderRow, Boolean(reference));
        } catch (err) {
          failures++;
          lastErr = extractErrorMessage(err) || 'Reconciliation error';
        }
      }
      if (webhookEventId) {
        await db.rpc('complete_webhook_event', {
          p_source: 'checkout',
          p_event_id: webhookEventId,
          p_status: failures ? 'failed' : 'processed',
          p_duration_ms: Date.now() - webhookStartedAt,
          p_error: lastErr,
          p_schedule_retry: Boolean(failures)
        });
      }
      return reply({ failures }, failures ? 503 : 200, correlationId);
    }

    const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (!token)
      return reply(
        { error: 'Session required. Sign in again.', code: 'SESSION_EXPIRED' },
        401,
        correlationId
      );

    const {
      data: { user },
      error
    } = await db.auth.getUser(token);
    if (error || !user) {
      return reply(
        { error: 'Your session expired. Sign in again.', code: 'SESSION_EXPIRED' },
        401,
        correlationId
      );
    }

    const access = createClient(required('SUPABASE_URL'), required('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: 'Bearer ' + token } },
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: active } = await access.rpc('account_active');
    if (active !== true) {
      return reply(
        { error: 'Your account is currently restricted.', code: 'ACCOUNT_INACTIVE' },
        403,
        correlationId
      );
    }

    const input = JSON.parse(raw);

    if (input.action === 'health') {
      const keyId = Deno.env.get('RAZORPAY_KEY_ID')?.trim() || '';
      const secret = Deno.env.get('RAZORPAY_KEY_SECRET')?.trim() || '';
      const sharedWebhook = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')?.trim() || '';
      const checkoutWebhook = Deno.env.get('RAZORPAY_CHECKOUT_WEBHOOK_SECRET')?.trim() || '';
      const runtimeEnv =
        (Deno.env.get('APP_ENV') || Deno.env.get('TRIMLY_ENV') || 'staging').toLowerCase() ===
        'production'
          ? 'production'
          : 'staging';
      return reply(
        {
          ok: true,
          environment: runtimeEnv,
          razorpay_configured: Boolean(keyId && secret),
          webhook_secret_configured: Boolean(checkoutWebhook || sharedWebhook),
          separate_checkout_secret: Boolean(checkoutWebhook),
          razorpay_route_enabled: isRouteEnabled(),
          test_mode_keys: keyId.startsWith('rzp_test_'),
          live_mode_keys: keyId.startsWith('rzp_live_')
        },
        200,
        correlationId
      );
    }

    if (input.action === 'cancel' && typeof input.order_id === 'string') {
      const { data: cancelled } = await access
        .rpc('cancel_checkout_order', { p_order_id: input.order_id })
        .throwOnError();
      const providerLink = (cancelled as { provider_link?: string | null } | null)?.provider_link;
      if (providerLink) {
        await razor('payment_links/' + providerLink + '/cancel', {}).catch(() => undefined);
      }
      return reply({ cancelled: true, order_id: input.order_id }, 200, correlationId);
    }

    if (input.action === 'verify_order' && typeof input.order_id === 'string') {
      const { data: ownedOrder } = await db
        .from('payment_orders')
        .select('*')
        .eq('id', input.order_id)
        .eq('customer_id', user.id)
        .maybeSingle()
        .throwOnError();
      if (!ownedOrder) {
        return reply(
          { error: 'Payment order not found.', code: 'ORDER_NOT_FOUND' },
          404,
          correlationId
        );
      }
      const outcome = await reconcileOrderRow(db, ownedOrder as PaymentOrderRow, false);
      return reply(
        {
          order_id: ownedOrder.id,
          status: outcome.status,
          queue_id: outcome.queue_id
        },
        200,
        correlationId
      );
    }

    // Honor Admin Webhook Control Center switches ONLY for creating new paid checkouts
    // (incoming webhooks, verify_order, cancel, and scheduled jobs are never blocked).
    const expectsPayment =
      (typeof input.expected_fee_paise === 'number' && input.expected_fee_paise > 0) ||
      (typeof input.settlement_paise === 'number' && input.settlement_paise > 0);
    if (expectsPayment) {
      const { data: ctrl } = await db
        .from('webhook_control_settings')
        .select('online_payments_enabled, convenience_fee_payments_enabled, maintenance_mode')
        .eq('id', 1)
        .maybeSingle();
      if (ctrl?.maintenance_mode) {
        return reply(
          {
            error: 'Payments are temporarily paused for maintenance. Please try again shortly.',
            code: 'PAYMENTS_MAINTENANCE'
          },
          503,
          correlationId
        );
      }
      if (ctrl && ctrl.online_payments_enabled === false) {
        return reply(
          {
            error: 'Online payments are currently disabled by platform administration.',
            code: 'ONLINE_PAYMENTS_DISABLED'
          },
          503,
          correlationId
        );
      }
      const isFeeCheckout =
        typeof input.expected_fee_paise === 'number' &&
        input.expected_fee_paise > 0 &&
        !input.settlement_paise;
      if (isFeeCheckout && ctrl && ctrl.convenience_fee_payments_enabled === false) {
        return reply(
          {
            error: 'Online convenience fee payments are currently paused.',
            code: 'FEE_PAYMENTS_DISABLED'
          },
          503,
          correlationId
        );
      }
    }

    // Enforce dual payment platform & merchant eligibility BEFORE creating full-online orders
    const requestedPaymentMode =
      input.payment_mode === 'pay_full_online' ? 'pay_full_online' : 'pay_at_salon';
    if (requestedPaymentMode === 'pay_full_online') {
      const { data: ppc } = await db
        .from('platform_payment_controls')
        .select(
          'online_payments_enabled, full_online_payment_enabled, owner_earnings_wallet_enabled, require_merchant_verification'
        )
        .eq('id', 1)
        .maybeSingle();
      if (
        ppc &&
        (ppc.online_payments_enabled === false ||
          ppc.full_online_payment_enabled === false ||
          ppc.owner_earnings_wallet_enabled === false)
      ) {
        return reply(
          {
            error: 'Full online payment is currently disabled. Please choose Pay at Salon.',
            code: 'FULL_ONLINE_DISABLED'
          },
          503,
          correlationId
        );
      }
      if (ppc?.require_merchant_verification !== false && typeof input.shop_id === 'string') {
        const { data: merch } = await db
          .from('salon_merchant_accounts')
          .select('verification_status')
          .eq('shop_id', input.shop_id)
          .maybeSingle();
        if (!merch || !['verified', 'active'].includes(String(merch.verification_status))) {
          return reply(
            {
              error:
                'This salon is not yet verified for full online payments. Please choose Pay at Salon.',
              code: 'MERCHANT_NOT_VERIFIED'
            },
            409,
            correlationId
          );
        }
      }
    }

    const { data: order } = await db
      .rpc('reserve_checkout', {
        actor: user.id,
        shop: input.shop_id,
        service: input.service_id ?? null,
        barber: input.barber_id ?? null,
        expected: input.expected_fee_paise ?? null,
        settlement: input.settlement_paise ?? null,
        p_service_ids: Array.isArray(input.service_ids) ? input.service_ids : null,
        p_appointment_id: typeof input.appointment_id === 'string' ? input.appointment_id : null,
        p_preferred_gender:
          typeof input.preferred_gender === 'string' ? input.preferred_gender : null,
        p_customer_notes: typeof input.customer_notes === 'string' ? input.customer_notes : null
      })
      .throwOnError();

    if (order.ticket || order.confirmed) {
      return reply(
        {
          ticket: order.ticket ?? null,
          appointment_id: order.appointment_id ?? null,
          confirmed: Boolean(order.confirmed)
        },
        200,
        correlationId
      );
    }
    if (order.checkout_url) {
      return reply({ url: order.checkout_url, order_id: order.id }, 200, correlationId);
    }

    const link = await razor('payment_links', {
      amount: order.amount_paise,
      currency: 'INR',
      reference_id: order.id,
      accept_partial: false,
      description: order.appointment_id
        ? 'Trimmly appointment convenience fee'
        : order.service_id
          ? 'Trimmly convenience fee'
          : 'Trimmly walk-in settlement',
      expire_by: Math.floor(Date.parse(order.expires_at) / 1000)
    });
    if (!link.id || !link.short_url?.startsWith('https://')) {
      throw new GatewayError(
        'PAYMENT_GATEWAY_UNAVAILABLE',
        'Invalid payment link returned by gateway.',
        502
      );
    }
    await db
      .from('payment_orders')
      .update({ provider_link: link.id, checkout_url: link.short_url })
      .eq('id', order.id)
      .throwOnError();

    return reply({ url: link.short_url, order_id: order.id }, 200, correlationId);
  } catch (err) {
    if (err instanceof GatewayError) {
      return reply({ error: err.message, code: err.code }, err.httpStatus, correlationId);
    }
    const rawMsg = extractErrorMessage(err);
    const mapped = BUSINESS_ERROR_MAP[rawMsg];
    if (mapped) {
      return reply({ error: mapped.message, code: mapped.code }, 409, correlationId);
    }
    return reply(
      {
        error: 'Checkout unavailable due to a temporary server issue. Refresh prices and retry.',
        code: 'SERVER_ERROR'
      },
      503,
      correlationId
    );
  }
});
