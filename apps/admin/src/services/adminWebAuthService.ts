import type { User } from '@supabase/supabase-js';
import {
  type AdminProvisionScope,
  createIsolatedAuthClient,
  getAdminProvisionScopeLabel,
  getSupabaseClient,
  getTrimlyEnvValidation,
  KNOWN_STAGING_PROJECT_REF,
  isValidAdminProvisionScope,
  normalizeAdminSubrole,
  type Profile,
  provisionAdminAccountWithAuthorizer
} from '@quickcut/shared';
import { logAdminAction } from '../utils/adminAudit';
import { verifyAdminSession } from './adminVerification';

async function checkWebSession(userId: string, code = '') {
  const { auth } = getSupabaseClient();
  const { config } = getTrimlyEnvValidation();
  const strict = !config || config.env === 'production' ||
    config.supabaseProjectRef !== KNOWN_STAGING_PROJECT_REF;
  try {
    await verifyAdminSession(auth, userId, strict, code);
  } catch (error) {
    await auth.signOut({ scope: 'local' });
    throw error;
  }
}

function verifyAdminProfileAccess(profile: Profile | null): {
  allowed: boolean;
  reason?: string;
} {
  if (!profile || profile.role !== 'admin') {
    return {
      allowed: false,
      reason: 'Only authorized Trimmly administrators can access this console.'
    };
  }
  const state = profile.account_state ?? 'active';
  if (state !== 'active') {
    return {
      allowed: false,
      reason: `This administrator account is ${state}. Contact a Super Admin to restore access.`
    };
  }
  const scope = normalizeAdminSubrole(profile.admin_scope);
  if (!scope) {
    return {
      allowed: false,
      reason: 'No valid administrator role is assigned to this account. Contact a Super Admin.'
    };
  }
  return { allowed: true };
}

export async function getInitialWebAdminSession(): Promise<{
  user: User;
  profile: Profile;
} | null> {
  const supabase = getSupabaseClient();
  const { data } = await supabase.auth.getSession();
  if (!data.session?.user) return null;
  try {
    await checkWebSession(data.session.user.id);
  } catch {
    return null;
  }

  const { data: profileData, error: profErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', data.session.user.id)
    .single();

  if (profErr || !profileData) return null;
  const profile = profileData as unknown as Profile;
  if (!verifyAdminProfileAccess(profile).allowed) {
    await supabase.auth.signOut({ scope: 'local' });
    return null;
  }

  return {
    user: data.session.user,
    profile
  };
}

export async function signUpWebAdmin(params: {
  fullName: string;
  email: string;
  password: string;
  phone: string | null;
  scope: AdminProvisionScope | null | undefined;
  authorizerEmail: string;
  authorizerPassword: string;
}): Promise<{
  user: User | null;
  profile: Profile | null;
  assignedScope: AdminProvisionScope;
  pendingEmailConfirmation: boolean;
}> {
  if (!isValidAdminProvisionScope(params.scope)) {
    throw new Error('Please select a valid administrator role before creating the account.');
  }

  const current = await getInitialWebAdminSession();
  if (current?.profile.admin_scope !== 'super_admin') {
    throw new Error('Only a signed-in Super Admin may provision an administrator.');
  }
  // The provisioning helper signs into the new account to verify it. Keep that session isolated.
  const targetClient = createIsolatedAuthClient();
  const result = await provisionAdminAccountWithAuthorizer({
    newFullName: params.fullName,
    newEmail: params.email,
    newPassword: params.password,
    newPhone: params.phone,
    newScope: params.scope,
    authorizerEmail: params.authorizerEmail,
    authorizerPassword: params.authorizerPassword,
    targetClient
  }).finally(() => targetClient.auth.signOut({ scope: 'local' }));

  if (result.profile && !verifyAdminProfileAccess(result.profile).allowed) {
    throw new Error(
      `Account created as "${result.assignedScope}", but role verification failed.`
    );
  }

  return {
    user: result.user,
    profile: result.profile,
    assignedScope: result.assignedScope,
    pendingEmailConfirmation: result.pendingEmailConfirmation
  };
}

export async function signInWebAdmin(
  email: string,
  password: string,
  code = ''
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

  await checkWebSession(authData.user.id, code);
  const { data: profileData, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', authData.user.id)
    .single();

  if (profileError || !profileData) {
    await supabase.auth.signOut();
    throw new Error('Administrative role profile not found for this account.');
  }

  const profile = profileData as unknown as Profile;
  const check = verifyAdminProfileAccess(profile);
  if (!check.allowed) {
    await supabase.auth.signOut();
    throw new Error(check.reason || 'Access Denied.');
  }

  try {
    await logAdminAction(authData.user.id, 'ADMIN_LOGIN_SUCCESS', 'auth', authData.user.id, {
      email: authData.user.email,
      admin_scope: profile.admin_scope,
      timestamp: new Date().toISOString()
    });
  } catch {
    // Non-blocking audit log
  }

  return { user: authData.user, profile };
}

export async function signOutWebAdmin(userId?: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (userId) {
    try {
      await logAdminAction(userId, 'ADMIN_LOGOUT', 'auth', userId, {});
    } catch {
      // Non-blocking audit log
    }
  }
  await supabase.auth.signOut();
}

export { getAdminProvisionScopeLabel };
