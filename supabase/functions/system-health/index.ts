import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, apikey, content-type, x-client-info, x-cron-secret'
};

const reply = (data: unknown, status = 200) => Response.json(data, { status, headers: cors });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST' && req.method !== 'GET') {
    return reply({ success: false, error: 'METHOD_NOT_ALLOWED' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();
  const cronSecret = Deno.env.get('HEALTH_CRON_SECRET')?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return reply({ success: false, error: 'MISCONFIGURED' }, 500);
  }

  const providedCron = req.headers.get('x-cron-secret')?.trim();
  const authHeader = req.headers.get('authorization')?.trim();
  const isCron = Boolean(cronSecret && providedCron && providedCron === cronSecret);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  if (!isCron) {
    if (!authHeader?.startsWith('Bearer ')) {
      return reply({ success: false, error: 'UNAUTHENTICATED' }, 401);
    }
    const jwt = authHeader.slice(7);
    const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
    if (userErr || !userData?.user) {
      return reply({ success: false, error: 'UNAUTHENTICATED' }, 401);
    }
    const { data: prof } = await admin
      .from('profiles')
      .select('role, account_state')
      .eq('id', userData.user.id)
      .single();
    if (!prof || prof.role !== 'admin' || prof.account_state !== 'active') {
      return reply({ success: false, error: 'FORBIDDEN' }, 403);
    }
  }

  const startedAt = Date.now();
  try {
    // Lightweight read-only probe of DB + Auth + Storage metadata (no SQL/secrets exposed)
    const [{ error: dbErr }, { error: storageErr }] = await Promise.all([
      admin.from('platform_settings').select('id').eq('id', 1).maybeSingle(),
      admin.storage.listBuckets()
    ]);

    const { data: rpcResult, error: rpcErr } = await admin.rpc('run_internal_health_check', {
      p_trigger_type: isCron ? 'cron' : 'edge_function'
    });

    const durationMs = Date.now() - startedAt;
    const healthy = !dbErr && !storageErr && !rpcErr;

    return reply({
      success: healthy,
      edge_runtime: 'healthy',
      database_reachable: !dbErr,
      storage_reachable: !storageErr,
      duration_ms: durationMs,
      check: rpcResult ?? null,
      checked_at: new Date().toISOString()
    });
  } catch {
    return reply(
      {
        success: false,
        edge_runtime: 'degraded',
        duration_ms: Date.now() - startedAt,
        error: 'PROBE_FAILED'
      },
      503
    );
  }
});
