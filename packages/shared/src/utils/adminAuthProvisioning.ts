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

const VALID_PROVISION_SCOPE_SET = new Set<string>(ADMIN_PROVISION_SCOPES.map(s => s.key));

export function isValidAdminProvisionScope(raw: unknown): raw is AdminProvisionScope {
  return typeof raw === 'string' && VALID_PROVISION_SCOPE_SET.has(raw.trim().toLowerCase());
}

export function getAdminProvisionScopeLabel(scope: AdminProvisionScope): string {
  return ADMIN_PROVISION_SCOPES.find(s => s.key === scope)?.label ?? scope;
}

export interface ProvisionAdminWithAuthorizerParams {
  newFullName: string;
  newEmail: string;
  newPassword: string;
  newPhone?: string | null;
  newScope: AdminProvisionScope | null | undefined;
  authorizerEmail: string;
  authorizerPassword: string;
  targetClient?: SupabaseClient<Database>;
}

export interface ProvisionAdminWithAuthorizerResult {
  userId: string;
  user: User | null;
  profile: Profile | null;
  assignedScope: AdminProvisionScope;
  pendingEmailConfirmation: boolean;
}

/**
 * Creates a new administrator account securely via an authorizing active Super Admin's
 * credentials. Never defaults to super_admin, never swallows RPC errors, and verifies
 * the exact persisted admin_scope in PostgreSQL before returning success.
 */
export async function provisionAdminAccountWithAuthorizer(
  params: ProvisionAdminWithAuthorizerParams
): Promise<ProvisionAdminWithAuthorizerResult> {
  const cleanName = params.newFullName.trim();
  const cleanNewEmail = params.newEmail.trim();
  const cleanPhone = params.newPhone?.trim() || null;
  const cleanAuthorizerEmail = params.authorizerEmail.trim();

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
  if (!isValidAdminProvisionScope(params.newScope)) {
    throw new Error('Please select a valid administrator role before creating the account.');
  }
  const requestedScope: AdminProvisionScope = params.newScope
    .trim()
    .toLowerCase() as AdminProvisionScope;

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

    const { data: authorizerProfile, error: authProfErr } = await authorizerClient
      .from('profiles')
      .select('role, admin_scope, account_state')
      .eq('id', authRes.user.id)
      .maybeSingle();

    const authProf = authorizerProfile as {
      role?: string;
      admin_scope?: string | null;
      account_state?: string;
    } | null;

    if (
      authProfErr ||
      !authProf ||
      authProf.role !== 'admin' ||
      (authProf.account_state ?? 'active') !== 'active' ||
      authProf.admin_scope !== 'super_admin'
    ) {
      throw new Error(
        'Only an active Super Admin can authorize creation of a new administrator account.'
      );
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

    const rpcAuthClient = authorizerClient as unknown as {
      rpc: (
        fn: string,
        args?: Record<string, unknown>
      ) => Promise<{ data: unknown; error: { message?: string; code?: string } | null }>;
    };

    // 1. Prefer atomic RPC (sets role='admin' AND admin_scope=requestedScope together)
    let provisionedAtomically = false;
    const atomicRes = await rpcAuthClient.rpc('admin_provision_admin_role', {
      p_user_id: createdUserId,
      p_scope: requestedScope
    });

    if (!atomicRes.error) {
      const payload = atomicRes.data as { success?: boolean; message?: string } | null;
      if (payload?.success === false) {
        throw new Error(payload.message || 'Failed to assign administrator role.');
      }
      provisionedAtomically = true;
    } else {
      const missingRpc =
        atomicRes.error.code === 'PGRST202' ||
        /admin_provision_admin_role/i.test(atomicRes.error.message || '');
      if (!missingRpc) {
        throw new Error(
          atomicRes.error.message || 'Failed to provision the requested administrator role.'
        );
      }
    }

    // 2. Fallback for databases where 20261219000001 has not been applied yet:
    //    strictly check BOTH RPC errors and NEVER silently swallow failures.
    if (!provisionedAtomically) {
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

      const { data: scopeRes, error: scopeErr } = await rpcAuthClient.rpc('admin_set_admin_scope', {
        p_user_id: createdUserId,
        p_scope: requestedScope
      });
      const scopePayload = scopeRes as { success?: boolean; message?: string } | null;
      if (scopeErr || scopePayload?.success === false) {
        throw new Error(
          scopeErr?.message ||
            scopePayload?.message ||
            `Failed to assign ${getAdminProvisionScopeLabel(requestedScope)} role. Run the latest RBAC migration in Supabase and retry.`
        );
      }
    }

    // 3. Strictly verify persisted role & admin_scope from the database BEFORE reporting success
    const { data: verifiedRow, error: verifyErr } = await authorizerClient
      .from('profiles')
      .select('*')
      .eq('id', createdUserId)
      .maybeSingle();

    const verifiedProfile = verifiedRow as unknown as Profile | null;
    const savedScope = verifiedProfile?.admin_scope?.trim().toLowerCase() ?? null;
    if (
      verifyErr ||
      !verifiedProfile ||
      verifiedProfile.role !== 'admin' ||
      savedScope !== requestedScope
    ) {
      throw new Error(
        `Role verification failed: expected "${requestedScope}", database returned "${savedScope ?? 'none'}". Account was not activated with the requested role.`
      );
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
          verified_scope: savedScope,
          via: 'admin_login'
        }
      });
    } catch {
      // Non-blocking secondary audit log (RPC already wrote authoritative audit entry)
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
          profile: verifiedProfile,
          assignedScope: requestedScope,
          pendingEmailConfirmation: true
        };
      }
      return {
        userId: createdUserId,
        user: null,
        profile: verifiedProfile,
        assignedScope: requestedScope,
        pendingEmailConfirmation: false
      };
    }

    return {
      userId: createdUserId,
      user: signInData.user,
      profile: verifiedProfile,
      assignedScope: requestedScope,
      pendingEmailConfirmation: false
    };
  } finally {
    await Promise.allSettled([authorizerClient.auth.signOut(), signupClient.auth.signOut()]);
  }
}
