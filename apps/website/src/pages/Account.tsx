import { useEffect, useState } from 'react';
import type { googleWeb } from '../../../dashboard-shared/googleWeb';

type Login = ReturnType<typeof googleWeb>;
export function Account() {
  const [login, setLogin] = useState<Login>();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    async function load() {
      if (!__SITE__.url || !__SITE__.key) throw new Error();
      const { googleWeb } = await import('../../../dashboard-shared/googleWeb');
      const auth = googleWeb(__SITE__.url, __SITE__.key, 'customer');
      if (active) setLogin(auth);
      const session = await auth.check();
      if (active) setEmail(session?.user.email || '');
    }
    load()
      .catch(() => {
        if (active)
          setError('We couldn’t confirm an active customer account. Try again or contact support.');
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function handleClick() {
    if (!login || busy) return;
    setBusy(true);
    setError('');
    try {
      if (!email) {
        await login.start();
        return;
      }
      await login.signOut();
      setEmail('');
    } catch {
      setError(
        email ? 'Could not sign out. Please retry.' : 'Google sign-in is unavailable. Please retry.'
      );
    }
    setBusy(false);
  }
  return (
    <section className="wrap narrow section account">
      <h2>{email ? 'You’re signed in' : 'Sign in with Google'}</h2>
      {error && <p role="alert">{error}</p>}
      {email ? (
        <>
          <p>{email}</p>
          <p>Use the Trimmly app to manage your bookings and queue.</p>
        </>
      ) : (
        <p>
          New to Trimmly? Continuing creates a customer account. Review our{' '}
          <a className="under" href="/terms">
            Terms of Service
          </a>{' '}
          and{' '}
          <a className="under" href="/privacy-policy">
            Privacy Policy
          </a>
          .
        </p>
      )}
      <button className="btn" disabled={busy || !login} onClick={handleClick}>
        {busy ? 'Please wait…' : email ? 'Sign out' : 'Continue with Google'}
      </button>
      <p>
        <a href="/contact" className="under">
          Contact support
        </a>
      </p>
    </section>
  );
}
