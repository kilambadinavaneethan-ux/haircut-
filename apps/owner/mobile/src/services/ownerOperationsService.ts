import {
  addShopWalkinCustomer,
  Barber,
  createIsolatedAuthClient,
  createStaffJoinCode,
  getSupabaseClient,
  listStaffJoinCodes,
  ownerReleaseStaffFromShop,
  Profile,
  QueueEntryWithDetails,
  revokeStaffJoinCode,
  Service,
  Shop,
  StaffJoinCodeRole
} from '@quickcut/shared';

export type ProvisionableStaffRole = 'barber' | 'senior_barber' | 'manager';

interface MutationError {
  message?: string;
  code?: string;
}

interface RpcClient {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data: unknown; error: MutationError | null }>;
}

interface TableClient<TRow> {
  insert: (values: Record<string, unknown>) => {
    select: () => {
      single: () => Promise<{ data: TRow | null; error: MutationError | null }>;
    };
  } & Promise<{ error: MutationError | null }>;
  upsert: (values: Record<string, unknown>) => Promise<{ error: MutationError | null }>;
  update: (values: Record<string, unknown>) => {
    eq: (
      col: string,
      val: string
    ) => {
      eq: (
        col2: string,
        val2: string
      ) => {
        select: () => {
          single: () => Promise<{ data: TRow | null; error: MutationError | null }>;
        };
      };
    } & Promise<{ error: MutationError | null }>;
  };
  delete: () => {
    eq: (col: string, val: string) => Promise<{ error: MutationError | null }>;
  };
}

export async function verifyOwnerCheckIn(entry: QueueEntryWithDetails): Promise<void> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcClient;
  const token = entry.qr_code_token || 'DIRECT_OWNER_VERIFIED';

  const { error: rpcErr } = await rpcClient.rpc('verify_qr_checkin', {
    p_entry_id: entry.id,
    p_qr_token: token
  });

  if (rpcErr) {
    const qeTable = supabase.from('queue_entries') as unknown as TableClient<QueueEntryWithDetails>;
    const { error } = await qeTable
      .update({ checked_in_at: new Date().toISOString() })
      .eq('id', entry.id);
    if (error) throw new Error(error.message || 'Verification failed.');
  }
}

export async function startOwnerService(entry: QueueEntryWithDetails): Promise<void> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcClient;

  const { error: rpcErr } = await rpcClient.rpc('start_service_atomic', {
    p_entry_id: entry.id,
    p_barber_id: entry.barber_id || null
  });

  if (rpcErr) {
    const qeTable = supabase.from('queue_entries') as unknown as TableClient<QueueEntryWithDetails>;
    const { error } = await qeTable
      .update({
        status: 'in_service',
        called_at: new Date().toISOString()
      })
      .eq('id', entry.id);
    if (error) throw new Error(error.message || 'Could not start service.');
  }
}

export async function completeOwnerService(entry: QueueEntryWithDetails): Promise<void> {
  const supabase = getSupabaseClient();
  const rpcClient = supabase as unknown as RpcClient;

  const { error: rpcErr } = await rpcClient.rpc('complete_service_atomic', {
    p_entry_id: entry.id
  });

  if (rpcErr) {
    const qeTable = supabase.from('queue_entries') as unknown as TableClient<QueueEntryWithDetails>;
    const { error } = await qeTable
      .update({
        status: 'completed',
        completed_at: new Date().toISOString()
      })
      .eq('id', entry.id);
    if (error) throw new Error(error.message || 'Could not complete service.');
  }
}

export async function cancelOwnerTicket(entryId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const qeTable = supabase.from('queue_entries') as unknown as TableClient<QueueEntryWithDetails>;
  const { error } = await qeTable.update({ status: 'cancelled' }).eq('id', entryId);

  if (error) throw new Error(error.message || 'Could not cancel ticket.');
}

export async function addOwnerWalkinCustomer(
  shopId: string,
  submission: { guestName: string; serviceId: string; customerId?: string | null }
): Promise<void> {
  await addShopWalkinCustomer({
    shopId,
    serviceId: submission.serviceId,
    guestName: submission.guestName,
    customerId: submission.customerId || null
  });
}

export async function provisionStaffAccount(
  ownerId: string,
  shop: Shop,
  values: {
    name: string;
    email: string;
    password: string;
    phone: string | null;
    role: ProvisionableStaffRole;
  }
): Promise<void> {
  const supabase = getSupabaseClient();
  const isolatedAuth = createIsolatedAuthClient();

  const { data: authData, error: authErr } = await isolatedAuth.auth.signUp({
    email: values.email,
    password: values.password,
    options: {
      data: {
        full_name: values.name,
        role: 'staff',
        phone: values.phone
      }
    }
  });

  if (authErr) {
    throw new Error(authErr.message || 'Could not create auth account.');
  }

  const staffUserId = authData.user?.id || authData.session?.user?.id;
  if (!staffUserId) {
    throw new Error('Staff user ID could not be generated. Please try again.');
  }

  try {
    const profilesTable = supabase.from('profiles') as unknown as TableClient<Profile>;
    await profilesTable.upsert({
      id: staffUserId,
      role: 'staff',
      full_name: values.name,
      phone: values.phone,
      avatar_url: null,
      updated_at: new Date().toISOString()
    });
  } catch {
    // Expected when protected role trigger blocks client role changes
  }

  const shopStaffTable = supabase.from('shop_staff') as unknown as TableClient<
    Record<string, unknown>
  >;
  const { error: staffErr } = await shopStaffTable.upsert({
    shop_id: shop.id,
    user_id: staffUserId,
    role: values.role
  });
  if (staffErr) {
    throw new Error(staffErr.message || 'Failed to assign staff membership to shop.');
  }

  const barbersTable = supabase.from('barbers') as unknown as TableClient<Barber>;
  const { error: barberErr } = await barbersTable.insert({
    shop_id: shop.id,
    user_id: staffUserId,
    name: values.name,
    is_active: true
  });
  if (barberErr) {
    throw new Error(barberErr.message || 'Failed to add barber chair to roster.');
  }

  const auditTable = supabase.from('audit_logs') as unknown as TableClient<Record<string, unknown>>;
  const { error: auditErr } = await auditTable.insert({
    user_id: ownerId,
    action: 'STAFF_ACCOUNT_PROVISIONED_BY_OWNER',
    entity_type: 'shop_staff',
    entity_id: staffUserId,
    payload: {
      shop_id: shop.id,
      shop_name: shop.name,
      staff_name: values.name,
      staff_email: values.email,
      role: values.role
    }
  });
  if (auditErr) {
    throw new Error(auditErr.message || 'Staff linked, but writing the audit log failed.');
  }
}

export async function toggleBarberActiveStatus(
  barberId: string,
  nextStatus: boolean
): Promise<void> {
  const supabase = getSupabaseClient();
  const barbersTable = supabase.from('barbers') as unknown as TableClient<Barber>;
  const { error } = await barbersTable.update({ is_active: nextStatus }).eq('id', barberId);

  if (error) {
    throw new Error(error.message || 'Could not update barber status.');
  }
}

export async function releaseStaffFromShop(params: {
  shopId: string;
  barberId?: string | null;
  staffId?: string | null;
  staffUserId?: string | null;
}): Promise<void> {
  await ownerReleaseStaffFromShop(params);
}

export async function saveShopService(
  shopId: string,
  editingServiceId: string | null,
  values: { name: string; price: number; avg_minutes: number }
): Promise<Service> {
  const supabase = getSupabaseClient();
  const servicesTable = supabase.from('services') as unknown as TableClient<Service>;

  if (editingServiceId) {
    const { data, error } = await servicesTable
      .update({
        name: values.name,
        price: values.price,
        avg_minutes: values.avg_minutes
      })
      .eq('id', editingServiceId)
      .eq('shop_id', shopId)
      .select()
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Could not update service.');
    }
    return data;
  }

  const { data, error } = await servicesTable
    .insert({
      shop_id: shopId,
      name: values.name,
      price: values.price,
      avg_minutes: values.avg_minutes,
      is_active: true
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not add service.');
  }
  return data;
}

export async function toggleServiceActiveStatus(
  serviceId: string,
  nextActive: boolean
): Promise<void> {
  const supabase = getSupabaseClient();
  const servicesTable = supabase.from('services') as unknown as TableClient<Service>;
  const { error } = await servicesTable.update({ is_active: nextActive }).eq('id', serviceId);

  if (error) {
    throw new Error(error.message || 'Could not update service status.');
  }
}

export async function deleteShopService(serviceId: string): Promise<{ referenced: boolean }> {
  const supabase = getSupabaseClient();
  const servicesTable = supabase.from('services') as unknown as TableClient<Service>;
  const { error } = await servicesTable.delete().eq('id', serviceId);

  if (error) {
    const msg = (error.message || '').toLowerCase();
    const isReferenced =
      error.code === '23503' ||
      msg.includes('foreign key') ||
      msg.includes('referenced') ||
      msg.includes('queue_entries');

    if (isReferenced) {
      return { referenced: true };
    }
    throw new Error(error.message || 'Could not delete service.');
  }

  return { referenced: false };
}

export function fetchShopJoinCodes(shopId: string) {
  return listStaffJoinCodes(shopId);
}

export function generateOwnerJoinCode(params: {
  shopId: string;
  validMinutes: number;
  label: string | null;
  staffRole: StaffJoinCodeRole;
}) {
  return createStaffJoinCode(params);
}

export function revokeOwnerJoinCode(codeId: string) {
  return revokeStaffJoinCode(codeId);
}
