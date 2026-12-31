import { createClient } from '@supabase/supabase-js';

type Audience = 'owner' | 'customer';

export function activeGoogleProfile(
  profile: { role: string; account_state: string | null } | null,
  audience: Audience
) {
  return profile?.role === audience && profile.account_state === 'active';
}

export function googleWeb(url: string, key: string, audience: Audience) {
  const path = audience === 'owner' ? '/auth/callback' : '/account';
  const client = createClient(url, key, {
    auth: {
      flowType: 'pkce',
      detectSessionInUrl: false,
      storage: window.sessionStorage,
      storageKey: 'trimmly-google-' + audience,
      autoRefreshToken: false
    }
  });
  async function start() {
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin + path,
        skipBrowserRedirect: true,
        queryParams: { prompt: 'select_account' }
      }
    });
    if (error || !data.url) throw new Error('Unable to start Google sign-in.');
    window.location.assign(data.url);
  }
  async function check() {
    const params = new URLSearchParams(window.location.search);
    const callback = params.has('code') || params.has('error');
    if (callback) {
      window.history.replaceState(null, '', path);
      const code = params.get('code');
      if (!code || params.has('error')) throw new Error('Google sign-in cancelled.');
      const { error } = await client.auth.exchangeCodeForSession(code);
      if (error) throw error;
    }
    const {
      data: { session },
      error
    } = await client.auth.getSession();
    if (error) throw error;
    if (!session) return null;
    const profile = await client
      .from('profiles')
      .select('role,account_state')
      .eq('id', session.user.id)
      .single();
    if (profile.error || !activeGoogleProfile(profile.data, audience)) {
      await client.auth.signOut({ scope: 'local' });
      throw new Error('Active account required.');
    }
    return session;
  }
  return {
    start,
    check,
    signOut: async () => {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
    }
  };
}
