import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createIsolatedAuthClient, getSupabaseClient } from '../supabase/client';
import type { Database } from '../types/database';
import type { Profile } from '../types/models';

export type AdminProvisionScope =
  | 'super_admin'
  | 'operations_admin'
  | 'finance_admin'
  | 'support_admin'
  | 'account_admin'
  | 'analytics_admin';

export const ADMIN_PROVISION_SCOPES: readonly { key: AdminProvisionScope; label: string }[] = [
  { key: 'super_admin', label: 'Super Admin' },
  { key: 'operations_admin', label: 'Operations Admin' },
  { key: 'finance_admin', label: 'Finance Admin' },
  { key: 'support_admin', label: 'Support Admin' },
  { key: 'account_admin', label: 'Account Admin' },
  { key: 'analytics_admin', label: 'Analytics Admin' }
];

export interface ProvisionAdminWithAuthorizerParams {
  newFullName: string;
  newEmail: string;
  newPassword: string;
  newPhone?: string | null;
  newScope?: AdminProvisionScope;
  authorizerEmail: string;
  authorizerPassword: string;
  targetClient?: SupabaseClient<Database>;
}

export interface ProvisionAdminWithAuthorizerResult {
  userId: string;
  user: User | null;
  profile: Profile | null;
  pendingEmailConfirmation: boolean;
}

/**
 * Creates a new administrator account securely via an authorizing Super Admin's
 * credentials, preserving database triggers that restrict public signups to customers.
 */
export async function provisionAdminAccountWithAuthorizer(
  params: ProvisionAdminWithAuthorizerParams
): Promise<ProvisionAdminWithAuthorizerResult> {
  const cleanName = params.newFullName.trim();
  const cleanNewEmail = params.newEmail.trim();
  const cleanPhone = params.newPhone?.trim() || null;
  const cleanAuthorizerEmail = params.authorizerEmail.trim();
  const requestedScope = params.newScope ?? 'super_admin';

  if (!cleanName) {
    throw new Error('Please enter the new administrator full name.');
  }
  if (!cleanNewEmail || !params.newPassword) {
    throw new Error('Please enter an email and password for the new administrator account.');
  }
  if (params.newPassword.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }
  if (!cleanAuthorizerEmail || !params.authorizerPassword) {
    throw new Error(
      'Authorizing Super Admin email and password are required to create a new administrator.'
    );
  }

  const authorizerClient = createIsolatedAuthClient();
  const signupClient = createIsolatedAuthClient();

  try {
    const { data: authRes, error: authErr } = await authorizerClient.auth.signInWithPassword({
      email: cleanAuthorizerEmail,
      password: params.authorizerPassword
    });
    if (authErr || !authRes.user) {
      throw new Error(
        authErr?.message || 'Authorizing Super Admin credentials could not be verified.'
      );
    }

    const rpcAuthClient = authorizerClient as unknown as {
      rpc: (
        fn: string,
        args?: Record<string, unknown>
      ) => Promise<{ data: unknown; error: { message?: string } | null }>;
    };

    const { data: isAdminData, error: isAdminErr } = await rpcAuthClient.rpc('is_admin');
    if (isAdminErr || isAdminData !== true) {
      throw new Error('The authorizing account does not have active administrator privileges.');
    }

    const { data: signUpData, error: signUpError } = await signupClient.auth.signUp({
      email: cleanNewEmail,
      password: params.newPassword,
      options: {
        data: {
          full_name: cleanName,
          phone: cleanPhone,
          role: 'customer'
        }
      }
    });

    if (signUpError) {
      throw new Error(signUpError.message || 'Could not create auth account.');
    }

    if (signUpData.user?.identities && signUpData.user.identities.length === 0) {
      throw new Error('An account with this email already exists.');
    }

    const createdUserId = signUpData.user?.id || signUpData.session?.user?.id;
    if (!createdUserId) {
      throw new Error('Registration did not return a user ID. Please try again.');
    }

    const { data: roleRes, error: roleErr } = await rpcAuthClient.rpc('admin_set_user_role', {
      p_user_id: createdUserId,
      p_new_role: 'admin'
    });
    const rolePayload = roleRes as { success?: boolean; message?: string } | null;
    if (roleErr || rolePayload?.success === false) {
      throw new Error(
        roleErr?.message ||
          rolePayload?.message ||
          'Account created, but assigning administrator role failed.'
      );
    }

    if (requestedScope !== 'super_admin') {
      await rpcAuthClient
        .rpc('admin_set_admin_scope', {
          p_user_id: createdUserId,
          p_scope: requestedScope
        })
        .catch(() => undefined);
    }

    try {
      const auditClient = authorizerClient as unknown as {
        from: (t: 'audit_logs') => {
          insert: (row: Record<string, unknown>) => Promise<unknown>;
        };
      };
      await auditClient.from('audit_logs').insert({
        user_id: authRes.user.id,
        action: 'ACCOUNT_PROVISIONED_BY_ADMIN',
        entity_type: 'profiles',
        entity_id: createdUserId,
        payload: {
          user_name: cleanName,
          email: cleanNewEmail,
          role: 'admin',
          admin_scope: requestedScope,
          via: 'admin_login'
        }
      });
    } catch {
      // Non-blocking audit record
    }

    const appClient = params.targetClient ?? getSupabaseClient();
    const { data: signInData, error: signInErr } = await appClient.auth.signInWithPassword({
      email: cleanNewEmail,
      password: params.newPassword
    });

    if (signInErr || !signInData.user) {
      if (signInErr?.message && /confirm/i.test(signInErr.message)) {
        return {
          userId: createdUserId,
          user: null,
          profile: null,
          pendingEmailConfirmation: true
        };
      }
      return {
        userId: createdUserId,
        user: null,
        profile: null,
        pendingEmailConfirmation: false
      };
    }

    const { data: profData } = await appClient
      .from('profiles')
      .select('*')
      .eq('id', signInData.user.id)
      .maybeSingle();

    return {
      userId: createdUserId,
      user: signInData.user,
      profile: (profData as unknown as Profile | null) ?? {
        id: createdUserId,
        role: 'admin',
        full_name: cleanName,
        phone: cleanPhone,
        avatar_url: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      },
      pendingEmailConfirmation: false
    };
  } finally {
    await Promise.allSettled([authorizerClient.auth.signOut(), signupClient.auth.signOut()]);
  }
}
