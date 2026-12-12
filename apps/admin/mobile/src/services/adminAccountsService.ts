import {
  Profile,
  UserRole,
  adminDeleteUserAccount,
  adminSetUserRole,
  createIsolatedAuthClient,
  getSupabaseClient
} from '@quickcut/shared';
import { AccountRoleFilter, PAGE_SIZE, ProvisionedAccountReceipt } from '../constants/admin';

interface TableMutationClient {
  insert: (row: Record<string, unknown>) => Promise<{ error: { message?: string } | null }>;
  update: (values: Record<string, unknown>) => {
    eq: (col: string, val: string) => Promise<{ error: { message?: string } | null }>;
  };
}

export async function fetchAccountsPage(params: {
  roleFilter: AccountRoleFilter;
  search: string;
  offset: number;
}): Promise<Profile[]> {
  const supabase = getSupabaseClient();
  let query = supabase
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: false })
    .range(params.offset, params.offset + PAGE_SIZE - 1);

  if (params.roleFilter !== 'all') {
    query = query.eq('role', params.roleFilter);
  }

  const sanitizedSearch = params.search.trim().replace(/,/g, ' ');
  if (sanitizedSearch.length > 0) {
    query = query.or(`full_name.ilike.%${sanitizedSearch}%,phone.ilike.%${sanitizedSearch}%`);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message || 'Could not load user accounts.');
  }
  return (data as unknown as Profile[]) || [];
}

export async function provisionAccountByAdmin(params: {
  adminId?: string;
  role: UserRole;
  name: string;
  email: string;
  phone: string | null;
  password: string;
}): Promise<{
  ok: boolean;
  error?: string;
  receipt?: ProvisionedAccountReceipt;
}> {
  const supabase = getSupabaseClient();
  const isolatedAuth = createIsolatedAuthClient();

  const { data, error } = await isolatedAuth.auth.signUp({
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

  if (error) {
    return {
      ok: false,
      error: error.message || 'Could not create auth user.'
    };
  }

  const createdUserId = data.user?.id || data.session?.user?.id;
  if (!createdUserId) {
    return { ok: false, error: 'User ID was not returned after signup.' };
  }

  try {
    const profilesTable = supabase.from('profiles') as unknown as TableMutationClient;
    await profilesTable
      .update({
        full_name: params.name,
        phone: params.phone,
        updated_at: new Date().toISOString()
      })
      .eq('id', createdUserId);
  } catch {
    // Trigger sets initial profile row on signup
  }

  if (params.role !== 'customer') {
    const roleRes = await adminSetUserRole(createdUserId, params.role);
    if (!roleRes.success) {
      return {
        ok: false,
        error: roleRes.message || 'Auth account created, but assigning privileged role failed.'
      };
    }
  }

  const auditTable = supabase.from('audit_logs') as unknown as TableMutationClient;
  await auditTable.insert({
    user_id: params.adminId,
    action: 'ACCOUNT_PROVISIONED_BY_ADMIN',
    entity_type: 'profiles',
    entity_id: createdUserId,
    payload: {
      user_name: params.name,
      email: params.email,
      role: params.role
    }
  });

  return {
    ok: true,
    receipt: {
      name: params.name,
      email: params.email,
      password: params.password,
      role: params.role
    }
  };
}

export async function changeUserRoleByAdmin(
  userId: string,
  newRole: UserRole
): Promise<{ ok: boolean; error?: string }> {
  const res = await adminSetUserRole(userId, newRole);
  if (!res.success) {
    return {
      ok: false,
      error: res.message || 'Could not update user role.'
    };
  }
  return { ok: true };
}

export async function deleteUserAccountByAdmin(
  userId: string
): Promise<{ ok: boolean; error?: string }> {
  const res = await adminDeleteUserAccount(userId);
  if (!res.success) {
    return {
      ok: false,
      error: res.message || 'Could not delete user account.'
    };
  }
  return { ok: true };
}
