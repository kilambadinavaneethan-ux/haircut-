import type { SupabaseClient } from '@supabase/supabase-js';

export class AdminVerificationError extends Error {}

// The web gate complements, and cannot replace, server-side authorization.
export async function verifyAdminSession(
  auth: SupabaseClient['auth'],
  expectedUser: string,
  production: boolean,
  code = ''
): Promise<void> {
  const denied = new AdminVerificationError('Session verification failed. Please sign in again.');
  const identity = await auth.getUser();
  if (identity.error || identity.data.user?.id !== expectedUser) throw denied;
  const factors = (identity.data.user.factors ?? []).filter(f => f.status === 'verified');
  const assurance = await auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance.error || !assurance.data.currentLevel) throw denied;
  if (assurance.data.currentLevel === 'aal2') return;

  const factor = factors.find(f => f.factor_type === 'totp');
  if (!factor) {
    if (production || factors.length || assurance.data.nextLevel === 'aal2' || code)
      throw new AdminVerificationError(
        'A verified authenticator app is required. Contact your administrator.'
      );
    return;
  }
  if (!/^\d{6}$/.test(code))
    throw new AdminVerificationError('Enter the six-digit code from your authenticator app.');

  const verified = await auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  if (verified.error)
    throw new AdminVerificationError('Verification failed. Try a fresh authenticator code.');
  const upgraded = await auth.mfa.getAuthenticatorAssuranceLevel();
  if (upgraded.error || upgraded.data.currentLevel !== 'aal2') throw denied;
  const current = await auth.getUser();
  if (current.error || current.data.user?.id !== expectedUser) throw denied;
}
