import { adminDeleteUserAccount, Profile, getSupabaseClient } from '@quickcut/shared';
import { logAdminAction } from '../utils/adminAudit';

type RpcClient = {
  rpc: (
    fn: string,
    args: Record<string, unknown>
  ) => Promise<{ error: { message?: string } | null }>;
};

type ProfileTableOps = {
  upsert: (row: Record<string, unknown>) => Promise<{ error: Error | null }>;
  update: (values: Record<string, unknown>) => {
    eq: (col: string, val: string) => Promise<{ error: Error | null }>;
  };
};

export async function updateWebUserRole(params: {
  adminId: string;
  profile: Profile;
  newRole: Profile['role'];
}): Promise<Profile> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcClient;

  const { error: rpcError } = await rpcClient.rpc('admin_set_user_role', {
    p_user_id: params.profile.id,
    p_new_role: params.newRole
  });

  if (rpcError) {
    const profilesTable = supabase.from('profiles') as unknown as ProfileTableOps;
    const { error } = await profilesTable
      .update({
        role: params.newRole,
        updated_at: new Date().toISOString()
      })
      .eq('id', params.profile.id);

    if (error) throw error;
  }

  await logAdminAction(params.adminId, 'PROFILE_ROLE_UPDATED', 'profiles', params.profile.id, {
    user_name: params.profile.full_name,
    previous_role: params.profile.role,
    new_role: params.newRole
  });

  return {
    ...params.profile,
    role: params.newRole,
    updated_at: new Date().toISOString()
  };
}

export async function provisionWebAccount(params: {
  adminId: string;
  role: Profile['role'];
  name: string;
  email: string;
  phone: string | null;
  password: string;
}): Promise<Profile> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email: params.email,
    password: params.password,
    options: {
      data: {
        full_name: params.name,
        phone: params.phone,
        role: params.role
      }
    }
  });

  if (error) throw error;

  const newId = data.user?.id || data.session?.user?.id;
  if (!newId) {
    throw new Error('Could not obtain newly provisioned user ID.');
  }

  const now = new Date().toISOString();
  const newProfile: Profile = {
    id: newId,
    role: params.role,
    full_name: params.name,
    phone: params.phone,
    avatar_url: null,
    created_at: now,
    updated_at: now
  };

  (newProfile as Profile & { email?: string }).email = params.email;

  const profilesTable = supabase.from('profiles') as unknown as ProfileTableOps;
  await profilesTable.upsert(newProfile as unknown as Record<string, unknown>);

  await logAdminAction(params.adminId, 'ACCOUNT_PROVISIONED_BY_ADMIN', 'profiles', newId, {
    user_name: params.name,
    email: params.email,
    role: params.role
  });

  return newProfile;
}

export async function deleteWebUserAccount(userId: string): Promise<void> {
  const res = await adminDeleteUserAccount(userId);
  if (!res.success) {
    throw new Error(res.message || 'Could not delete user account.');
  }
}
