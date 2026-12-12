import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';
import { Barber, Service } from '@quickcut/shared';
import { fetchShopCatalog, joinShopQueue } from '../services/shopsService';
import type { ShopWithQueueInfo } from '../utils/geo';

interface UseShopDetailOptions {
  visible: boolean;
  shop: ShopWithQueueInfo | null;

  hasActiveTicket: boolean;
  activeTicketNumber?: number;
  activeShopName?: string;
  onJoinedQueueSuccess: (queueEntryId: string) => void;
  onClose: () => void;
}

export function useShopDetail({
  visible,
  shop,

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

  const [fee, setFee] = useState<number | null>(null);
  const [barberId, setBarberId] = useState<string | null>(null);
  const generation = useRef(0);
  const shopId = shop?.id;
  const loadCatalog = useCallback(async () => {
    if (!shopId || !visible) return;
    const id = ++generation.current;
    setLoadingServices(true);
    setErrorMsg(null);
    setBarberId(null);
    setSelectedServiceId(null);
    setFee(null);
    setServices([]);
    setBarbers([]);
    try {
      const result = await fetchShopCatalog(shopId);
      if (id !== generation.current) return;
      setServices(result.services);
      setBarbers(result.barbers);
      setFee(result.fee);
      setSelectedServiceId(result.services[0]?.id ?? null);
    } catch {
      if (id === generation.current)
        setErrorMsg('Unable to verify services and prices. Please retry.');
    } finally {
      if (id === generation.current) setLoadingServices(false);
    }
  }, [visible, shopId]);
  useEffect(() => {
    void loadCatalog();
    return () => {
      generation.current++;
    };
  }, [loadCatalog]);
  const handleJoinQueue = useCallback(async () => {
    if (!shop || !selectedServiceId || fee == null || isJoining) {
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
        shop_id: shop.id,
        service_id: selectedServiceId,
        barber_id: barberId,
        expected_fee_paise: fee
      });
      if (result.url) {
        await Linking.openURL(result.url);
        onClose();
      } else if (result.entryId) {
        onJoinedQueueSuccess(result.entryId);
        onClose();
      }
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
    fee,
    barberId,
    isJoining,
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
    fee,
    barberId,
    setBarberId,
    reloadCatalog: loadCatalog,
    handleJoinQueue
  };
}
