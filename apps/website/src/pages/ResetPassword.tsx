import { useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  validatePassword,
  validateConfirmPassword,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_LENGTH
} from '../../../../packages/shared/src/utils/validation';

async function openRecovery(callback: URLSearchParams) {
  const access_token = callback.get('access_token');
  const refresh_token = callback.get('refresh_token');
  callback.delete('access_token');
  callback.delete('refresh_token');
  if (
    callback.get('type') !== 'recovery' ||
    callback.has('error') ||
    !access_token ||
    !refresh_token
  )
    throw Error();
  // Never use or replace the visitor's existing Google sign-in session.
  const { auth } = createClient(__SITE__.url, __SITE__.key, {
    auth: {
      persistSession: false,
      detectSessionInUrl: false,
      autoRefreshToken: false,
      storageKey: 'trimmly-recovery'
    }
  });
  const session = await auth.setSession({ access_token, refresh_token });
  if (session.error || !session.data.session) throw Error();
  const { data, error } = await auth.getUser();
  if (error || !data.user.email) throw Error();
  return { auth, email: data.user.email };
}

export function ResetPassword({ callback }: { callback: URLSearchParams }) {
  const [account, setAccount] = useState<Awaited<ReturnType<typeof openRecovery>>>();
  const [stage, setStage] = useState<'checking' | 'invalid' | 'ready' | 'saving' | 'done'>(
    'checking'
  );
  const [error, setError] = useState('');
  useEffect(() => {
    openRecovery(callback)
      .then(result => {
        setAccount(result);
        setStage('ready');
      })
      .catch(() => setStage('invalid'));
  }, [callback]);

  return (
    <main className="wrap narrow section account">
      <a href="/">Trimmly</a>
      <h1 style={{ fontSize: 'clamp(32px, 6vw, 52px)' }}>
        {stage === 'done' ? 'Password updated' : 'Reset your password'}
      </h1>
      <div role="status">
        {stage === 'checking' && 'Checking your link…'}
        {stage === 'invalid' &&
          'We couldn’t verify this link. Request a new link from Trimmly and use the most recent email.'}
        {stage === 'done' && 'Return to Trimmly and sign in with your new password.'}
      </div>
      {account && (
        <form
          onSubmit={async event => {
            event.preventDefault();
            if (stage !== 'ready') return;
            const fields = new FormData(event.currentTarget);
            const password = String(fields.get('password') || '');
            const problem =
              validatePassword(password) ||
              validateConfirmPassword(password, String(fields.get('repeat') || ''));
            if (problem) return setError(problem);
            setError('');
            setStage('saving');
            try {
              const result = await account.auth.updateUser({ password });
              if (result.error) throw result.error;
            } catch {
              setError(
                'Couldn’t save your password. Try a different password or request a new reset link.'
              );
              setStage('ready');
              return;
            }
            setAccount(undefined);
            setStage('done');
            await account.auth.signOut({ scope: 'local' }).catch(() => {});
          }}
        >
          <p>
            Choose a new password for <strong>{account.email}</strong>. Use {PASSWORD_MIN_LENGTH}–
            {PASSWORD_MAX_LENGTH} characters.
          </p>
          <label>
            New password
            <input name="password" type="password" autoComplete="new-password" required />
          </label>
          <label>
            Confirm new password
            <input name="repeat" type="password" autoComplete="new-password" required />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="btn" disabled={stage !== 'ready'}>
            {stage === 'saving' ? 'Saving…' : 'Save new password'}
          </button>
        </form>
      )}
    </main>
  );
}
