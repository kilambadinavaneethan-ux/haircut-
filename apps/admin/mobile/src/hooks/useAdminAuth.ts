import { useCallback, useEffect, useState } from 'react';
import {
  type AdminProvisionScope,
  getAdminProvisionScopeLabel,
  mapSupabaseAuthError,
  normalizeIndianMobile
} from '@quickcut/shared';
import { AdminUser } from '../constants/admin';
import {
  getVerifiedAdminSession,
  signInVerifiedAdmin,
  signOutAdmin,
  signUpVerifiedAdmin
} from '../services/adminAuthService';

export function useAdminAuth() {
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loggingIn, setLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);

  useEffect(() => {
    const verifyInitialSession = async () => {
      try {
        setAuthLoading(true);
        const sessionAdmin = await getVerifiedAdminSession();
        setAdminUser(sessionAdmin);
      } catch {
        setAdminUser(null);
      } finally {
        setAuthLoading(false);
      }
    };

    void verifyInitialSession();
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<boolean> => {
    setAuthError(null);
    setAuthSuccess(null);
    if (!email.trim() || !password) {
      setAuthError('Please enter admin email and password.');
      return false;
    }

    setLoggingIn(true);
    try {
      const verified = await signInVerifiedAdmin(email, password);
      setAdminUser(verified);
      return true;
    } catch (err: unknown) {
      setAuthError(mapSupabaseAuthError(err, { context: 'signin' }));
      return false;
    } finally {
      setLoggingIn(false);
    }
  }, []);

  const signUp = useCallback(
    async (params: {
      fullName: string;
      email: string;
      password: string;
      phone?: string;
      scope: AdminProvisionScope;
      authorizerEmail: string;
      authorizerPassword: string;
    }): Promise<{ signedIn: boolean; shouldSwitchToSignIn?: boolean }> => {
      setAuthError(null);
      setAuthSuccess(null);
      setLoggingIn(true);
      try {
        const normalizedPhone = params.phone?.trim()
          ? normalizeIndianMobile(params.phone)
          : undefined;
        const res = await signUpVerifiedAdmin({
          ...params,
          phone: normalizedPhone ?? undefined
        });
        if (res.adminUser) {
          setAdminUser(res.adminUser);
          return { signedIn: true };
        }
        const roleLabel = getAdminProvisionScopeLabel(params.scope);
        setAuthSuccess(
          res.pendingEmailConfirmation
            ? `${roleLabel} account created successfully! Confirm the email link, then sign in.`
            : `${roleLabel} account created successfully! You can now sign in below.`
        );
        return { signedIn: false, shouldSwitchToSignIn: true };
      } catch (err: unknown) {
        setAuthError(mapSupabaseAuthError(err, { context: 'signup' }));
        return { signedIn: false, shouldSwitchToSignIn: false };
      } finally {
        setLoggingIn(false);
      }
    },
    []
  );

  const signOut = useCallback(async () => {
    await signOutAdmin();
    setAdminUser(null);
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const sessionAdmin = await getVerifiedAdminSession();
      setAdminUser(sessionAdmin);
    } catch {
      setAdminUser(null);
    }
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setAuthSuccess(null);
  }, []);

  return {
    adminUser,
    authLoading,
    loggingIn,
    authError,
    authSuccess,
    clearAuthError,
    refreshSession,
    signIn,
    signUp,
    signOut
  };
}
