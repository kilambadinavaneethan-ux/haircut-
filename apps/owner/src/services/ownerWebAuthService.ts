import { getSupabaseClient, normalizeIndianMobile, withAuthTimeout } from '@quickcut/shared';

export interface OwnerSessionUser {
  id: string;
  email: string;
}

export interface SignUpOwnerWebResult {
  signedIn: boolean;
  alreadyExists: boolean;
  needsEmailConfirmation: boolean;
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
  const { data, error } = await withAuthTimeout(
    supabase.auth.signInWithPassword({ email: email.trim(), password })
  );
  if (error) throw error;
  return Boolean(data.user);
}

export async function signUpOwnerAccount(params: {
  email: string;
  password: string;
  fullName: string;
  phone: string | null;
}): Promise<SignUpOwnerWebResult> {
  const supabase = getSupabaseClient();
  const normalizedPhone = params.phone?.trim() ? normalizeIndianMobile(params.phone) : null;
  const { data, error } = await withAuthTimeout(
    supabase.auth.signUp({
      email: params.email.trim(),
      password: params.password,
      options: {
        data: {
          full_name: params.fullName.trim(),
          phone: normalizedPhone,
          role: 'owner'
        }
      }
    })
  );

  if (error) throw error;

  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return { signedIn: false, alreadyExists: true, needsEmailConfirmation: false };
  }

  return {
    signedIn: Boolean(data.session?.user),
    alreadyExists: false,
    needsEmailConfirmation: Boolean(data.user && !data.session?.user)
  };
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
