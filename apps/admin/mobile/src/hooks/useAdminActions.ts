import { useCallback } from 'react';
import { trimlyAlert } from '@quickcut/ui';

import { Barber, Shop, SupportTicket } from '@quickcut/shared';
import { AdminUser, ShopDetailStats } from '../constants/admin';
import {
  fetchShopDetailStats,
  setShopQueuePaused,
  updateShopStatusWithAudit
} from '../services/adminShopsService';
import { markSupportTicketResolved, setBarberActiveStatus } from '../services/adminOpsService';

export function useAdminActions(params: {
  adminUser: AdminUser | null;
  setShops: React.Dispatch<React.SetStateAction<Shop[]>>;
  setTickets: React.Dispatch<React.SetStateAction<SupportTicket[]>>;
  loadCoreDashboardData: () => Promise<void>;
}) {
  const { adminUser, setShops, setTickets, loadCoreDashboardData } = params;

  const executeApproveShop = useCallback(
    async (shop: Shop): Promise<boolean> => {
      try {
        await updateShopStatusWithAudit({
          shop,
          status: 'approved',
          adminId: adminUser?.id,
          action: 'SHOP_APPROVED'
        });
        setShops(prev => prev.map(s => (s.id === shop.id ? { ...s, status: 'approved' } : s)));
        void loadCoreDashboardData();
        trimlyAlert('Shop Approved', `"${shop.name}" is now live and accepting customer queues.`);
        return true;
      } catch (err: unknown) {
        trimlyAlert('Error', err instanceof Error ? err.message : 'Failed to approve shop.');
        return false;
      }
    },
    [adminUser?.id, loadCoreDashboardData, setShops]
  );

  const executeSuspendShop = useCallback(
    async (
      shop: Shop,
      options?: { reason?: string; isReject?: boolean }
    ): Promise<boolean> => {
      try {
        await updateShopStatusWithAudit({
          shop,
          status: 'suspended',
          adminId: adminUser?.id,
          reason: options?.reason?.trim() || undefined,
          action: options?.isReject ? 'SHOP_REJECTED' : 'SHOP_SUSPENDED'
        });
        setShops(prev => prev.map(s => (s.id === shop.id ? { ...s, status: 'suspended' } : s)));
        void loadCoreDashboardData();
        trimlyAlert(
          options?.isReject ? 'Salon Rejected' : 'Shop Suspended',
          options?.isReject
            ? `"${shop.name}" registration has been rejected.`
            : `"${shop.name}" has been suspended.`
        );
        return true;
      } catch (err: unknown) {
        trimlyAlert(
          'Error',
          err instanceof Error
            ? err.message
            : options?.isReject
              ? 'Failed to reject salon.'
              : 'Failed to suspend shop.'
        );
        return false;
      }
    },
    [adminUser?.id, loadCoreDashboardData, setShops]
  );

  const handleApproveShop = useCallback(
    async (shop: Shop) => {
      const missingCoords = shop.latitude == null || shop.longitude == null;
      trimlyAlert(
        missingCoords ? 'Approve Without Map Location?' : 'Approve Shop',
        missingCoords
          ? 'It will not appear on the customer map until the owner sets a location. Approve anyway?'
          : `Approve "${shop.name}" so customers can view and join its queue?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Approve', onPress: () => void executeApproveShop(shop) }
        ]
      );
    },
    [executeApproveShop]
  );

  const handleSuspendShop = useCallback(
    (shop: Shop) => {
      trimlyAlert(
        'Suspend Shop',
        `Are you sure you want to suspend "${shop.name}"? Customer queue access will be halted.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Suspend',
            style: 'destructive',
            onPress: async () => {
              try {
                await updateShopStatusWithAudit({
                  shop,
                  status: 'suspended',
                  adminId: adminUser?.id
                });
                setShops(prev =>
                  prev.map(s => (s.id === shop.id ? { ...s, status: 'suspended' } : s))
                );
                void loadCoreDashboardData();
                trimlyAlert('Shop Suspended', `"${shop.name}" has been suspended.`);
              } catch (err: unknown) {
                trimlyAlert(
                  'Error',
                  err instanceof Error ? err.message : 'Failed to suspend shop.'
                );
              }
            }
          }
        ]
      );
    },
    [adminUser?.id, loadCoreDashboardData, setShops]
  );

  const handleToggleEmergencyPause = useCallback(
    async (shop: Shop): Promise<boolean> => {
      const nextState = !shop.is_queue_paused;
      try {
        await setShopQueuePaused(shop.id, nextState);
        setShops(prev =>
          prev.map(s => (s.id === shop.id ? { ...s, is_queue_paused: nextState } : s))
        );
        trimlyAlert(
          nextState ? 'Queue Paused' : 'Queue Resumed',
          `Queue for "${shop.name}" is now ${nextState ? 'paused' : 'active'}.`
        );
        return true;
      } catch (err: unknown) {
        trimlyAlert('Error', err instanceof Error ? err.message : 'Failed to toggle queue.');
        return false;
      }
    },
    [setShops]
  );

  const handleToggleBarberActive = useCallback(
    async (barber: Barber) => {
      try {
        const nextActive = !barber.is_active;
        await setBarberActiveStatus(barber.id, nextActive);
        trimlyAlert(
          'Duty Status Updated',
          `${barber.name} status is now ${nextActive ? 'Serving' : 'On Break'}.`
        );
        await loadCoreDashboardData();
      } catch (err: unknown) {
        trimlyAlert(
          'Error',
          err instanceof Error ? err.message : 'Could not update barber status.'
        );
      }
    },
    [loadCoreDashboardData]
  );

  const handleResolveTicket = useCallback(
    async (ticketId: string) => {
      try {
        await markSupportTicketResolved(ticketId);
        setTickets(prev => prev.map(t => (t.id === ticketId ? { ...t, status: 'resolved' } : t)));
        void loadCoreDashboardData();
        trimlyAlert('Ticket Resolved', 'The support ticket has been marked as resolved.');
      } catch (err: unknown) {
        trimlyAlert('Error', err instanceof Error ? err.message : 'Could not resolve ticket.');
      }
    },
    [loadCoreDashboardData, setTickets]
  );

  const loadShopDetail = useCallback(
    (shop: Shop, ownedSalonsCount = 1): Promise<ShopDetailStats> =>
      fetchShopDetailStats(shop, ownedSalonsCount),
    []
  );

  return {
    loadShopDetail,
    handleApproveShop,
    handleSuspendShop,
    executeApproveShop,
    executeSuspendShop,
    handleToggleEmergencyPause,
    handleToggleBarberActive,
    handleResolveTicket
  };
}
