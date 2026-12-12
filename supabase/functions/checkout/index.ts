import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { validSignature } from './signature.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info'
};
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: cors });
function required(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw Error('Missing server configuration');
  return value;
}
async function razor(path: string, body?: Record<string, unknown>, key?: string) {
  const id = required('RAZORPAY_KEY_ID');
  if (!id.startsWith('rzp_test_')) throw Error('Test keys required');
  const response = await fetch('https://api.razorpay.com/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Basic ' + btoa(id + ':' + required('RAZORPAY_KEY_SECRET')),
      'Content-Type': 'application/json',
      ...(key ? { 'X-Refund-Idempotency': key } : {})
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(9000)
  });
  if (!response.ok) throw Error('Gateway unavailable');
  return response.json();
}
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply({}, 405);
  try {
    const db = createClient(required('SUPABASE_URL'), required('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const raw = await req.text();
    const sig = req.headers.get('x-razorpay-signature');
    const job = req.headers.get('x-quickcut-job');
    if (sig || job) {
      let reference: string | undefined;
      if (sig) {
        if (!(await validSignature(raw, sig, required('RAZORPAY_WEBHOOK_SECRET'))))
          return reply({}, 401);
        const event = JSON.parse(raw);
        if (event.event !== 'payment_link.paid') return reply({ ignored: true });
        reference = event.payload.payment_link.entity.reference_id;
        if (!reference) return reply({}, 400);
      } else if (job !== required('QUICKCUT_JOB_SECRET')) return reply({}, 401);
      let query = db.from('payment_orders').select('*');
      if (reference) query = query.eq('id', reference);
      else
        query = query
          .or(
            'status.in.(pending,refund_pending,refunding),and(status.eq.expired,expires_at.gt.' +
              new Date(Date.now() - 86400000).toISOString() +
              ')'
          )
          .order('last_checked', { nullsFirst: true })
          .limit(10);
      const { data: rows } = await query.throwOnError();
      let failures = 0;
      for (const row of rows ?? []) {
        try {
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
            )
              throw Error('Review refund');
            await db
              .rpc('record_refund', {
                ref: row.id,
                provider_ref: refund.id,
                processed: refund.status === 'processed'
              })
              .throwOnError();
          } else if (row.status === 'pending' || row.status === 'expired') {
            const link = row.provider_link
              ? await razor('payment_links/' + row.provider_link)
              : (await razor('payment_links?reference_id=' + row.id)).payment_links?.find(
                  (l: { reference_id: string }) => l.reference_id === row.id
                );
            if (!link) {
              if (!reference && new Date(row.expires_at).getTime() <= Date.now()) {
                await db
                  .from('payment_orders')
                  .update({ status: 'expired' })
                  .eq('id', row.id)
                  .eq('status', 'pending')
                  .throwOnError();
                continue;
              }
              throw Error('Link unavailable');
            }
            if (
              link.reference_id !== row.id ||
              link.currency !== 'INR' ||
              link.amount !== row.amount_paise
            )
              throw Error('Link mismatch');
            if (!row.provider_link)
              await db
                .from('payment_orders')
                .update({ provider_link: link.id, checkout_url: link.short_url })
                .eq('id', row.id)
                .throwOnError();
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
              )
                throw Error('Capture mismatch');
              await db
                .rpc('capture_checkout', {
                  ref: row.id,
                  link: link.id,
                  payment: pid,
                  amount: payment.amount,
                  charges: payment.fee ?? null
                })
                .throwOnError();
            } else if (reference) throw Error('Retry webhook');
            else if (['cancelled', 'expired'].includes(link.status))
              await db
                .from('payment_orders')
                .update({ status: 'expired' })
                .eq('id', row.id)
                .eq('status', 'pending')
                .throwOnError();
          }
        } catch {
          failures++;
        }
      }
      return reply({ failures }, failures ? 503 : 200);
    }
    const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return reply({}, 401);
    const {
      data: { user },
      error
    } = await db.auth.getUser(token);
    if (error || !user) return reply({}, 401);
    const access = createClient(required('SUPABASE_URL'), required('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: 'Bearer ' + token } },
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: active } = await access.rpc('account_active');
    if (active !== true) return reply({}, 403);
    const input = JSON.parse(raw);
    const { data: order } = await db
      .rpc('reserve_checkout', {
        actor: user.id,
        shop: input.shop_id,
        service: input.service_id ?? null,
        barber: input.barber_id ?? null,
        expected: input.expected_fee_paise ?? null,
        settlement: input.settlement_paise ?? null
      })
      .throwOnError();
    if (order.ticket) return reply({ ticket: order.ticket });
    if (order.checkout_url) return reply({ url: order.checkout_url });
    const link = await razor('payment_links', {
      amount: order.amount_paise,
      currency: 'INR',
      reference_id: order.id,
      accept_partial: false,
      description: order.service_id ? 'QuickCut convenience fee' : 'QuickCut walk-in settlement',
      expire_by: Math.floor(Date.parse(order.expires_at) / 1000)
    });
    if (!link.id || !link.short_url?.startsWith('https://')) throw Error('Invalid payment link');
    await db
      .from('payment_orders')
      .update({ provider_link: link.id, checkout_url: link.short_url })
      .eq('id', order.id)
      .throwOnError();
    return reply({ url: link.short_url });
  } catch {
    return reply({ error: 'Checkout unavailable. Refresh and retry.' }, 503);
  }
});
