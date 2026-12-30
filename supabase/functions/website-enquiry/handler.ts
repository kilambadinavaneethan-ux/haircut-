type Env = (name: string) => string | undefined;
const keys = new Set([
  'name',
  'category',
  'contactMethod',
  'contact',
  'message',
  'salonName',
  'turnstileToken',
  'website',
  'consent'
]);
const categories = ['general', 'booking', 'payment', 'refund', 'privacy', 'partnership'];
const maxBytes = 16384;
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

function allowed(env: Env, origin: string, url: string) {
  if (
    !origin ||
    !env('WEBSITE_ALLOWED_ORIGINS')
      ?.split(',')
      .map(o => o.trim())
      .includes(origin)
  )
    return false;
  const source = new URL(origin);
  if (source.origin !== origin) return false;
  switch (env('APP_ENV')) {
    case 'production':
      return url === 'https://wdmnmkhtavqgfgcnxpdd.supabase.co' && origin === 'https://trimmly.in';
    case 'staging':
      return (
        url === 'https://xqkpasezsdcjezwojpbc.supabase.co' &&
        origin !== 'https://trimmly.in' &&
        source.protocol === 'https:'
      );
    case 'development':
      return (
        /^http:\/\/(localhost|127\.0\.0\.1|kong)(:\d+)?$/.test(url) &&
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
      );
    default:
      return false;
  }
}

function clean(value: unknown, min: number, max: number, multiline = false) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(text) || (!multiline && /[\r\n\t]/.test(text)))
    return '';
  return text.length >= min && text.length <= max ? text : '';
}

function validate(data: Record<string, unknown>) {
  if (
    !data ||
    typeof data !== 'object' ||
    Object.keys(data).some(k => !keys.has(k)) ||
    data.consent !== true ||
    (data.website !== undefined && data.website !== '')
  )
    return;
  const category = clean(data.category, 1, 20);
  const name = clean(data.name, 2, 80);
  const message = clean(data.message, 10, 2000, true);
  const token = clean(data.turnstileToken, 1, 2048);
  const salon = clean(data.salonName, 2, 120);
  const method = data.contactMethod;
  let contact = clean(data.contact, 1, 254);
  if (!categories.includes(category) || !name || !message || !token || !contact) return;
  if (category === 'partnership' ? !salon : data.salonName !== undefined && data.salonName !== '')
    return;
  if (method === 'email') {
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(contact)) return;
  } else if (method === 'phone') {
    contact = contact.replace(/[ ()-]/g, '');
    if (!/^\+?\d{8,15}$/.test(contact)) return;
  } else return;
  return {
    token,
    row: {
      p_name: name,
      p_contact_method: method,
      p_contact: contact,
      p_category: category,
      p_message: message,
      p_salon_name: salon || null,
      p_consent: true
    }
  };
}

async function fingerprint(secret: string, token: string) {
  const encode = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encode.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const result = await crypto.subtle.sign('HMAC', key, encode.encode(token));
  return Array.from(new Uint8Array(result), n => n.toString(16).padStart(2, '0')).join('');
}

export async function handleEnquiry(request: Request, env: Env, send: typeof fetch = fetch) {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    'Access-Control-Allow-Headers': 'content-type, apikey',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  });
  const fail = (status: number, error: string) =>
    Response.json({ accepted: false, error }, { status, headers });
  const origin = request.headers.get('origin') ?? '';
  const url = env('SUPABASE_URL')?.replace(/\/$/, '') ?? '';
  try {
    if (!allowed(env, origin, url)) return fail(403, 'forbidden');
  } catch {
    return fail(403, 'forbidden');
  }
  headers.set('Access-Control-Allow-Origin', origin);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return fail(405, 'method_not_allowed');
  const secret = env('WEBSITE_TURNSTILE_SECRET');
  const salt = env('WEBSITE_RATE_LIMIT_SECRET');
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (env('WEBSITE_ENQUIRIES_ENABLED') !== 'true' || !secret || !salt || salt.length < 32 || !key)
    return fail(503, 'unavailable');
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? ''))
    return fail(415, 'unsupported_media_type');
  if (Number(request.headers.get('content-length')) > maxBytes) return fail(413, 'too_large');
  let input;
  try {
    const reader = request.body?.getReader();
    if (!reader) return fail(400, 'invalid_request');
    let bytes = 0,
      raw = '';
    const decoder = new TextDecoder('utf-8', { fatal: true });
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        return fail(413, 'too_large');
      }
      raw += decoder.decode(chunk.value, { stream: true });
    }
    input = validate(JSON.parse(raw + decoder.decode()));
  } catch {
    return fail(400, 'invalid_request');
  }
  if (!input) return fail(400, 'invalid_request');

  try {
    const common = { method: 'POST', redirect: 'error' } as const;
    const verification = await send('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      ...common,
      body: new URLSearchParams({ secret, response: input.token }),
      signal: AbortSignal.timeout(6000)
    });
    if (!verification.ok) return fail(503, 'unavailable');
    const check = await verification.json();
    if (
      check?.success !== true ||
      check.action !== 'website_enquiry' ||
      check.hostname !== new URL(origin).hostname
    )
      return fail(403, 'challenge_failed');
    const saved = await send(url + '/rest/v1/rpc/submit_website_enquiry', {
      ...common,
      signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + key },
      body: JSON.stringify({ ...input.row, p_challenge_hash: await fingerprint(salt, input.token) })
    });
    if (!saved.ok) return fail(503, 'unavailable');
    const reference = await saved.json();
    if (reference === null) return fail(429, 'rate_limited');
    if (typeof reference !== 'string' || !uuid.test(reference)) return fail(503, 'unavailable');
    return Response.json({ accepted: true, reference }, { status: 201, headers });
  } catch {
    return fail(503, 'unavailable');
  }
}
