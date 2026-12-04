import { useCallback, useEffect, useState } from 'react';
import { QueueEntryWithDetails, RedeemShopJoinCodeResult } from '@quickcut/shared';
import { useStaffAuthAndShop } from './useStaffAuthAndShop';
import { useStaffQueue } from './useStaffQueue';

export function useStaffStation() {
  const auth = useStaffAuthAndShop();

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
    if (!auth.sessionUser || !auth.assignedShop) {
      closeAllModals();
    }
  }, [auth.assignedShop, auth.sessionUser, closeAllModals]);

  const onOpenScannerForEntry = useCallback((entry: QueueEntryWithDetails) => {
    setTargetEntryForQR(entry);
    setScannerVisible(true);
  }, []);

  const queueState = useStaffQueue({
    userId: auth.sessionUser?.id,
    assignedShop: auth.assignedShop,
    setAssignedShop: auth.setAssignedShop,
    services: auth.services,
    activeBarbersCount: auth.activeBarbersCount,
    isQueuePaused: auth.isQueuePaused,
    setIsQueuePaused: auth.setIsQueuePaused,
    refreshStats: auth.refreshStats,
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
