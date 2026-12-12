import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { Profile } from '@quickcut/shared';
import {
  getSessionUser,
  SessionUser,
  setAuthAutoRefreshActive,
  signOutSession,
  subscribeToAuthChanges
} from '../services/authService';
import { unlinkDevice, requestNotificationPermissions } from '../services/notifications';
import { fetchUserProfile } from '../services/profileService';

export function useAuthSession() {
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const activeUserIdRef = useRef<string | null>(null);
  const profileSeqRef = useRef(0);

  const loadUserProfile = useCallback(async (userId: string) => {
    const reqSeq = ++profileSeqRef.current;
    activeUserIdRef.current = userId;
    setProfileError(null);
    try {
      const data = await fetchUserProfile(userId);
      if (reqSeq !== profileSeqRef.current || activeUserIdRef.current !== userId) {
        return;
      }
      setProfile(data);
    } catch (err) {
      if (reqSeq !== profileSeqRef.current || activeUserIdRef.current !== userId) {
        return;
      }
      const message = err instanceof Error ? err.message : 'Could not load profile';
      console.warn('Could not load profile:', err);
      setProfileError(message);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    requestNotificationPermissions();

    if (AppState.currentState === 'active') {
      setAuthAutoRefreshActive(true);
    }

    const appStateSub = AppState.addEventListener('change', nextState => {
      setAuthAutoRefreshActive(nextState === 'active');
    });

    const checkSession = async () => {
      try {
        const user = await getSessionUser();
        if (!isMounted) return;
        if (user) {
          if (activeUserIdRef.current !== user.id) {
            setProfile(null);
          }
          setSessionUser(user);
          await loadUserProfile(user.id);
        } else {
          activeUserIdRef.current = null;
          profileSeqRef.current += 1;
          setSessionUser(null);
          setProfile(null);
        }
      } catch (err) {
        console.warn('Session check error:', err);
      } finally {
        if (isMounted) {
          setAuthLoading(false);
        }
      }
    };

    checkSession();

    const unsubscribe = subscribeToAuthChanges(async user => {
      if (!isMounted) return;
      if (user) {
        if (activeUserIdRef.current !== user.id) {
          setProfile(null);
        }
        setSessionUser(user);
        await loadUserProfile(user.id);
      } else {
        activeUserIdRef.current = null;
        profileSeqRef.current += 1;
        setSessionUser(null);
        setProfile(null);
      }
      if (isMounted) {
        setAuthLoading(false);
      }
    });

    return () => {
      isMounted = false;
      appStateSub.remove();
      setAuthAutoRefreshActive(false);
      unsubscribe();
    };
  }, [loadUserProfile]);

  const completeAuthSession = useCallback(
    async (authenticatedUser?: SessionUser) => {
      if (authenticatedUser) {
        setSessionUser(authenticatedUser);
        await loadUserProfile(authenticatedUser.id);
        return;
      }
      const user = await getSessionUser();
      if (user) {
        setSessionUser(user);
        await loadUserProfile(user.id);
      }
    },
    [loadUserProfile]
  );

  const signOut = useCallback(async () => {
    try {
      await unlinkDevice();
      await signOutSession();
    } catch (err) {
      console.warn('Sign out error:', err);
    } finally {
      activeUserIdRef.current = null;
      profileSeqRef.current += 1;
      setSessionUser(null);
      setProfile(null);
      setProfileError(null);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!sessionUser) return;
    await loadUserProfile(sessionUser.id);
  }, [loadUserProfile, sessionUser]);

  return {
    sessionUser,
    profile,
    setProfile,
    authLoading,
    profileError,
    refreshProfile,
    completeAuthSession,
    signOut
  };
}
