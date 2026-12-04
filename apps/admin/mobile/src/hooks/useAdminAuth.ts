import { useCallback, useEffect, useState } from 'react';
import { AdminUser } from '../constants/admin';
import {
  getVerifiedAdminSession,
  signInVerifiedAdmin,
  signOutAdmin
} from '../services/adminAuthService';

export function useAdminAuth() {
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loggingIn, setLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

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

  const signOut = useCallback(async () => {
    await signOutAdmin();
    setAdminUser(null);
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  return {
    adminUser,
    authLoading,
    loggingIn,
    authError,
    clearAuthError,
    signIn,
    signOut
  };
}
