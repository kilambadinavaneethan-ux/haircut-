import { adminSetUserRole, createIsolatedAuthClient, Profile } from '@quickcut/shared';
import { logAdminAction } from '../utils/adminAudit';

export async function updateWebUserRole(params: {
  adminId: string;
  profile: Profile;
  newRole: Profile['role'];
}): Promise<Profile> {
  const result = await adminSetUserRole(params.profile.id, params.newRole);
  if (!result.success) throw new Error(result.message || 'Role update failed.');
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
  const { data, error } = await createIsolatedAuthClient().auth.signUp({
    email: params.email,
    password: params.password,
    options: {
      data: {
        full_name: params.name,
        phone: params.phone,
        role: 'customer'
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

  const result = await adminSetUserRole(newId, params.role);
  if (!result.success)
    throw new Error(result.message || 'Signup completed but role assignment failed.');
  await logAdminAction(params.adminId, 'ACCOUNT_PROVISIONED_BY_ADMIN', 'profiles', newId, {
    user_name: params.name,
    email: params.email,
    role: params.role
  });

  return newProfile;
}
