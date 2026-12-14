import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Share } from 'react-native';
import { parseAndFormatShopTime, type SalonType, Service, Shop } from '@quickcut/shared';
import { OwnerTabKey } from '../constants/owner';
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
  const [activeTab, setActiveTab] = useState<OwnerTabKey>('home');
  const [scrollToLocationSignal, setScrollToLocationSignal] = useState(0);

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

  const handleSignIn = useCallback(async (email: string, password: string) => {
    if (!email.trim() || !password.trim()) {
      setAuthError('Please fill in both email and password.');
      return;
    }

    setLoggingIn(true);
    setAuthError(null);
    try {
      const user = await signInOwnerWithPassword(email, password);
      setActiveTab('home');
      setOwnerUser(user);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoggingIn(false);
    }
  }, []);

  const handleSignUp = useCallback(
    async (payload: AuthSignUpPayload) => {
      if (!payload.email.trim() || !payload.password.trim()) {
        setAuthError('Please fill in both email and password.');
        return;
      }
      if (!payload.fullName.trim()) {
        setAuthError('Please enter your full name.');
        return;
      }
      if (!payload.shopName.trim()) {
        setAuthError('Please enter your salon name.');
        return;
      }
      if (!payload.salonType) {
        setAuthError("Please select your salon type (Men's, Women's, or Unisex).");
        return;
      }
      if (!payload.shopAddress.trim()) {
        setAuthError('Please enter your salon address.');
        return;
      }
      const formattedOpen = parseAndFormatShopTime(payload.openingTime);
      if (!formattedOpen) {
        setAuthError('Opening time must be valid (e.g. 09:00 or 9:00 AM).');
        return;
      }
      const formattedClose = parseAndFormatShopTime(payload.closingTime);
      if (!formattedClose) {
        setAuthError('Closing time must be valid (e.g. 21:00 or 9:00 PM).');
        return;
      }
      if (payload.password.length < 6) {
        setAuthError('Password must be at least 6 characters.');
        return;
      }

      setLoggingIn(true);
      setAuthError(null);
      try {
        const res = await signUpOwnerAndShop({
          ...payload,
          openingTime: formattedOpen,
          closingTime: formattedClose
        });
        setActiveTab('home');
        setOwnerUser(res.ownerUser);
        if (res.createdShop) {
          data.setShops([res.createdShop]);
          data.setActiveShopId(res.createdShop.id);
        }
        Alert.alert(
          'Account & Shop Created!',
          `Welcome, ${payload.fullName.trim()}! Your shop "${payload.shopName.trim()}" has been registered and submitted for admin approval.`
        );
      } catch (err: unknown) {
        setAuthError(err instanceof Error ? err.message : 'Registration failed');
      } finally {
        setLoggingIn(false);
      }
    },
    [data]
  );

  const handleSignOut = useCallback(async () => {
    await signOutOwnerSession();
    setOwnerUser(null);
    data.resetAllData();
    setActiveTab('home');
  }, [data]);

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
        data.setShops(prev => [created, ...prev]);
        data.selectShop(created.id);
        setAddShopVisible(false);
        Alert.alert('Shop Submitted', `"${values.name}" has been submitted for admin approval!`);
        return { ok: true };
      } catch (err: unknown) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to register shop.'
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
      Alert.alert(
        nextState ? 'Queue Paused' : 'Queue Resumed',
        `Live customer queue for "${data.activeShop.name}" is now ${nextState ? 'paused' : 'open'}.`
      );
    } catch (err: unknown) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to toggle queue.');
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
        message: `Join ${data.activeShop.name} on QuickCut! Use shop referral code ${code} during sign-up.`
      });
    } catch {
      Alert.alert('Share Failed', 'Could not open share dialog.');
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
    activeTab,
    setActiveTab,
    scrollToLocationSignal,
    triggerScrollToLocation: () => setScrollToLocationSignal(n => n + 1),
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
