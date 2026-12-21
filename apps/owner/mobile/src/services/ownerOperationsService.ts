import { ownerRpc } from '../../../src/utils/finance';
import {
  addShopWalkinCustomer,
  Barber,
  callSupabaseRpc,
  createIsolatedAuthClient,
  createStaffJoinCode,
  formatAppointmentActionError,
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
  await ownerRpc('verify_qr_checkin', { p_entry_id: entry.id, p_qr_token: entry.qr_code_token });
}
export async function startOwnerService(entry: QueueEntryWithDetails): Promise<void> {
  await ownerRpc('start_service_atomic', { p_entry_id: entry.id, p_barber_id: entry.barber_id });
}
export async function cancelOwnerTicket(entryId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const qeTable = supabase.from('queue_entries') as unknown as TableClient<QueueEntryWithDetails>;
  const { error } = await qeTable.update({ status: 'cancelled' }).eq('id', entryId);

  if (error) throw new Error(error.message || 'Could not cancel ticket.');
}

export async function addOwnerWalkinCustomer(
  shopId: string,
  submission: {
    guestName: string;
    serviceId: string;
    serviceIds?: string[];
    customerId?: string | null;
  }
): Promise<void> {
  await addShopWalkinCustomer({
    shopId,
    serviceId: submission.serviceId,
    serviceIds: submission.serviceIds,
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
  reason?: string | null;
}): Promise<{ message: string }> {
  const res = await ownerReleaseStaffFromShop(params);
  return {
    message: res.message || 'Staff member removed from your salon successfully.'
  };
}

export async function saveShopService(
  shopId: string,
  editingServiceId: string | null,
  values: {
    name: string;
    price: number;
    avg_minutes: number;
    service_audience?: 'men' | 'women' | 'all';
    category?: string | null;
    supports_live_queue?: boolean;
    supports_appointments?: boolean;
    required_resource?: string | null;
    is_active?: boolean;
  }
): Promise<Service> {
  const supabase = getSupabaseClient();
  const servicesTable = supabase.from('services') as unknown as TableClient<Service>;

  if (editingServiceId) {
    const { data, error } = await servicesTable
      .update({
        name: values.name,
        price: values.price,
        avg_minutes: values.avg_minutes,
        ...(values.service_audience ? { service_audience: values.service_audience } : {}),
        ...(values.category !== undefined ? { category: values.category } : {}),
        ...(values.supports_live_queue !== undefined
          ? { supports_live_queue: values.supports_live_queue }
          : {}),
        ...(values.supports_appointments !== undefined
          ? { supports_appointments: values.supports_appointments }
          : {}),
        ...(values.required_resource !== undefined
          ? { required_resource: values.required_resource }
          : {}),
        ...(values.is_active !== undefined ? { is_active: values.is_active } : {})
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
      service_audience: values.service_audience ?? 'all',
      ...(values.category ? { category: values.category } : {}),
      supports_live_queue: values.supports_live_queue ?? true,
      supports_appointments: values.supports_appointments ?? true,
      required_resource: values.required_resource ?? null,
      is_active: values.is_active ?? true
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

export async function updateOwnerAppointmentStatus(
  appointmentId: string,
  nextStatus: 'confirmed' | 'checked_in' | 'in_service' | 'completed' | 'cancelled' | 'no_show',
  barberId?: string | null
): Promise<void> {
  const { error } = await callSupabaseRpc('owner_update_appointment_status', {
    p_appointment_id: appointmentId,
    p_next_status: nextStatus,
    p_barber_id: barberId ?? null
  });
  if (error) {
    throw new Error(formatAppointmentActionError(error, nextStatus));
  }
}

export async function saveOwnerBarberSkillsAndProfile(
  shopId: string,
  barberId: string,
  payload: {
    gender: 'male' | 'female' | 'non_binary' | 'prefer_not_to_say' | null;
    specialization: string | null;
    serviceIds: string[];
  }
): Promise<void> {
  const { error: profErr } = await callSupabaseRpc('owner_update_barber_profile', {
    p_shop_id: shopId,
    p_barber_id: barberId,
    p_gender: payload.gender,
    p_specialization: payload.specialization,
    p_years_experience: null
  });
  if (profErr) {
    const msg =
      typeof profErr === 'object' && profErr && 'message' in profErr
        ? String((profErr as { message?: string }).message)
        : 'Could not update stylist profile.';
    throw new Error(msg);
  }

  const { error: skillErr } = await callSupabaseRpc('owner_assign_staff_services', {
    p_shop_id: shopId,
    p_barber_id: barberId,
    p_service_ids: payload.serviceIds
  });
  if (skillErr) {
    const msg =
      typeof skillErr === 'object' && skillErr && 'message' in skillErr
        ? String((skillErr as { message?: string }).message)
        : 'Could not assign stylist services.';
    throw new Error(msg);
  }
}
