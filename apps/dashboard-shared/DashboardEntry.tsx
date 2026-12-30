import React, { useEffect, useState } from 'react';
import {
  APP_NAMES,
  getSupabaseClient,
  normalizeAdminSubrole,
  validateConfirmPassword,
  validatePassword
} from '@quickcut/shared';

type Dashboard = 'owner' | 'admin';
// Read the implicit callback before Supabase consumes its hash. Keep tokens out of React state.
const fragment = new URLSearchParams(window.location.hash.slice(1));
const recoveryLink = fragment.get('type') === 'recovery' && fragment.has('access_token');
const path = window.location.pathname.replace(/\/$/, '');

export function DashboardEntry({ role, children }: { role: Dashboard; children: React.ReactNode }) {
  if (path === '/reset-password' || recoveryLink || path === '/auth/callback') {
    return <Callback role={role} recovery={path === '/reset-password' || recoveryLink} />;
  }
  return children;
}

function Callback({ role, recovery }: { role: Dashboard; recovery: boolean }) {
  const [stage, setStage] = useState<'checking' | 'ready' | 'invalid' | 'done'>('checking');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    async function check() {
      if (recovery && !recoveryLink) throw Error();
      if (!recovery && (!fragment.has('access_token') || fragment.has('error'))) throw Error();
      const client = getSupabaseClient();
      const {
        data: { session }
      } = await client.auth.getSession();
      if (!session || session.access_token !== fragment.get('access_token')) throw Error();
      const {
        data: { user }
      } = await client.auth.getUser();
      if (!user || user.id !== session.user.id) throw Error();
      const { data, error } = await client.from('profiles').select('*').eq('id', user.id).single();
      const profile = data as {
        role?: string;
        admin_scope?: string;
        account_state?: string;
      } | null;
      if (!active) return;
      if (
        error ||
        profile?.role !== role ||
        (profile.account_state ?? 'active') !== 'active' ||
        (role === 'admin' && !normalizeAdminSubrole(profile.admin_scope))
      ) {
        await client.auth.signOut({ scope: 'local' });
        throw Error();
      }
      if (recovery) setStage('ready');
      else window.location.replace('/');
    }
    check()
      .catch(() => {
        if (active) setStage('invalid');
      })
      .finally(() => {
        if (active) window.history.replaceState(null, '', window.location.pathname);
      });
    return () => {
      active = false;
    };
  }, [role, recovery]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || stage !== 'ready') return;
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get('password') || '');
    const validation =
      validatePassword(password) ||
      validateConfirmPassword(password, String(fields.get('repeat') || ''));
    if (validation) return setError(validation);
    setBusy(true);
    setError('');
    try {
      const client = getSupabaseClient();
      const { error } = await client.auth.updateUser({ password });
      if (error) throw error;
      setStage('done');
      await client.auth.signOut({ scope: 'local' });
    } catch {
      setError(
        'Unable to finish this request. Check your connection or request another reset link.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main
      style={{
        minHeight: '100vh',
        background: '#3B2119',
        padding: 16,
        display: 'grid',
        placeItems: 'center'
      }}
    >
      <section
        style={{
          maxWidth: 420,
          width: '100%',
          background: '#FAF8F5',
          color: '#3B2119',
          padding: 24,
          borderRadius: 18
        }}
      >
        <strong>{APP_NAMES[role]}</strong>
        <h1 style={{ fontSize: 24, marginBlock: 16 }}>
          {recovery ? 'Reset password' : 'Confirm email'}
        </h1>
        <div role="status" style={{ marginBottom: 16 }}>
          {stage === 'checking' && 'Checking your link…'}
          {stage === 'invalid' &&
            'This link is invalid, expired or for a different account. Request a new link from the correct dashboard.'}
          {stage === 'done' && 'Your password has been changed.'}
        </div>
        {stage === 'ready' && (
          <form onSubmit={submit} style={{ display: 'grid', gap: 16, marginBottom: 18 }}>
            {['password', 'repeat'].map(key => (
              <label key={key}>
                {key === 'password' ? 'New password' : 'Confirm new password'}
                <input
                  required
                  name={key}
                  type="password"
                  autoComplete="new-password"
                  style={{
                    display: 'block',
                    width: '100%',
                    padding: 12,
                    marginTop: 6,
                    borderRadius: 8,
                    border: '1px solid #76615C',
                    color: '#3B2119',
                    background: '#FFF'
                  }}
                />
              </label>
            ))}
            {error && <p role="alert">{error}</p>}
            <button
              disabled={busy}
              style={{ background: '#E8BC67', color: '#3B2119', padding: 14, borderRadius: 8 }}
            >
              {busy ? 'Saving…' : 'Save password'}
            </button>
          </form>
        )}
        <a href="/" style={{ color: 'inherit', textDecoration: 'underline' }}>
          Back to sign in
        </a>
      </section>
    </main>
  );
}
