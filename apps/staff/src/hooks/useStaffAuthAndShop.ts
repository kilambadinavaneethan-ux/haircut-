import { useCallback, useEffect, useState } from 'react';
import { trimlyAlert } from '@quickcut/ui';

import { Profile, RedeemShopJoinCodeResult, Service, Shop } from '@quickcut/shared';
import { StaffTabKey } from '../constants/staff';
import {
  getStaffSessionUser,
  signOutStaffSession,
  StaffSessionUser,
  subscribeToStaffAuthChanges
} from '../services/authService';
import {
  leaveStaffShop,
  loadShopStats,
  loadStaffShopContext,
  StaffNumbers,
  updateStaffProfile
} from '../services/staffShopService';

const DEFAULT_NUMBERS: StaffNumbers = {
  servedToday: 0,
  servedThisWeek: 0,
  servedThisMonth: 0,
  avgServiceMinutes: null,
  isShopTotal: true
};

export function useStaffAuthAndShop() {
  const [sessionUser, setSessionUser] = useState<StaffSessionUser | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [assignedShop, setAssignedShop] = useState<Shop | null>(null);
  const [staffRole, setStaffRole] = useState<string>('barber');
  const [myBarberId, setMyBarberId] = useState<string | null>(null);
  const [myBarberName, setMyBarberName] = useState<string | null>(null);
  const [myBarberIsActive, setMyBarberIsActive] = useState<boolean>(true);
  const [activeBreakKind, setActiveBreakKind] = useState<'break' | 'shift_end' | null>(null);
  const [shopStaffCreatedAt, setShopStaffCreatedAt] = useState<string | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [authLoading, setAuthLoading] = useState(true);
  const [stationError, setStationError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<StaffTabKey>('home');

  const [activeBarbersCount, setActiveBarbersCount] = useState<number>(1);
  const [servedTodayCount, setServedTodayCount] = useState<number>(0);
  const [staffNumbers, setStaffNumbers] = useState<StaffNumbers>(DEFAULT_NUMBERS);
  const [isQueuePaused, setIsQueuePaused] = useState(false);
  const [staffReferralCode, setStaffReferralCode] = useState<string | null>(null);
  const [referralCount, setReferralCount] = useState<number>(0);

  const clearShopScopedState = useCallback(() => {
    setAssignedShop(null);
    setMyBarberId(null);
    setMyBarberName(null);
    setMyBarberIsActive(true);
    setActiveBreakKind(null);
    setShopStaffCreatedAt(null);
    setServices([]);
    setServedTodayCount(0);
    setStaffNumbers(DEFAULT_NUMBERS);
    setActiveBarbersCount(1);
    setIsQueuePaused(false);
    setStaffReferralCode(null);
    setReferralCount(0);
  }, []);

  const loadShop = useCallback(
    async (userId: string) => {
      setStationError(null);
      try {
        const ctx = await loadStaffShopContext(userId);
        if (ctx.profile) setProfile(ctx.profile);
        setStaffRole(ctx.staffRole);
        setShopStaffCreatedAt(ctx.shopStaffCreatedAt);
        setMyBarberId(ctx.myBarberId);
        setMyBarberName(ctx.myBarberName);
        setMyBarberIsActive(ctx.myBarberIsActive);
        setActiveBreakKind(ctx.activeBreakKind);
        setStaffReferralCode(ctx.staffReferralCode);
        setReferralCount(ctx.referralCount);

        if (ctx.assignedShop) {
          setAssignedShop(ctx.assignedShop);
          setIsQueuePaused(!!ctx.assignedShop.is_queue_paused);
          setServices(ctx.services);
          setActiveBarbersCount(ctx.stats.activeBarbersCount);
          setServedTodayCount(ctx.stats.servedTodayCount);
          setStaffNumbers(ctx.stats.staffNumbers);
        } else {
          clearShopScopedState();
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not load shop assignment';
        console.warn('Error loading staff shop:', err);
        setStationError(msg);
        clearShopScopedState();
      }
    },
    [clearShopScopedState]
  );

  useEffect(() => {
    const checkSession = async () => {
      try {
        const user = await getStaffSessionUser();
        if (user) {
          setSessionUser(user);
          await loadShop(user.id);
        } else {
          setSessionUser(null);
          setProfile(null);
          clearShopScopedState();
        }
      } catch (err) {
        console.warn('Session error:', err);
      } finally {
        setAuthLoading(false);
      }
    };

    checkSession();

    const unsubscribe = subscribeToStaffAuthChanges(async user => {
      if (user) {
        setSessionUser(user);
        setActiveTab('home');
        await loadShop(user.id);
      } else {
        setSessionUser(null);
        setProfile(null);
        clearShopScopedState();
      }
      setAuthLoading(false);
    });

    return unsubscribe;
  }, [clearShopScopedState, loadShop]);

  const refreshStats = useCallback(async () => {
    if (!assignedShop) return;
    try {
      const stats = await loadShopStats(assignedShop.id, myBarberId);
      setActiveBarbersCount(stats.activeBarbersCount);
      setServedTodayCount(stats.servedTodayCount);
      setStaffNumbers(stats.staffNumbers);
    } catch (err) {
      console.warn('Error loading shop stats:', err);
    }
  }, [assignedShop, myBarberId]);

  const handleUpdateProfile = useCallback(
    async (updates: { full_name: string; phone: string | null }) => {
      if (!sessionUser) return false;
      try {
        const updated = await updateStaffProfile(sessionUser.id, updates);
        if (!updated) return false;
        setProfile(updated);
        return true;
      } catch {
        return false;
      }
    },
    [sessionUser]
  );

  const handleShopSwitchSuccess = useCallback(
    async (result: RedeemShopJoinCodeResult) => {
      if (!sessionUser) return;
      clearShopScopedState();
      await loadShop(sessionUser.id);
      setActiveTab('home');
      trimlyAlert('Shop Updated', `You're now at ${result.shop_name || 'your new shop'}`);
    },
    [clearShopScopedState, loadShop, sessionUser]
  );

  const handleSignOut = useCallback(async () => {
    await signOutStaffSession();
    setSessionUser(null);
    setProfile(null);
    clearShopScopedState();
    setActiveTab('home');
  }, [clearShopScopedState]);

  const handleLeaveShop = useCallback(async () => {
    if (!assignedShop) return;
    const prevShopName = assignedShop.name;
    try {
      await leaveStaffShop(assignedShop.id);
      clearShopScopedState();
      setActiveTab('home');
      trimlyAlert(
        'Left Shop',
        `You have left ${prevShopName}. Your staff account stays active and you can join another shop anytime.`
      );
    } catch (err: unknown) {
      trimlyAlert('Could Not Leave Shop', err instanceof Error ? err.message : 'Please try again.');
    }
  }, [assignedShop, clearShopScopedState]);

  const handleLoginSuccess = useCallback(async () => {
    const user = await getStaffSessionUser();
    if (user) {
      setSessionUser(user);
      setActiveTab('home');
      await loadShop(user.id);
    }
  }, [loadShop]);

  return {
    sessionUser,
    profile,
    assignedShop,
    setAssignedShop,
    staffRole,
    myBarberId,
    myBarberName,
    myBarberIsActive,
    activeBreakKind,
    shopStaffCreatedAt,
    services,
    authLoading,
    stationError,
    activeTab,
    setActiveTab,
    activeBarbersCount,
    servedTodayCount,
    staffNumbers,
    isQueuePaused,
    setIsQueuePaused,
    staffReferralCode,
    referralCount,
    loadShop,
    refreshStats,
    handleUpdateProfile,
    handleShopSwitchSuccess,
    handleLeaveShop,
    handleSignOut,
    handleLoginSuccess
  };
}
