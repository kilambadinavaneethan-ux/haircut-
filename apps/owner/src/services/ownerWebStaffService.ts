import {
  createIsolatedAuthClient,
  createStaffJoinCode,
  getSupabaseClient,
  listStaffJoinCodes,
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

export async function deleteBarberStation(barberId: string): Promise<void> {
  const { error } = await table('barbers').delete().eq('id', barberId);
  if (error) throw error;
}

export async function revokeShopStaffMember(staffId: string): Promise<void> {
  const { error } = await table('shop_staff').delete().eq('id', staffId);
  if (error) throw error;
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
