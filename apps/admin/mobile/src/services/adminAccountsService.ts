import {
  Profile,
  UserRole,
  adminSetUserRole,
  createIsolatedAuthClient,
  getSupabaseClient
} from '@quickcut/shared';
import { AccountRoleFilter, PAGE_SIZE, ProvisionedAccountReceipt } from '../constants/admin';
import { getLocalMidnightIso } from '../utils/adminUtils';

export type AccountGenderFilter = 'all' | 'male' | 'female' | 'unspecified';
export type AccountStatusFilter = 'all' | 'active' | 'suspended' | 'deactivated';
export type AccountLocationFilter = 'all' | 'available' | 'unavailable';
export type AccountDateFilter = 'all' | 'today' | '7d' | '30d' | 'custom';
export type AccountSortOrder = 'newest' | 'oldest' | 'name_az' | 'name_za';

export interface CustomerAccountDetailStats {
  totalBookings: number;
  completedBookings: number;
  cancelledBookings: number;
  noShowBookings: number;
  activeBookings: number;
  completedAppointments: number;
  walkinVisits: number;
  totalServicePaise: number;
  totalFeesPaise: number;
  onlineFeesPaise: number;
  walkinFeesPaise: number;
  refundedPaise: number;
  pendingPaymentsPaise: number;
}

interface TableMutationClient {
  insert: (row: Record<string, unknown>) => Promise<{ error: { message?: string } | null }>;
  update: (values: Record<string, unknown>) => {
    eq: (col: string, val: string) => Promise<{ error: { message?: string } | null }>;
  };
}

export async function fetchAccountsPage(params: {
  roleFilter: AccountRoleFilter;
  genderFilter?: AccountGenderFilter;
  statusFilter?: AccountStatusFilter;
  dateFilter?: AccountDateFilter;
  customDateFrom?: string;
  customDateTo?: string;
  sortOrder?: AccountSortOrder;
  search: string;
  offset: number;
}): Promise<Profile[]> {
  const supabase = getSupabaseClient();
  const sortOrder = params.sortOrder ?? 'newest';
  const orderCol = sortOrder === 'name_az' || sortOrder === 'name_za' ? 'full_name' : 'created_at';
  let query = supabase
    .from('profiles')
    .select('*')
    .order(orderCol, {
      ascending: sortOrder === 'oldest' || sortOrder === 'name_az'
    })
    .range(params.offset, params.offset + PAGE_SIZE - 1);

  if (params.roleFilter !== 'all') {
    query = query.eq('role', params.roleFilter);
  }

  if (
    (params.roleFilter === 'customer' || params.roleFilter === 'all') &&
    params.genderFilter &&
    params.genderFilter !== 'all'
  ) {
    if (params.genderFilter === 'male') {
      query = query.eq('gender', 'male');
    } else if (params.genderFilter === 'female') {
      query = query.eq('gender', 'female');
    } else {
      query = query.or('gender.is.null,gender.eq.prefer_not_to_say,gender.eq.');
    }
  }

  if (params.statusFilter && params.statusFilter !== 'all') {
    if (params.statusFilter === 'active') {
      query = query.or('account_state.is.null,account_state.eq.active');
    } else {
      query = query.eq('account_state', params.statusFilter);
    }
  }

  if (params.dateFilter && params.dateFilter !== 'all') {
    if (params.dateFilter === 'custom') {
      if (params.customDateFrom?.trim()) {
        query = query.gte('created_at', `${params.customDateFrom.trim()}T00:00:00`);
      }
      if (params.customDateTo?.trim()) {
        query = query.lte('created_at', `${params.customDateTo.trim()}T23:59:59`);
      }
    } else {
      const daysBack = params.dateFilter === 'today' ? 0 : params.dateFilter === '7d' ? 6 : 29;
      query = query.gte('created_at', getLocalMidnightIso(daysBack));
    }
  }

  const sanitizedSearch = params.search.trim().replace(/,/g, ' ');
  if (sanitizedSearch.length > 0) {
    query = query.or(
      `full_name.ilike.%${sanitizedSearch}%,phone.ilike.%${sanitizedSearch}%,customer_code.ilike.%${sanitizedSearch}%,referral_code.ilike.%${sanitizedSearch}%`
    );
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message || 'Could not load user accounts.');
  }
  return (data as unknown as Profile[]) || [];
}

export async function fetchCustomerAccountDetails(
  customerId: string
): Promise<CustomerAccountDetailStats> {
  const supabase = getSupabaseClient();
  const [entriesRes, apptsRes, ordersRes] = await Promise.all([
    supabase
      .from('queue_entries')
      .select(
        'id, status, is_walkin, appointment_id, final_price_paise, total_price_paise, original_price_paise, collected_paise, fee_paise, platform_fee_inr'
      )
      .eq('customer_id', customerId),
    supabase.from('appointments').select('id, status').eq('customer_id', customerId),
    supabase.from('payment_orders').select('id, status, amount_paise').eq('customer_id', customerId)
  ]);

  const entries =
    (entriesRes.data as unknown as Array<{
      id: string;
      status: string;
      is_walkin: boolean;
      appointment_id: string | null;
      final_price_paise?: number | null;
      total_price_paise?: number | null;
      original_price_paise?: number | null;
      collected_paise?: number | null;
      fee_paise?: number | null;
      platform_fee_inr?: number | null;
    }>) || [];
  const appts = (apptsRes.data as unknown as Array<{ id: string; status: string }>) || [];
  const orders =
    (ordersRes.data as unknown as Array<{ id: string; status: string; amount_paise?: number }>) ||
    [];

  let completedBookings = 0;
  let cancelledBookings = 0;
  let noShowBookings = 0;
  let activeBookings = 0;
  let walkinVisits = 0;
  let totalServicePaise = 0;
  let onlineFeesPaise = 0;
  let walkinFeesPaise = 0;

  for (const e of entries) {
    if (e.is_walkin) walkinVisits += 1;
    if (e.status === 'completed') {
      completedBookings += 1;
      totalServicePaise += Number(
        e.final_price_paise ??
          e.total_price_paise ??
          e.original_price_paise ??
          e.collected_paise ??
          0
      );
      const fee = Number(
        e.fee_paise ?? (e.platform_fee_inr != null ? Math.round(e.platform_fee_inr * 100) : 0)
      );
      if (e.is_walkin) walkinFeesPaise += fee;
      else onlineFeesPaise += fee;
    } else if (e.status === 'cancelled') {
      cancelledBookings += 1;
    } else if (e.status === 'no_show') {
      noShowBookings += 1;
    } else if (e.status === 'waiting' || e.status === 'called' || e.status === 'in_service') {
      activeBookings += 1;
    }
  }

  let refundedPaise = 0;
  let pendingPaymentsPaise = 0;
  for (const o of orders) {
    if (o.status === 'refunded') refundedPaise += Number(o.amount_paise ?? 0);
    else if (o.status === 'created' || o.status === 'pending') {
      pendingPaymentsPaise += Number(o.amount_paise ?? 0);
    }
  }

  return {
    totalBookings: entries.length,
    completedBookings,
    cancelledBookings,
    noShowBookings,
    activeBookings,
    completedAppointments: appts.filter(a => a.status === 'completed').length,
    walkinVisits,
    totalServicePaise,
    totalFeesPaise: onlineFeesPaise + walkinFeesPaise,
    onlineFeesPaise,
    walkinFeesPaise,
    refundedPaise,
    pendingPaymentsPaise
  };
}

export async function provisionAccountByAdmin(params: {
  adminId?: string;
  role: UserRole;
  adminScope?: string | null;
  name: string;
  email: string;
  phone: string | null;
  password: string;
  gender?: 'male' | 'female' | null;
  shopId?: string | null;
  shopName?: string | null;
  designation?: string | null;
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
        role: 'customer',
        ...(params.gender ? { gender: params.gender } : {}),
        must_change_password: true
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
        ...(params.gender ? { gender: params.gender } : {}),
        must_change_password: true,
        updated_at: new Date().toISOString()
      })
      .eq('id', createdUserId);
  } catch {
    // Fallback if optional column not yet migrated
    try {
      const profilesTable = supabase.from('profiles') as unknown as TableMutationClient;
      await profilesTable
        .update({
          full_name: params.name,
          phone: params.phone,
          ...(params.gender ? { gender: params.gender } : {}),
          updated_at: new Date().toISOString()
        })
        .eq('id', createdUserId);
    } catch {
      // Trigger sets initial profile row on signup
    }
  }

  if (params.role !== 'customer') {
    if (params.role === 'admin') {
      if (!params.adminScope) {
        return {
          ok: false,
          error: 'Please select an administrator role before creating an admin account.'
        };
      }

      const rpcClient = supabase as unknown as {
        rpc: (
          fn: string,
          args: Record<string, unknown>
        ) => Promise<{ data?: unknown; error: { message?: string; code?: string } | null }>;
      };

      let provisionedAtomically = false;
      const atomicRes = await rpcClient.rpc('admin_provision_admin_role', {
        p_user_id: createdUserId,
        p_scope: params.adminScope
      });

      if (!atomicRes.error) {
        const payload = atomicRes.data as { success?: boolean; message?: string } | null;
        if (payload?.success === false) {
          return {
            ok: false,
            error: payload.message || 'Assigning requested administrator role failed.'
          };
        }
        provisionedAtomically = true;
      } else {
        const missingRpc =
          atomicRes.error.code === 'PGRST202' ||
          /admin_provision_admin_role/i.test(atomicRes.error.message || '');
        if (!missingRpc) {
          return {
            ok: false,
            error: atomicRes.error.message || 'Assigning requested administrator role failed.'
          };
        }
      }

      if (!provisionedAtomically) {
        const roleRes = await adminSetUserRole(createdUserId, 'admin');
        if (!roleRes.success) {
          return {
            ok: false,
            error:
              roleRes.message || 'Auth account created, but assigning administrator role failed.'
          };
        }

        const { data: scopeData, error: scopeErr } = await rpcClient.rpc('admin_set_admin_scope', {
          p_user_id: createdUserId,
          p_scope: params.adminScope
        });
        const scopePayload = scopeData as { success?: boolean; message?: string } | null;
        if (scopeErr || scopePayload?.success === false) {
          return {
            ok: false,
            error:
              scopeErr?.message ||
              scopePayload?.message ||
              `Failed to assign "${params.adminScope}" role. Run the latest RBAC migration in Supabase.`
          };
        }
      }

      // Strictly verify the persisted role and admin_scope before reporting success
      const { data: verifiedRow, error: verifyErr } = await supabase
        .from('profiles')
        .select('role, admin_scope')
        .eq('id', createdUserId)
        .maybeSingle();

      const verified = verifiedRow as { role?: string; admin_scope?: string | null } | null;
      if (
        verifyErr ||
        !verified ||
        verified.role !== 'admin' ||
        verified.admin_scope !== params.adminScope
      ) {
        return {
          ok: false,
          error: `Role verification failed: expected "${params.adminScope}", database contains "${verified?.admin_scope ?? 'none'}".`
        };
      }
    } else {
      const roleRes = await adminSetUserRole(createdUserId, params.role);
      if (!roleRes.success) {
        return {
          ok: false,
          error: roleRes.message || 'Auth account created, but assigning privileged role failed.'
        };
      }
    }
  }

  if (params.role === 'staff' && params.shopId) {
    try {
      const rpcClient = supabase as unknown as {
        rpc: (
          fn: string,
          args: Record<string, unknown>
        ) => Promise<{ error: { message?: string } | null }>;
      };
      const { error: assignErr } = await rpcClient.rpc('admin_assign_staff_to_shop', {
        p_user_id: createdUserId,
        p_shop_id: params.shopId,
        p_designation: params.designation || 'barber'
      });
      if (assignErr) {
        await (
          supabase.from('shop_staff') as unknown as {
            insert: (row: Record<string, unknown>) => Promise<unknown>;
          }
        ).insert({
          shop_id: params.shopId,
          user_id: createdUserId,
          role: params.designation || 'barber'
        });
      }
    } catch {
      // Staff assignment is best-effort if migration not yet applied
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
      role: params.role,
      ...(params.gender ? { gender: params.gender } : {}),
      ...(params.shopId ? { shop_id: params.shopId } : {})
    }
  });

  const prefix =
    params.role === 'customer'
      ? 'QC'
      : params.role === 'owner'
        ? 'OWN'
        : params.role === 'staff'
          ? 'STF'
          : 'ADM';

  return {
    ok: true,
    receipt: {
      userId: createdUserId,
      accountCode: `${prefix}-${createdUserId.slice(0, 6).toUpperCase()}`,
      name: params.name,
      email: params.email,
      password: params.password,
      role: params.role,
      gender: params.gender ?? null,
      shopName: params.shopName ?? null,
      designation: params.designation ?? null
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
