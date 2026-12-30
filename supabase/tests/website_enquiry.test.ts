import test from 'node:test';
import assert from 'node:assert/strict';
import { handleEnquiry } from '../functions/website-enquiry/handler.ts';

const origin = 'http://localhost:4173';
const config: Record<string, string> = {
  APP_ENV: 'development',
  SUPABASE_URL: 'http://localhost:54321',
  WEBSITE_ALLOWED_ORIGINS: origin,
  WEBSITE_ENQUIRIES_ENABLED: 'true',
  WEBSITE_RATE_LIMIT_SECRET: 'x'.repeat(32),
  WEBSITE_TURNSTILE_SECRET: 'mock',
  SUPABASE_SERVICE_ROLE_KEY: 'mock'
};
const fixture = {
  name: 'Sample visitor',
  category: 'booking',
  contactMethod: 'email',
  contact: 'test@example.invalid',
  consent: true,
  website: '',
  message: 'Sample booking enquiry',
  turnstileToken: 'opaque-token'
};
const challenge = { success: true, hostname: 'localhost', action: 'website_enquiry' };
function request(body: unknown, site = origin, method = 'POST') {
  return new Request('http://localhost:54321/functions/v1/website-enquiry', {
    method,
    headers: { origin: site, 'content-type': 'application/json' },
    body: method === 'POST' ? JSON.stringify(body) : undefined
  });
}
function run(req: Request, responses: Response[], vars = config) {
  const calls: Request[] = [];
  const result = handleEnquiry(
    req,
    name => vars[name],
    async (url, init) => {
      calls.push(new Request(url, init));
      return responses.shift()!;
    }
  );
  return { calls, result };
}
test('Only explicitly allowed sites and environments may submit', async () => {
  const ok = await run(request(null, origin, 'OPTIONS'), []).result;
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), origin);
  const bad = await run(request(fixture, 'https://unknown.invalid'), []).result;
  assert.equal(bad.status, 403);
  assert.equal(bad.headers.has('access-control-allow-origin'), false);
  for (const [setting, value, status] of [
    ['APP_ENV', 'production', 403],
    ['APP_ENV', 'staging', 403],
    ['WEBSITE_RATE_LIMIT_SECRET', 'short', 503],
    ['WEBSITE_ENQUIRIES_ENABLED', 'false', 503]
  ] as const) {
    const { calls, result } = run(request(fixture), [], { ...config, [setting]: value });
    assert.equal((await result).status, status);
    assert.equal(calls.length, 0);
  }
});
test('Invalid data never reaches external services', async () => {
  for (const patch of [
    { consent: false },
    { website: 'spam' },
    { category: 'invalid' },
    { contact: 'bad' },
    { category: 'partnership' },
    { message: 'short' },
    { extra: true },
    { turnstileToken: '' },
    { contactMethod: 'phone', contact: '123' },
    { name: 'V' },
    { salonName: 'extra' }
  ]) {
    const { calls, result } = run(request({ ...fixture, ...patch }), []);
    assert.equal((await result).status, 400);
    assert.equal(calls.length, 0);
  }
  assert.equal((await run(request('x'.repeat(17000)), []).result).status, 413);
});
test('Reject invalid Turnstile verification, action or hostname before database access', async () => {
  for (const patch of [{ success: false }, { action: 'wrong' }, { hostname: 'unknown.invalid' }]) {
    const { calls, result } = run(request(fixture), [Response.json({ ...challenge, ...patch })]);
    assert.equal((await result).status, 403);
    assert.equal(calls.length, 1);
  }
});
test('Database refusals, malformed success and rate limits never return success', async () => {
  for (const [reply, status] of [
    [Response.json(null), 429],
    [Response.json('bad-id'), 503],
    [new Response('private database error', { status: 500 }), 503]
  ] as const) {
    const response = await run(request(fixture), [Response.json(challenge), reply]).result;
    assert.equal(response.status, status);
    assert.equal((await response.json()).accepted, false);
  }
});
test('A stored enquiry returns a reference and excludes secrets and raw challenge from the payload', async () => {
  const reference = crypto.randomUUID();
  const { calls, result } = run(
    request({
      ...fixture,
      category: 'partnership',
      salonName: 'Sample salon',
      contactMethod: 'phone',
      contact: '+91 (12345) 67890'
    }),
    [Response.json(challenge), Response.json(reference)]
  );
  const reply = await result;
  assert.equal(reply.status, 201);
  assert.deepEqual(await reply.json(), { accepted: true, reference });
  assert.equal(calls[0].headers.has('Authorization'), false);
  assert.equal(calls[1].url, config.SUPABASE_URL + '/rest/v1/rpc/submit_website_enquiry');
  const row = await calls[1].json();
  assert.equal(row.p_contact, '+911234567890');
  assert.match(row.p_challenge_hash, /^[a-f0-9]{64}$/);
  assert.doesNotMatch(JSON.stringify(row), /opaque-token|mock/);
});
