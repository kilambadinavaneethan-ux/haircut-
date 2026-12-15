import {
  type AdminProvisionScope,
  Profile,
  UserRole,
  getSupabaseClient,
  provisionAdminAccountWithAuthorizer,
  withAuthTimeout
} from '@quickcut/shared';
import { AdminUser } from '../constants/admin';

interface RpcIsAdminClient {
  rpc: (fn: string) => Promise<{ data: unknown; error: { message?: string } | null }>;
}

/**
 * Server-only admin authorization check against both profiles.role and is_admin() RPC.
 */
export async function checkServerIsAdmin(
  userId: string
): Promise<{ authorized: boolean; confirmedNonAdmin: boolean; name: string; role: UserRole }> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcIsAdminClient;

  const [profileRes, rpcRes] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    rpcClient.rpc('is_admin')
  ]);

  const profile = profileRes.data as unknown as Profile | null;
  const role = (profile?.role || 'customer') as UserRole;
  const authorized = role === 'admin' || rpcRes.data === true;
  const confirmedNonAdmin = !authorized && !profileRes.error && !rpcRes.error;
  const name = profile?.full_name?.trim() || 'Super Admin';

  return { authorized, confirmedNonAdmin, name, role };
}

export async function getVerifiedAdminSession(): Promise<AdminUser | null> {
  const supabase = getSupabaseClient();
  const {
    data: { session }
  } = await supabase.auth.getSession();

  let user = session?.user ?? null;
  if (!user) {
    const { data } = await supabase.auth.getUser();
    user = data.user ?? null;
  }

  if (!user) return null;

  const check = await checkServerIsAdmin(user.id);
  if (!check.authorized) {
    if (check.confirmedNonAdmin) {
      await supabase.auth.signOut();
    }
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
  const { data, error } = await withAuthTimeout(
    supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    })
  );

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

export async function signUpVerifiedAdmin(params: {
  fullName: string;
  email: string;
  password: string;
  phone?: string | null;
  scope?: AdminProvisionScope;
  authorizerEmail: string;
  authorizerPassword: string;
}): Promise<{ adminUser: AdminUser | null; pendingEmailConfirmation: boolean }> {
  const result = await provisionAdminAccountWithAuthorizer({
    newFullName: params.fullName,
    newEmail: params.email,
    newPassword: params.password,
    newPhone: params.phone,
    newScope: params.scope ?? 'super_admin',
    authorizerEmail: params.authorizerEmail,
    authorizerPassword: params.authorizerPassword,
    targetClient: getSupabaseClient()
  });

  if (!result.user) {
    return {
      adminUser: null,
      pendingEmailConfirmation: result.pendingEmailConfirmation
    };
  }

  return {
    adminUser: {
      id: result.user.id,
      email: result.user.email || params.email.trim(),
      name: result.profile?.full_name || params.fullName.trim(),
      role: 'admin'
    },
    pendingEmailConfirmation: false
  };
}

export async function signOutAdmin(): Promise<void> {
  const supabase = getSupabaseClient();
  await supabase.auth.signOut();
}
