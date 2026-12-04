import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { Barber, Service } from '@quickcut/shared';
import { fetchShopCatalog, joinShopQueue } from '../services/shopsService';
import type { ShopWithQueueInfo } from '../utils/geo';

interface UseShopDetailOptions {
  visible: boolean;
  shop: ShopWithQueueInfo | null;
  customerId: string;
  queueLength: number;
  hasActiveTicket: boolean;
  activeTicketNumber?: number;
  activeShopName?: string;
  onJoinedQueueSuccess: (queueEntryId: string) => void;
  onClose: () => void;
}

export function useShopDetail({
  visible,
  shop,
  customerId,
  queueLength,
  hasActiveTicket,
  activeTicketNumber,
  activeShopName,
  onJoinedQueueSuccess,
  onClose
}: UseShopDetailOptions) {
  const [services, setServices] = useState<Service[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [loadingServices, setLoadingServices] = useState(false);
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadCatalog = useCallback(async (shopId: string) => {
    setLoadingServices(true);
    setErrorMsg(null);
    const result = await fetchShopCatalog(shopId);
    setServices(result.services);
    setBarbers(result.barbers);
    setSelectedServiceId(result.services.length > 0 ? result.services[0].id : null);
    setLoadingServices(false);
  }, []);

  useEffect(() => {
    if (visible && shop) {
      loadCatalog(shop.id);
    } else {
      setSelectedServiceId(null);
      setErrorMsg(null);
    }
  }, [visible, shop, loadCatalog]);

  const handleJoinQueue = useCallback(async () => {
    if (!shop || !selectedServiceId) {
      Alert.alert('Selection Required', 'Please select a service before joining.');
      return;
    }

    if (hasActiveTicket) {
      Alert.alert(
        'Active Ticket Exists',
        `You currently hold active ticket #${activeTicketNumber || ''} at ${activeShopName || 'another shop'}.\n\nCustomers may only hold 1 active queue ticket at a time. Please complete or leave your current ticket first.`
      );
      return;
    }

    if (shop.is_queue_paused) {
      Alert.alert(
        'Queue Temporarily Paused',
        'This barbershop has temporarily paused accepting new entries. Please check back shortly.'
      );
      return;
    }

    setIsJoining(true);
    setErrorMsg(null);

    try {
      const result = await joinShopQueue({
        shopId: shop.id,
        customerId,
        serviceId: selectedServiceId,
        currentQueueLength: queueLength
      });

      onJoinedQueueSuccess(result.entryId);
      onClose();
      Alert.alert(
        'Queue Spot Secured!',
        `Your ticket #${result.queueNumber} is confirmed at ${shop.name}. Track your live position on the Live Queue tab.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not join queue';
      setErrorMsg(msg);
      Alert.alert('Error Joining Queue', msg);
    } finally {
      setIsJoining(false);
    }
  }, [
    shop,
    selectedServiceId,
    hasActiveTicket,
    activeTicketNumber,
    activeShopName,
    customerId,
    queueLength,
    onJoinedQueueSuccess,
    onClose
  ]);

  return {
    services,
    barbers,
    loadingServices,
    selectedServiceId,
    setSelectedServiceId,
    isJoining,
    errorMsg,
    reloadCatalog: () => (shop ? loadCatalog(shop.id) : Promise.resolve()),
    handleJoinQueue
  };
}
