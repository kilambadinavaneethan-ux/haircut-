import { useCallback, useEffect, useState } from 'react';
import { QueueEntryWithDetails, RedeemShopJoinCodeResult } from '@quickcut/shared';
import {
  DEFAULT_STAFF_SETTINGS,
  loadStaffSettings,
  saveStaffSettings,
  type StaffSettings
} from '../services/staffSettingsService';
import { useStaffAuthAndShop } from './useStaffAuthAndShop';
import { useStaffQueue } from './useStaffQueue';

export function useStaffStation() {
  const auth = useStaffAuthAndShop();

  const [settings, setSettings] = useState<StaffSettings>(DEFAULT_STAFF_SETTINGS);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [walkinModalVisible, setWalkinModalVisible] = useState(false);
  const [joinShopModalVisible, setJoinShopModalVisible] = useState(false);
  const [targetEntryForQR, setTargetEntryForQR] = useState<QueueEntryWithDetails | null>(null);

  const closeAllModals = useCallback(() => {
    setScannerVisible(false);
    setWalkinModalVisible(false);
    setJoinShopModalVisible(false);
    setTargetEntryForQR(null);
  }, []);

  useEffect(() => {
    let active = true;
    void loadStaffSettings().then(loaded => {
      if (active) setSettings(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!auth.sessionUser || !auth.assignedShop) {
      closeAllModals();
    }
  }, [auth.assignedShop, auth.sessionUser, closeAllModals]);

  const handleUpdateSettings = useCallback((patch: Partial<StaffSettings>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch };
      void saveStaffSettings(next);
      return next;
    });
  }, []);

  const onOpenScannerForEntry = useCallback((entry: QueueEntryWithDetails) => {
    setTargetEntryForQR(entry);
    setScannerVisible(true);
  }, []);

  const queueState = useStaffQueue({
    chair: auth.myBarberId,
    userId: auth.sessionUser?.id,
    assignedShop: auth.assignedShop,
    setAssignedShop: auth.setAssignedShop,
    services: auth.services,
    activeBarbersCount: auth.activeBarbersCount,
    isQueuePaused: auth.isQueuePaused,
    setIsQueuePaused: auth.setIsQueuePaused,
    refreshStats: auth.refreshStats,
    autoRefreshEnabled: settings.autoRefreshQueue,
    targetEntryForQR,
    setTargetEntryForQR,
    onOpenScannerForEntry
  });

  const handleShopSwitchSuccess = useCallback(
    async (result: RedeemShopJoinCodeResult) => {
      setJoinShopModalVisible(false);
      await auth.handleShopSwitchSuccess(result);
    },
    [auth]
  );

  const handleSignOut = useCallback(async () => {
    closeAllModals();
    await auth.handleSignOut();
  }, [auth, closeAllModals]);

  return {
    ...auth,
    ...queueState,
    settings,
    handleUpdateSettings,
    scannerVisible,
    setScannerVisible,
    walkinModalVisible,
    setWalkinModalVisible,
    joinShopModalVisible,
    setJoinShopModalVisible,
    setTargetEntryForQR,
    retryLoadShop: () =>
      auth.sessionUser ? auth.loadShop(auth.sessionUser.id) : Promise.resolve(),
    handleShopSwitchSuccess,
    handleSignOut
  };
}
