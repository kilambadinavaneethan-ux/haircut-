import { CustomerGender, Database, getSupabaseClient, Profile } from '@quickcut/shared';

export async function fetchUserProfile(userId: string): Promise<Profile | null> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single();

  if (error) {
    throw error;
  }
  return (data as Profile | null) ?? null;
}

export interface UpdateProfileParams {
  fullName: string;
  phone?: string | null;
  gender?: CustomerGender | null;
}

export interface UpdatePrivacyParams {
  hideNameFromShop?: boolean;
  hidePhoneFromShop?: boolean;
}

type ProfileUpdate = Database['public']['Tables']['profiles']['Update'];

async function updateProfileRow(userId: string, payload: ProfileUpdate): Promise<Profile> {
  const supabase = getSupabaseClient();
  const client = supabase as unknown as {
    from: (table: 'profiles') => {
      update: (values: ProfileUpdate) => {
        eq: (
          column: string,
          value: string
        ) => {
          select: () => {
            single: () => Promise<{ data: Profile | null; error: Error | null }>;
          };
        };
      };
    };
  };

  const { data, error } = await client
    .from('profiles')
    .update(payload)
    .eq('id', userId)
    .select()
    .single();

  if (error || !data) {
    const msg =
      error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
        ? error.message
        : 'Could not save profile.';
    throw new Error(msg);
  }
  return data;
}

export async function updateUserProfile(
  userId: string,
  params: UpdateProfileParams
): Promise<Profile> {
  if (params.gender !== undefined && params.gender !== 'male' && params.gender !== 'female') {
    throw new Error('Please select Male or Female for your gender.');
  }
  return updateProfileRow(userId, {
    full_name: params.fullName.trim(),
    phone: params.phone?.trim() || null,
    ...(params.gender !== undefined ? { gender: params.gender } : {})
  });
}

export async function updateUserPrivacySettings(
  userId: string,
  params: UpdatePrivacyParams
): Promise<Profile> {
  const payload: ProfileUpdate = {};
  if (typeof params.hideNameFromShop === 'boolean') {
    payload.hide_name_from_shop = params.hideNameFromShop;
  }
  if (typeof params.hidePhoneFromShop === 'boolean') {
    payload.hide_phone_from_shop = params.hidePhoneFromShop;
  }
  return updateProfileRow(userId, payload);
}
