import type { User } from '@supabase/supabase-js';
import { Profile, getSupabaseClient } from '@quickcut/shared';
import { logAdminAction } from '../utils/adminAudit';

type ProfileTableOps = {
  upsert: (row: Record<string, unknown>) => Promise<{ error: { message?: string } | null }>;
};

export async function getInitialWebAdminSession(): Promise<{
  user: User;
  profile: Profile;
} | null> {
  const supabase = getSupabaseClient();
  const { data } = await supabase.auth.getSession();
  if (!data.session?.user) return null;

  const { data: profileData, error: profErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', data.session.user.id)
    .single();

  if (!profErr && profileData && (profileData as unknown as Profile).role === 'admin') {
    return {
      user: data.session.user,
      profile: profileData as unknown as Profile
    };
  }
  return null;
}

export async function signUpWebAdmin(params: {
  fullName: string;
  email: string;
  password: string;
  phone: string | null;
}): Promise<{ user: User | null; profile: Profile }> {
  const supabase = getSupabaseClient();
  const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
    email: params.email,
    password: params.password,
    options: {
      data: {
        full_name: params.fullName,
        phone: params.phone,
        role: 'admin'
      }
    }
  });

  if (signUpError) throw signUpError;

  const userId = signUpData.user?.id || signUpData.session?.user?.id;
  if (!userId) {
    throw new Error('Registration failed. Please try again.');
  }

  const newProfile: Profile = {
    id: userId,
    role: 'admin',
    full_name: params.fullName,
    phone: params.phone,
    avatar_url: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  const profilesTable = supabase.from('profiles') as unknown as ProfileTableOps;
  await profilesTable.upsert(newProfile as unknown as Record<string, unknown>);

  const { data: signInData } = await supabase.auth.signInWithPassword({
    email: params.email,
    password: params.password
  });

  return {
    user: signInData?.user || signUpData.session?.user || null,
    profile: newProfile
  };
}

export async function signInWebAdmin(
  email: string,
  password: string
): Promise<{ user: User; profile: Profile }> {
  const supabase = getSupabaseClient();
  const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password
  });

  if (authError || !authData.user) {
    if (authError?.message?.includes('Database error querying schema')) {
      throw new Error(
        'Database schema patch required: auth.users token columns must be populated. Run supabase/fix_auth_schema.sql in Supabase SQL editor.'
      );
    }
    throw new Error(authError?.message || 'Invalid administrator credentials.');
  }

  const { data: profileData, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', authData.user.id)
    .single();

  if (profileError || !profileData) {
    if (authData.user.email?.includes('admin')) {
      const healedProfile: Profile = {
        id: authData.user.id,
        role: 'admin',
        full_name: authData.user.email.split('@')[0],
        phone: null,
        avatar_url: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      const profilesTable = supabase.from('profiles') as unknown as ProfileTableOps;
      await profilesTable.upsert(healedProfile as unknown as Record<string, unknown>);
      return { user: authData.user, profile: healedProfile };
    }
    await supabase.auth.signOut();
    throw new Error('Administrative role profile not found for this account.');
  }

  const profile = profileData as unknown as Profile;

  if (profile.role !== 'admin') {
    await supabase.auth.signOut();
    throw new Error(
      `Access Denied: Account "${authData.user.email}" has role "${profile.role}". Only platform Super Admins can access this console.`
    );
  }

  try {
    await logAdminAction(authData.user.id, 'ADMIN_LOGIN_SUCCESS', 'auth', authData.user.id, {
      email: authData.user.email,
      timestamp: new Date().toISOString()
    });
  } catch {
    // Non-blocking audit log
  }

  return { user: authData.user, profile };
}

export async function signOutWebAdmin(adminId?: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (adminId) {
    await logAdminAction(adminId, 'ADMIN_LOGOUT', 'auth', adminId, {
      timestamp: new Date().toISOString()
    });
  }
  await supabase.auth.signOut();
}
