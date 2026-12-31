import { getSupabaseClient, resolveRawProcessEnv } from '@quickcut/shared';
import { googleWeb } from '../../../dashboard-shared/googleWeb';

let google: ReturnType<typeof googleWeb> | undefined;
export function ownerGoogle() {
  const env = resolveRawProcessEnv();
  return (google ??= googleWeb(
    env.VITE_SUPABASE_URL || '',
    env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || '',
    'owner'
  ));
}

export async function finishGoogleOwner() {
  const session = await ownerGoogle().check();
  if (!session) throw new Error('No owner session');
  const { error } = await getSupabaseClient().auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token
  });
  // Transfer the verified session to the existing owner dashboard storage.
  window.sessionStorage.removeItem('trimmly-google-owner');
  if (error) throw error;
}
