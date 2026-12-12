import { useCallback, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import type { AuditLog, Profile, QueueEntry, Service, Shop, SupportTicket } from '@quickcut/shared';
import { AdminNavigationTab } from '../utils/anomalyDetector';
import { getInitialWebAdminSession, signOutWebAdmin } from '../services/adminWebAuthService';
import {
  fetchAdminWebPlatformData,
  subscribeToAdminPlatformRealtime
} from '../services/adminWebDataService';

export function useAdminWebDashboard() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [currentProfile, setCurrentProfile] = useState<Profile | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [activeTab, setActiveTab] = useState<AdminNavigationTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [confirmSignOutOpen, setConfirmSignOutOpen] = useState(false);

  const [shops, setShops] = useState<Shop[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [queueEntries, setQueueEntries] = useState<QueueEntry[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  useEffect(() => {
    const checkInitialSession = async () => {
      try {
        const session = await getInitialWebAdminSession();
        if (session) {
          setCurrentUser(session.user);
          setCurrentProfile(session.profile);
        } else {
          setCurrentUser(null);
          setCurrentProfile(null);
        }
      } catch (err) {
        console.warn('Session verification fallback:', err);
      } finally {
        setAuthChecking(false);
      }
    };

    void checkInitialSession();
  }, []);

  const loadPlatformData = useCallback(async () => {
    try {
      const bundle = await fetchAdminWebPlatformData();
      setShops(bundle.shops);
      setProfiles(bundle.profiles);
      setServices(bundle.services);
      setQueueEntries(bundle.queueEntries);
      setTickets(bundle.tickets);
      setLogs(bundle.logs);
    } catch (err) {
      console.warn('Supabase data load error:', err);
    }
  }, []);

  useEffect(() => {
    if (currentUser && currentProfile) {
      void loadPlatformData();
    }
  }, [currentUser, currentProfile, loadPlatformData]);

  useEffect(() => {
    if (!currentUser) return;
    return subscribeToAdminPlatformRealtime({
      onQueueInsert: entry => setQueueEntries(prev => [entry, ...prev]),
      onQueueUpdate: entry =>
        setQueueEntries(prev => prev.map(item => (item.id === entry.id ? entry : item))),
      onShopUpdate: shop => setShops(prev => prev.map(s => (s.id === shop.id ? shop : s))),
      onAuditInsert: log => setLogs(prev => [log, ...prev]),
      onConnectionChange: setRealtimeConnected
    });
  }, [currentUser]);

  const handleLoginSuccess = useCallback((user: User, profile: Profile) => {
    setCurrentUser(user);
    setCurrentProfile(profile);
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOutWebAdmin(currentUser?.id);
    setCurrentUser(null);
    setCurrentProfile(null);
    setConfirmSignOutOpen(false);
  }, [currentUser?.id]);

  const handleShopUpdated = useCallback(
    (updated: Shop) => {
      setShops(prev => prev.map(s => (s.id === updated.id ? updated : s)));
      const localLog: AuditLog = {
        id: `local-log-${Date.now()}`,
        user_id: currentUser?.id || 'admin',
        action: `SHOP_${updated.status.toUpperCase()}`,
        entity_type: 'shops',
        entity_id: updated.id,
        payload: { shop_name: updated.name, status: updated.status },
        ip_address: 'admin-console',
        created_at: new Date().toISOString()
      };
      setLogs(prev => [localLog, ...prev]);
    },
    [currentUser?.id]
  );

  const handleProfileUpdated = useCallback(
    (updated: Profile) => {
      setProfiles(prev => prev.map(p => (p.id === updated.id ? updated : p)));
      const localLog: AuditLog = {
        id: `local-log-${Date.now()}`,
        user_id: currentUser?.id || 'admin',
        action: 'PROFILE_ROLE_UPDATED',
        entity_type: 'profiles',
        entity_id: updated.id,
        payload: { full_name: updated.full_name, role: updated.role },
        ip_address: 'admin-console',
        created_at: new Date().toISOString()
      };
      setLogs(prev => [localLog, ...prev]);
    },
    [currentUser?.id]
  );

  const handleProfileDeleted = useCallback(
    (deletedProfile: Profile) => {
      setProfiles(prev => prev.filter(p => p.id !== deletedProfile.id));
      const localLog: AuditLog = {
        id: `local-log-${Date.now()}`,
        user_id: currentUser?.id || 'admin',
        action: 'ACCOUNT_DELETED_BY_ADMIN',
        entity_type: 'profiles',
        entity_id: deletedProfile.id,
        payload: { full_name: deletedProfile.full_name, role: deletedProfile.role },
        ip_address: 'admin-console',
        created_at: new Date().toISOString()
      };
      setLogs(prev => [localLog, ...prev]);
    },
    [currentUser?.id]
  );

  const handleTicketUpdated = useCallback((updated: SupportTicket) => {
    setTickets(prev => prev.map(t => (t.id === updated.id ? updated : t)));
  }, []);

  const handleSuspendShopFromAnomaly = useCallback(
    (shopId: string) => {
      const targetShop = shops.find(s => s.id === shopId);
      if (!targetShop) return;
      handleShopUpdated({
        ...targetShop,
        status: 'suspended',
        updated_at: new Date().toISOString()
      });
      setBannerNotice(
        `Barbershop "${targetShop.name}" has been placed in suspended status pending compliance inquiry.`
      );
      setTimeout(() => setBannerNotice(null), 6000);
    },
    [handleShopUpdated, shops]
  );

  return {
    currentUser,
    currentProfile,
    authChecking,
    activeTab,
    setActiveTab,
    mobileMenuOpen,
    setMobileMenuOpen,
    notificationsOpen,
    setNotificationsOpen,
    confirmSignOutOpen,
    setConfirmSignOutOpen,
    shops,
    profiles,
    services,
    queueEntries,
    tickets,
    logs,
    realtimeConnected,
    bannerNotice,
    setBannerNotice,
    handleLoginSuccess,
    handleSignOut,
    handleShopUpdated,
    handleProfileUpdated,
    handleProfileDeleted,
    handleTicketUpdated,
    handleSuspendShopFromAnomaly
  };
}
