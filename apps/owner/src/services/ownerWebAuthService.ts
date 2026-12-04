import { getSupabaseClient } from '@quickcut/shared';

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
  return {
    id: session.user.id,
    email: session.user.email || ''
  };
}

export function subscribeToOwnerAuth(
  onUserChange: (user: OwnerSessionUser | null) => void
): () => void {
  const supabase = getSupabaseClient();
  const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
    if (session?.user) {
      onUserChange({
        id: session.user.id,
        email: session.user.email || ''
      });
    } else {
      onUserChange(null);
    }
  });

  return () => {
    authListener.subscription.unsubscribe();
  };
}

export async function signInOwnerWithPassword(email: string, password: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return Boolean(data.user);
}

export async function signUpOwnerAccount(params: {
  email: string;
  password: string;
  fullName: string;
  phone: string | null;
}): Promise<boolean> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email: params.email,
    password: params.password,
    options: {
      data: {
        full_name: params.fullName,
        phone: params.phone,
        role: 'owner'
      }
    }
  });

  if (error) throw error;
  return Boolean(data.user);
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
