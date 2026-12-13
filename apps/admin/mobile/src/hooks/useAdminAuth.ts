import { useCallback, useEffect, useState } from 'react';
import type { AdminProvisionScope } from '@quickcut/shared';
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
    if (!email.trim() || !password.trim()) {
      setAuthError('Please enter admin email and password.');
      return false;
    }

    setLoggingIn(true);
    try {
      const verified = await signInVerifiedAdmin(email, password);
      setAdminUser(verified);
      return true;
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed');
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
    }): Promise<boolean> => {
      setAuthError(null);
      setAuthSuccess(null);
      setLoggingIn(true);
      try {
        const res = await signUpVerifiedAdmin(params);
        if (res.adminUser) {
          setAdminUser(res.adminUser);
          return true;
        }
        setAuthSuccess(
          res.pendingEmailConfirmation
            ? 'Admin account created! Confirm the email link, then sign in.'
            : 'Admin account created! You can now sign in below.'
        );
        return false;
      } catch (err: unknown) {
        setAuthError(err instanceof Error ? err.message : 'Account creation failed');
        return false;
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
    signIn,
    signUp,
    signOut
  };
}
