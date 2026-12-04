import { Profile, UserRole, getSupabaseClient } from '@quickcut/shared';
import { AdminUser } from '../constants/admin';

interface RpcIsAdminClient {
  rpc: (fn: string) => Promise<{ data: unknown; error: { message?: string } | null }>;
}

/**
 * Server-only admin authorization check against both profiles.role and is_admin() RPC.
 */
export async function checkServerIsAdmin(
  userId: string
): Promise<{ authorized: boolean; name: string; role: UserRole }> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcIsAdminClient;

  const [profileRes, rpcRes] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    rpcClient.rpc('is_admin')
  ]);

  const profile = profileRes.data as unknown as Profile | null;
  const role = (profile?.role || 'customer') as UserRole;
  const authorized = role === 'admin' || rpcRes.data === true;
  const name = profile?.full_name?.trim() || 'Super Admin';

  return { authorized, name, role };
}

export async function getVerifiedAdminSession(): Promise<AdminUser | null> {
  const supabase = getSupabaseClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) return null;

  const check = await checkServerIsAdmin(user.id);
  if (!check.authorized) {
    await supabase.auth.signOut();
    return null;
  }

  return {
    id: user.id,
    email: user.email || '',
    name: check.name,
    role: check.role
  };
}

export async function signInVerifiedAdmin(email: string, password: string): Promise<AdminUser> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password
  });

  if (error) throw error;
  if (!data.user) {
    throw new Error('Could not complete sign in.');
  }

  const check = await checkServerIsAdmin(data.user.id);
  if (!check.authorized) {
    await supabase.auth.signOut();
    throw new Error('This account is not an administrator');
  }

  return {
    id: data.user.id,
    email: data.user.email || '',
    name: check.name,
    role: check.role
  };
}

export async function signOutAdmin(): Promise<void> {
  const supabase = getSupabaseClient();
  await supabase.auth.signOut();
}
