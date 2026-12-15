import { getSupabaseClient, withAuthTimeout } from '@quickcut/shared';

export interface StaffSessionUser {
  id: string;
  email: string;
}

export async function getStaffSessionUser(): Promise<StaffSessionUser | null> {
  const supabase = getSupabaseClient();
  const {
    data: { session }
  } = await supabase.auth.getSession();
  if (!session?.user) return null;
  return { id: session.user.id, email: session.user.email || '' };
}

export function subscribeToStaffAuthChanges(
  onUserChange: (user: StaffSessionUser | null) => void
): () => void {
  const supabase = getSupabaseClient();
  const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
    if (session?.user) {
      onUserChange({ id: session.user.id, email: session.user.email || '' });
    } else {
      onUserChange(null);
    }
  });
  return () => {
    authListener.subscription.unsubscribe();
  };
}

export async function signInStaffWithPassword(
  email: string,
  password: string
): Promise<StaffSessionUser> {
  const supabase = getSupabaseClient();
  const { data, error } = await withAuthTimeout(
    supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    })
  );

  if (error) throw error;
  if (!data.user) {
    throw new Error('Login failed');
  }

  return { id: data.user.id, email: data.user.email || '' };
}

export async function signOutStaffSession(): Promise<void> {
  const supabase = getSupabaseClient();
  await supabase.auth.signOut();
}
