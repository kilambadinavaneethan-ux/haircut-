import { getSupabaseClient, Profile, Service, Shop } from '@quickcut/shared';

export interface OwnerUser {
  id: string;
  email: string;
  name: string;
}

export interface LatLngPoint {
  latitude: number;
  longitude: number;
}

export interface AuthSignUpPayload {
  email: string;
  password: string;
  fullName: string;
  phone: string;
  shopName: string;
  shopAddress: string;
  shopPhone: string;
  openingTime: string;
  closingTime: string;
  location: LatLngPoint | null;
}

interface TableClient<TRow> {
  insert: (values: Record<string, unknown> | Record<string, unknown>[]) => {
    select: () => {
      single: () => Promise<{
        data: TRow | null;
        error: { message?: string } | null;
      }>;
    };
  } & Promise<{ error: { message?: string } | null }>;
  upsert: (values: Record<string, unknown>) => Promise<{ error: { message?: string } | null }>;
  update: (values: Record<string, unknown>) => {
    eq: (
      col: string,
      val: string
    ) => {
      select: () => {
        single: () => Promise<{
          data: TRow | null;
          error: { message?: string } | null;
        }>;
      };
    };
  };
}

export async function checkOwnerSession(): Promise<OwnerUser | null> {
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

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  const typedProfile = profile as unknown as Profile | null;
  const role = typedProfile?.role;
  const name = typedProfile?.full_name || user.email?.split('@')[0] || 'Shop Owner';

  if (role === 'owner' || user.email?.includes('owner')) {
    return { id: user.id, email: user.email || '', name };
  }

  return null;
}

export async function signInOwnerWithPassword(email: string, password: string): Promise<OwnerUser> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password
  });

  if (error) throw error;
  if (!data.user) {
    throw new Error('Authentication failed');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', data.user.id)
    .maybeSingle();

  const typedProfile = profile as unknown as Profile | null;
  const name = typedProfile?.full_name || 'Shop Owner';

  return { id: data.user.id, email: data.user.email || '', name };
}

export async function signUpOwnerAndShop(
  payload: AuthSignUpPayload
): Promise<{ ownerUser: OwnerUser; createdShop: Shop | null }> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email: payload.email.trim(),
    password: payload.password,
    options: {
      data: {
        full_name: payload.fullName.trim(),
        phone: payload.phone.trim() || null,
        role: 'owner'
      }
    }
  });

  if (error) throw error;

  const userId = data.user?.id || data.session?.user?.id;
  if (!userId) {
    throw new Error('Registration failed. Please try again.');
  }

  const profilesTable = supabase.from('profiles') as unknown as TableClient<Profile>;
  await profilesTable.upsert({
    id: userId,
    role: 'owner',
    full_name: payload.fullName.trim(),
    phone: payload.phone.trim() || null,
    updated_at: new Date().toISOString()
  });

  const shopsTable = supabase.from('shops') as unknown as TableClient<Shop>;
  const { data: createdShop, error: shopErr } = await shopsTable
    .insert({
      owner_id: userId,
      name: payload.shopName.trim(),
      address: payload.shopAddress.trim(),
      phone: payload.shopPhone.trim() || payload.phone.trim() || null,
      latitude: payload.location?.latitude ?? null,
      longitude: payload.location?.longitude ?? null,
      status: 'pending',
      is_queue_paused: false,
      opening_time: payload.openingTime || '09:00:00',
      closing_time: payload.closingTime || '21:00:00'
    })
    .select()
    .single();

  if (shopErr) {
    throw new Error(shopErr.message || 'Could not create shop.');
  }

  if (createdShop?.id) {
    try {
      const servicesTable = supabase.from('services') as unknown as TableClient<Service>;
      await servicesTable.insert([
        {
          shop_id: createdShop.id,
          name: 'Classic Haircut',
          price: 250,
          avg_minutes: 25,
          is_active: true
        },
        {
          shop_id: createdShop.id,
          name: 'Beard Trim & Shape',
          price: 150,
          avg_minutes: 15,
          is_active: true
        },
        {
          shop_id: createdShop.id,
          name: 'Hair & Beard Combo',
          price: 350,
          avg_minutes: 35,
          is_active: true
        }
      ]);
    } catch {
      // Non-critical if starter service seed fails
    }
  }

  const { data: signInRes } = await supabase.auth.signInWithPassword({
    email: payload.email.trim(),
    password: payload.password
  });

  const activeUserId = signInRes?.user?.id || userId;
  return {
    ownerUser: {
      id: activeUserId,
      email: payload.email.trim(),
      name: payload.fullName.trim()
    },
    createdShop: createdShop || null
  };
}

export async function signOutOwnerSession(): Promise<void> {
  const supabase = getSupabaseClient();
  await supabase.auth.signOut();
}

export async function updateOwnerPersonalProfile(
  ownerId: string,
  updates: { full_name: string; phone: string | null }
): Promise<Profile> {
  const supabase = getSupabaseClient();
  const profilesTable = supabase.from('profiles') as unknown as TableClient<Profile>;
  const { data, error } = await profilesTable
    .update({
      full_name: updates.full_name,
      phone: updates.phone,
      updated_at: new Date().toISOString()
    })
    .eq('id', ownerId)
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not save personal details.');
  }
  return data;
}
