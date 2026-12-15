import {
  getSupabaseClient,
  mapSupabaseAuthError,
  normalizeIndianMobile,
  Profile,
  type SalonType,
  Shop,
  withAuthTimeout
} from '@quickcut/shared';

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
  salonType: SalonType | null;
  shopAddress: string;
  shopPhone: string;
  pinCode?: string;
  openingTime: string;
  closingTime: string;
  location: LatLngPoint | null;
}

export interface SignUpOwnerResult {
  ownerUser: OwnerUser | null;
  createdShop: Shop | null;
  shopCreationError?: string | null;
  pendingShopDraft?: Partial<AuthSignUpPayload>;
  needsEmailConfirmation?: boolean;
  alreadyExists?: boolean;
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
  const { data, error } = await withAuthTimeout(
    supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    })
  );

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

export async function signUpOwnerAndShop(payload: AuthSignUpPayload): Promise<SignUpOwnerResult> {
  const supabase = getSupabaseClient();
  const trimmedEmail = payload.email.trim();
  const trimmedName = payload.fullName.trim();
  const normalizedPhone = payload.phone.trim() ? normalizeIndianMobile(payload.phone) : null;
  const normalizedShopPhone = payload.shopPhone.trim()
    ? normalizeIndianMobile(payload.shopPhone)
    : normalizedPhone;

  const { data, error } = await withAuthTimeout(
    supabase.auth.signUp({
      email: trimmedEmail,
      password: payload.password,
      options: {
        data: {
          full_name: trimmedName,
          phone: normalizedPhone,
          role: 'owner'
        }
      }
    })
  );

  if (error) throw error;

  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return {
      ownerUser: null,
      createdShop: null,
      alreadyExists: true
    };
  }

  const userId = data.user?.id || data.session?.user?.id;
  if (!userId) {
    throw new Error('Registration failed. Please try again.');
  }

  const hasInitialSession = Boolean(data.session?.user);
  let activeUserId = userId;

  if (!hasInitialSession) {
    const { data: signInRes, error: signInErr } = await withAuthTimeout(
      supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password: payload.password
      })
    );
    if (signInRes?.session?.user) {
      activeUserId = signInRes.session.user.id;
    } else if (signInErr?.message?.toLowerCase().includes('email not confirmed')) {
      return {
        ownerUser: null,
        createdShop: null,
        needsEmailConfirmation: true
      };
    } else if (!data.user?.email_confirmed_at) {
      return {
        ownerUser: null,
        createdShop: null,
        needsEmailConfirmation: true
      };
    }
  }

  const profilesTable = supabase.from('profiles') as unknown as TableClient<Profile>;
  const { error: profileErr } = await profilesTable.upsert({
    id: activeUserId,
    role: 'owner',
    full_name: trimmedName,
    phone: normalizedPhone,
    updated_at: new Date().toISOString()
  });

  if (profileErr) {
    throw new Error(profileErr.message || 'Could not save owner profile.');
  }

  const ownerUser: OwnerUser = {
    id: activeUserId,
    email: trimmedEmail,
    name: trimmedName
  };

  const shopsTable = supabase.from('shops') as unknown as TableClient<Shop>;
  const nowIso = new Date().toISOString();
  const addressWithPin = payload.pinCode?.trim()
    ? `${payload.shopAddress.trim()} - ${payload.pinCode.trim()}`
    : payload.shopAddress.trim();

  const { data: createdShop, error: shopErr } = await shopsTable
    .insert({
      owner_id: activeUserId,
      name: payload.shopName.trim(),
      address: addressWithPin,
      phone: normalizedShopPhone,
      latitude: payload.location?.latitude ?? null,
      longitude: payload.location?.longitude ?? null,
      status: 'pending',
      is_queue_paused: false,
      opening_time: payload.openingTime || '09:00:00',
      closing_time: payload.closingTime || '21:00:00',
      salon_type: payload.salonType ?? null,
      salon_type_confirmed: Boolean(payload.salonType),
      salon_type_updated_at: payload.salonType ? nowIso : null
    })
    .select()
    .single();

  if (shopErr || !createdShop) {
    // Owner Auth + Profile already succeeded: route safely into FirstShopScreen with draft
    // so retrying creates ONLY the shop without creating duplicate auth accounts.
    return {
      ownerUser,
      createdShop: null,
      shopCreationError: mapSupabaseAuthError(shopErr ?? { message: 'Could not create shop.' }, {
        context: 'shop'
      }),
      pendingShopDraft: payload
    };
  }

  return {
    ownerUser,
    createdShop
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
