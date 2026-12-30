import { useCallback, useEffect, useMemo, useState } from 'react';
import { trimlyAlert } from '@quickcut/ui';
import { Share } from 'react-native';
import {
  mapSupabaseAuthError,
  parseAndFormatShopTime,
  type SalonType,
  Service,
  Shop
} from '@quickcut/shared';
import { OwnerTabKey } from '../constants/owner';
import {
  DEFAULT_OWNER_SETTINGS,
  loadOwnerSettings,
  type OwnerSettings,
  saveOwnerSettings
} from '../services/ownerSettingsService';
import {
  AuthSignUpPayload,
  checkOwnerSession,
  LatLngPoint,
  OwnerUser,
  signInOwnerWithPassword,
  signOutOwnerSession,
  signUpOwnerAndShop,
  updateOwnerPersonalProfile
} from '../services/ownerAuthService';
import {
  createOwnerShop,
  saveOwnerSalonProfileAndFacilities,
  toggleOwnerShopQueuePaused,
  updateOwnerShopDetails,
  updateOwnerShopLocation
} from '../services/ownerShopService';
import { addOwnerWalkinCustomer } from '../services/ownerOperationsService';
import { useOwnerData } from './useOwnerData';
import { useOwnerOpsActions } from './useOwnerOpsActions';

export type OwnerSubScreen =
  | null
  | 'wallet'
  | 'reports'
  | 'expenses'
  | 'settlements'
  | 'salaries'
  | 'salon_settings'
  | 'invitation_history'
  | 'edit_profile'
  | 'my_salons';

export interface IssuedStaffCredentials {
  name: string;
  email: string;
  password: string;
  role: string;
  shopName: string;
}

export function useOwnerApp() {
  const [ownerUser, setOwnerUser] = useState<OwnerUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loggingIn, setLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingShopRecovery, setPendingShopRecovery] = useState<{
    draft?: Partial<AuthSignUpPayload>;
    error?: string | null;
  } | null>(null);
  const [activeTab, setActiveTabState] = useState<OwnerTabKey>('home');
  const [subScreen, setSubScreen] = useState<OwnerSubScreen>(null);
  const [settings, setSettings] = useState<OwnerSettings>(DEFAULT_OWNER_SETTINGS);
  const [scrollToLocationSignal, setScrollToLocationSignal] = useState(0);
  const [openHolidaysSignal, setOpenHolidaysSignal] = useState(0);

  const setActiveTab = useCallback((tab: OwnerTabKey) => {
    setSubScreen(null);
    setActiveTabState(tab);
  }, []);

  useEffect(() => {
    let alive = true;
    void loadOwnerSettings().then(loaded => {
      if (alive) setSettings(loaded);
    });
    return () => {
      alive = false;
    };
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<OwnerSettings>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch };
      void saveOwnerSettings(next);
      return next;
    });
  }, []);

  const [addShopVisible, setAddShopVisible] = useState(false);
  const [editingShop, setEditingShop] = useState<Shop | null>(null);
  const [serviceModalVisible, setServiceModalVisible] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [staffModalVisible, setStaffModalVisible] = useState(false);
  const [walkinModalVisible, setWalkinModalVisible] = useState(false);
  const [issuedCredentials, setIssuedCredentials] = useState<IssuedStaffCredentials | null>(null);

  const data = useOwnerData(ownerUser);

  useEffect(() => {
    const init = async () => {
      try {
        setAuthLoading(true);
        const user = await checkOwnerSession();
        if (user) setOwnerUser(user);
      } catch {
        // Stay safely on sign-in screen
      } finally {
        setAuthLoading(false);
      }
    };
    void init();
  }, []);

  const handleSignIn = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      if (!email.trim() || !password) {
        const msg = 'Please enter both email and password.';
        setAuthError(msg);
        return { ok: false, error: msg };
      }

      setLoggingIn(true);
      setAuthError(null);
      try {
        const user = await signInOwnerWithPassword(email, password);
        setActiveTab('home');
        setOwnerUser(user);
        return { ok: true };
      } catch (err: unknown) {
        const msg = mapSupabaseAuthError(err, { context: 'signin' });
        setAuthError(msg);
        return { ok: false, error: msg };
      } finally {
        setLoggingIn(false);
      }
    },
    [setActiveTab]
  );

  const handleSignUp = useCallback(
    async (
      payload: AuthSignUpPayload
    ): Promise<{ ok: boolean; error?: string; needsEmailConfirmation?: boolean }> => {
      const formattedOpen = parseAndFormatShopTime(payload.openingTime) || '09:00:00';
      const formattedClose = parseAndFormatShopTime(payload.closingTime) || '21:00:00';

      setLoggingIn(true);
      setAuthError(null);
      setPendingShopRecovery(null);
      try {
        const res = await signUpOwnerAndShop({
          ...payload,
          openingTime: formattedOpen,
          closingTime: formattedClose
        });
        if (res.alreadyExists) {
          const msg =
            'Unable to complete registration. If you already have an account, try signing in or resetting your password.';
          setAuthError(msg);
          return { ok: false, error: msg };
        }
        if (res.needsEmailConfirmation) {
          return { ok: true, needsEmailConfirmation: true };
        }
        if (res.ownerUser) {
          setActiveTab('home');
          setOwnerUser(res.ownerUser);
          if (res.createdShop) {
            data.setShops([res.createdShop]);
            data.setActiveShopId(res.createdShop.id);
            trimlyAlert(
              'Account & Shop Created!',
              `Welcome, ${payload.fullName.trim()}! Your shop "${payload.shopName.trim()}" has been registered and submitted for admin approval.`
            );
          } else if (res.shopCreationError) {
            setPendingShopRecovery({
              draft: res.pendingShopDraft ?? payload,
              error: res.shopCreationError
            });
          }
          return { ok: true };
        }
        const fallbackErr = 'Registration failed. Please try again.';
        setAuthError(fallbackErr);
        return { ok: false, error: fallbackErr };
      } catch (err: unknown) {
        const msg = mapSupabaseAuthError(err, { context: 'signup' });
        setAuthError(msg);
        return { ok: false, error: msg };
      } finally {
        setLoggingIn(false);
      }
    },
    [data, setActiveTab]
  );

  const handleSignOut = useCallback(async () => {
    await signOutOwnerSession();
    setOwnerUser(null);
    setPendingShopRecovery(null);
    data.resetAllData();
    setActiveTab('home');
  }, [data, setActiveTab]);

  const createAdditionalShop = useCallback(
    async (values: {
      name: string;
      salon_type?: SalonType | null;
      address: string;
      phone: string | null;
      opening_time?: string;
      closing_time?: string;
      latitude: number | null;
      longitude: number | null;
    }) => {
      if (!ownerUser) return { ok: false, error: 'Not signed in.' };
      try {
        const created = await createOwnerShop(ownerUser.id, values);
        setPendingShopRecovery(null);
        data.setShops(prev => [created, ...prev]);
        data.selectShop(created.id);
        setAddShopVisible(false);
        trimlyAlert('Shop Submitted', `"${values.name}" has been submitted for admin approval!`);
        return { ok: true };
      } catch (err: unknown) {
        return {
          ok: false,
          error: mapSupabaseAuthError(err, { context: 'shop' })
        };
      }
    },
    [data, ownerUser]
  );

  const handleToggleQueuePause = useCallback(async () => {
    if (!data.activeShop) return;
    const nextState = !data.activeShop.is_queue_paused;
    try {
      await toggleOwnerShopQueuePaused(data.activeShop.id, nextState);
      data.setShops(prev =>
        prev.map(s => (s.id === data.activeShop?.id ? { ...s, is_queue_paused: nextState } : s))
      );
      trimlyAlert(
        nextState ? 'Queue Paused' : 'Queue Resumed',
        `Live customer queue for "${data.activeShop.name}" is now ${nextState ? 'paused' : 'open'}.`
      );
    } catch (err: unknown) {
      trimlyAlert('Error', err instanceof Error ? err.message : 'Failed to toggle queue.');
    }
  }, [data]);

  const handleSaveShopDetails = useCallback(
    async (values: {
      name: string;
      address: string;
      phone: string | null;
      opening_time: string;
      closing_time: string;
      city?: string | null;
      district?: string | null;
      queue_capacity?: number | null;
      emergency_closed?: boolean;
      offer_label?: string | null;
      weekly_holidays?: number[];
      salon_type?: SalonType | null;
      supports_live_queue?: boolean;
      supports_appointments?: boolean;
      supports_walkins?: boolean;
      private_room_available?: boolean;
      facilities?: Record<string, boolean>;
    }) => {
      if (!editingShop || !ownerUser) {
        return { ok: false, error: 'No shop selected.' };
      }
      try {
        const updated = await updateOwnerShopDetails(editingShop.id, ownerUser.id, values);
        const classificationRes = await saveOwnerSalonProfileAndFacilities(editingShop.id, {
          salon_type: values.salon_type,
          supports_live_queue: values.supports_live_queue,
          supports_appointments: values.supports_appointments,
          supports_walkins: values.supports_walkins,
          private_room_available: values.private_room_available,
          facilities: values.facilities
        });
        const mergedUpdated: Shop = {
          ...updated,
          salon_type:
            (classificationRes.salon_type as SalonType | null | undefined) ?? updated.salon_type,
          pending_salon_type:
            (classificationRes.pending_salon_type as SalonType | null | undefined) ?? null,
          salon_type_confirmed: Boolean(
            classificationRes.salon_type || updated.salon_type_confirmed
          ),
          supports_live_queue: values.supports_live_queue ?? updated.supports_live_queue,
          supports_appointments: values.supports_appointments ?? updated.supports_appointments,
          supports_walkins: values.supports_walkins ?? updated.supports_walkins,
          private_room_available: values.private_room_available ?? updated.private_room_available
        };
        data.setShops(prev => prev.map(s => (s.id === mergedUpdated.id ? mergedUpdated : s)));
        setEditingShop(null);
        return { ok: true };
      } catch (err: unknown) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Could not update shop details.'
        };
      }
    },
    [data, editingShop, ownerUser]
  );

  const handleSaveShopLocation = useCallback(
    async (shopId: string, coords: LatLngPoint) => {
      if (!ownerUser) return { ok: false, error: 'Not signed in.' };
      try {
        const updated = await updateOwnerShopLocation(shopId, ownerUser.id, coords);
        data.setShops(prev => prev.map(s => (s.id === updated.id ? updated : s)));
        return { ok: true };
      } catch (err: unknown) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Could not save shop location.'
        };
      }
    },
    [data, ownerUser]
  );

  const handleSavePersonalDetails = useCallback(
    async (updates: { full_name: string; phone: string | null }) => {
      if (!ownerUser) return { ok: false, error: 'Not signed in.' };
      try {
        const updated = await updateOwnerPersonalProfile(ownerUser.id, updates);
        data.setOwnerProfile(updated);
        setOwnerUser(prev =>
          prev ? { ...prev, name: updated.full_name || updates.full_name } : prev
        );
        return { ok: true };
      } catch (err: unknown) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Could not save personal details.'
        };
      }
    },
    [data, ownerUser]
  );

  const handleOwnerAddWalkin = useCallback(
    async (submission: {
      guestName: string;
      serviceId: string;
      serviceIds?: string[];
      customerId?: string | null;
    }) => {
      if (!data.activeShop) return;
      await addOwnerWalkinCustomer(data.activeShop.id, submission);
      await data.loadOwnerData({ silent: true });
    },
    [data]
  );

  const handleShareActiveReferral = useCallback(async () => {
    if (!data.activeShop) return;
    const code =
      data.activeShop.referral_code ||
      data.ownerProfile?.referral_code ||
      `${data.activeShop.name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}2026`;
    try {
      await Share.share({
        message: `Join ${data.activeShop.name} on Trimmly! Use shop referral code ${code} during sign-up.`
      });
    } catch {
      trimlyAlert('Share Failed', 'Could not open share dialog.');
    }
  }, [data.activeShop, data.ownerProfile]);

  const ops = useOwnerOpsActions({
    ownerUser,
    activeShop: data.activeShop,
    editingService,
    loadOwnerData: data.loadOwnerData,
    setBarbers: data.setBarbers,
    setStaffList: data.setStaffList,
    setServices: data.setServices,
    setServiceModalVisible,
    setEditingService,
    setStaffModalVisible,
    setIssuedCredentials
  });

  const waitingBadgeCount = useMemo(
    () => data.activeQueueEntries.filter(q => q.status === 'waiting').length,
    [data.activeQueueEntries]
  );

  return {
    ownerUser,
    authLoading,
    loggingIn,
    authError,
    setAuthError,
    pendingShopRecovery,
    activeTab,
    setActiveTab,
    subScreen,
    setSubScreen,
    settings,
    handleUpdateSettings,
    scrollToLocationSignal,
    triggerScrollToLocation: () => setScrollToLocationSignal(n => n + 1),
    clearScrollToLocation: () => setScrollToLocationSignal(0),
    openHolidaysSignal,
    triggerOpenHolidays: () => setOpenHolidaysSignal(n => n + 1),
    clearOpenHolidays: () => setOpenHolidaysSignal(0),
    addShopVisible,
    setAddShopVisible,
    editingShop,
    setEditingShop,
    serviceModalVisible,
    setServiceModalVisible,
    editingService,
    setEditingService,
    staffModalVisible,
    setStaffModalVisible,
    walkinModalVisible,
    setWalkinModalVisible,
    issuedCredentials,
    setIssuedCredentials,
    waitingBadgeCount,
    ...data,
    ...ops,
    handleSignIn,
    handleSignUp,
    handleSignOut,
    createAdditionalShop,
    handleToggleQueuePause,
    handleSaveShopDetails,
    handleSaveShopLocation,
    handleSavePersonalDetails,
    handleOwnerAddWalkin,
    handleShareActiveReferral
  };
}
