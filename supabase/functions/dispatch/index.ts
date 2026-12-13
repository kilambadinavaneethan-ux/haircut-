import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

Deno.serve(async req => {
  const key = Deno.env.get('QUICKCUT_JOB_SECRET');
  if (req.method !== 'POST' || !key || req.headers.get('x-quickcut-job') !== key)
    return new Response(null, { status: 401 });
  const db = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );
  const { data, error } = await db.rpc('claim_push');
  if (error) return new Response(null, { status: 503 });
  let failures = 0;
  for (const task of data ?? []) {
    try {
      const response = await fetch(
        'https://exp.host/--/api/v2/push/' + (task.ticket ? 'getReceipts' : 'send'),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(Deno.env.get('EXPO_ACCESS_TOKEN')
              ? { Authorization: 'Bearer ' + Deno.env.get('EXPO_ACCESS_TOKEN') }
              : {})
          },
          body: JSON.stringify(
            task.ticket
              ? { ids: [task.ticket] }
              : {
                  to: task.token,
                  title: 'QuickCut',
                  body: 'Open QuickCut to check your latest queue or payment update.',
                  channelId: 'quickcut-queue',
                  data: { screen: 'queue' }
                }
          ),
          signal: AbortSignal.timeout(5000)
        }
      );
      if (!response.ok) throw Error();
      const result = (await response.json()).data;
      const receipt = task.ticket ? result[task.ticket] : result;
      if (receipt?.details?.error === 'DeviceNotRegistered') {
        await db.from('device_push_tokens').delete().eq('token', task.token).throwOnError();
        continue;
      }
      const done = receipt?.status === 'ok';
      if (!done) failures++;
      await db
        .from('notification_logs')
        .update({
          ticket: task.ticket ?? receipt?.id ?? null,
          retry_at:
            done && task.ticket
              ? null
              : new Date(Date.now() + (done ? 900000 : 30000 * 2 ** task.attempts)).toISOString()
        })
        .eq('id', task.id)
        .throwOnError();
    } catch {
      failures++;
    }
  }
  return Response.json({ failures });
});
