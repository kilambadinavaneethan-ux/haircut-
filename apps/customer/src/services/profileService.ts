import { Database, getSupabaseClient, Profile } from '@quickcut/shared';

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
}

type ProfileUpdate = Database['public']['Tables']['profiles']['Update'];

export async function updateUserProfile(
  userId: string,
  params: UpdateProfileParams
): Promise<Profile> {
  const supabase = getSupabaseClient();
  const payload: ProfileUpdate = {
    full_name: params.fullName.trim(),
    phone: params.phone?.trim() || null
  };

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
    throw error ?? new Error('Could not save profile');
  }
  return data;
}
