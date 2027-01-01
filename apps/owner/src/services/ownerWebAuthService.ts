import { getSupabaseClient, withAuthTimeout } from '@quickcut/shared';

export interface OwnerSessionUser {
  id: string;
  email: string;
}

export async function getCurrentOwnerSession(): Promise<OwnerSessionUser | null> {
  const supabase = getSupabaseClient();
  const {
    data: { session }
  } = await supabase.auth.getSession();

  if (!session?.user) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('role, account_state')
    .eq('id', session.user.id)
    .single();
  const profile = data as { role: string; account_state: string | null } | null;
  if (
    error ||
    !profile ||
    profile.role !== 'owner' ||
    (profile.account_state ?? 'active') !== 'active'
  ) {
    return null;
  }
  return { id: session.user.id, email: session.user.email || '' };
}

export function subscribeToOwnerAuth(
  onUserChange: (user: OwnerSessionUser | null) => void
): () => void {
  // Never start data queries inside the auth callback or accept a user from another dashboard.
  let revision = 0;
  const { data: authListener } = getSupabaseClient().auth.onAuthStateChange((event, session) => {
    if (event === 'TOKEN_REFRESHED') return;
    const request = ++revision;
    if (!session?.user) return onUserChange(null);
    setTimeout(async () => {
      if (request !== revision) return;
      const owner = await getCurrentOwnerSession().catch(() => null);
      if (request === revision) onUserChange(owner);
    }, 0);
  });
  return () => {
    revision++;
    authListener.subscription.unsubscribe();
  };
}

export async function signInOwnerWithPassword(email: string, password: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  const { data, error } = await withAuthTimeout(
    supabase.auth.signInWithPassword({ email: email.trim(), password })
  );
  if (error) throw error;
  if (!data.user || !(await getCurrentOwnerSession())) {
    await supabase.auth.signOut({ scope: 'local' });
    throw new Error('An active salon owner account is required.');
  }
  return true;
}

export async function sendOwnerPasswordReset(email: string, redirectTo: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw error;
}

export async function signOutOwner(): Promise<void> {
  const supabase = getSupabaseClient();
  await supabase.auth.signOut();
}
