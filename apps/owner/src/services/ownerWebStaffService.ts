import {
  callSupabaseRpc,
  createIsolatedAuthClient,
  createStaffJoinCode,
  getSupabaseClient,
  listStaffJoinCodes,
  ownerReleaseStaffFromShop,
  revokeStaffJoinCode,
  StaffJoinCodeItem
} from '@quickcut/shared';
import { IssuedStaffCredentials, StaffRoleOption } from '../utils/ownerStats';

export { createStaffJoinCode, listStaffJoinCodes, revokeStaffJoinCode };
export type { StaffJoinCodeItem };

type UntypedTableOps = {
  insert: (payload: Record<string, unknown>) => Promise<{ error: Error | null }>;
  upsert: (payload: Record<string, unknown>) => Promise<{ error: Error | null }>;
  update: (payload: Record<string, unknown>) => {
    eq: (col: string, val: string) => Promise<{ error: Error | null }>;
  };
  delete: () => {
    eq: (col: string, val: string) => Promise<{ error: Error | null }>;
  };
};

function table(name: string): UntypedTableOps {
  return getSupabaseClient().from(name) as unknown as UntypedTableOps;
}

export async function addBarberStation(shopId: string, name: string): Promise<void> {
  const { error } = await table('barbers').insert({
    shop_id: shopId,
    name,
    is_active: true
  });
  if (error) throw error;
}

export async function setBarberDutyStatus(barberId: string, isActive: boolean): Promise<void> {
  const { error } = await table('barbers').update({ is_active: isActive }).eq('id', barberId);
  if (error) throw error;
}

export async function saveWebBarberSkillsAndProfile(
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
        : 'Could not update stylist profile';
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
        : 'Could not assign stylist skills';
    throw new Error(msg);
  }
}

export async function deleteBarberStation(shopId: string, barberId: string): Promise<void> {
  await ownerReleaseStaffFromShop({ shopId, barberId });
}

export async function revokeShopStaffMember(shopId: string, staffId: string): Promise<void> {
  await ownerReleaseStaffFromShop({ shopId, staffId });
}

export async function provisionStaffAccount(params: {
  shopId: string;
  name: string;
  email: string;
  password: string;
  phone: string | null;
  role: StaffRoleOption;
}): Promise<IssuedStaffCredentials> {
  const effectivePassword = params.password || 'Password123!';
  const isolatedAuth = createIsolatedAuthClient();
  const { data: authData, error: authErr } = await isolatedAuth.auth.signUp({
    email: params.email,
    password: effectivePassword,
    options: {
      data: {
        full_name: params.name,
        role: 'staff',
        phone: params.phone
      }
    }
  });

  if (authErr) throw authErr;

  const staffUserId = authData.user?.id || authData.session?.user?.id;
  if (!staffUserId) {
    throw new Error('Could not obtain generated staff user ID.');
  }

  const { error: profileErr } = await table('profiles').upsert({
    id: staffUserId,
    role: 'staff',
    full_name: params.name,
    phone: params.phone,
    updated_at: new Date().toISOString()
  });
  if (profileErr) throw profileErr;

  const { error: staffErr } = await table('shop_staff').upsert({
    shop_id: params.shopId,
    user_id: staffUserId,
    role: params.role
  });
  if (staffErr) throw staffErr;

  const { error: barberErr } = await table('barbers').insert({
    shop_id: params.shopId,
    user_id: staffUserId,
    name: params.name,
    is_active: true
  });
  if (barberErr) throw barberErr;

  return {
    name: params.name,
    email: params.email,
    password: effectivePassword,
    role: params.role
  };
}
