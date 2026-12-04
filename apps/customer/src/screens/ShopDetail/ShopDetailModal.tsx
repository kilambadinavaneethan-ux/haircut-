import React, { useEffect, useState } from 'react';
import { ModalSheet } from '@quickcut/ui';
import { useShopDetail } from '../../hooks/useShopDetail';
import type { ShopWithQueueInfo } from '../../utils/geo';
import { JoinQueueFooter } from './JoinQueueFooter';
import { ShopBarbersQueueSection, ShopInfoSection } from './ShopBarbersQueueSection';
import { ShopDetailHeader, ShopDetailTabKey } from './ShopDetailHeader';
import { ShopServicesSection } from './ShopServicesSection';

interface ShopDetailModalProps {
  visible: boolean;
  shop: ShopWithQueueInfo | null;
  queueLength: number;
  estimatedWaitMinutes: number;
  customerId: string;
  hasActiveTicket: boolean;
  activeTicketNumber?: number;
  activeShopName?: string;
  onClose: () => void;
  onJoinedQueueSuccess: (queueEntryId: string) => void;
}

export function ShopDetailModal({
  visible,
  shop,
  queueLength,
  estimatedWaitMinutes,
  customerId,
  hasActiveTicket,
  activeTicketNumber,
  activeShopName,
  onClose,
  onJoinedQueueSuccess
}: ShopDetailModalProps) {
  const [activeTab, setActiveTab] = useState<ShopDetailTabKey>('services');

  const {
    services,
    barbers,
    loadingServices,
    selectedServiceId,
    setSelectedServiceId,
    isJoining,
    errorMsg,
    reloadCatalog,
    handleJoinQueue
  } = useShopDetail({
    visible,
    shop,
    customerId,
    queueLength,
    hasActiveTicket,
    activeTicketNumber,
    activeShopName,
    onJoinedQueueSuccess,
    onClose
  });

  useEffect(() => {
    if (visible) {
      setActiveTab('services');
    }
  }, [visible, shop?.id]);

  if (!shop) return null;

  const selectedService = services.find(s => s.id === selectedServiceId);

  return (
    <ModalSheet
      visible={visible}
      onClose={onClose}
      title={shop.name}
      subtitle={shop.address}
      footer={
        <JoinQueueFooter
          hasActiveTicket={hasActiveTicket}
          activeTicketNumber={activeTicketNumber}
          activeShopName={activeShopName}
          isQueuePaused={shop.is_queue_paused}
          selectedService={selectedService}
          selectedServiceId={selectedServiceId}
          isJoining={isJoining}
          onJoinQueue={handleJoinQueue}
        />
      }
    >
      <ShopDetailHeader
        shop={shop}
        queueLength={queueLength}
        estimatedWaitMinutes={estimatedWaitMinutes}
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        errorMsg={errorMsg}
        onRetry={reloadCatalog}
      />

      {activeTab === 'services' ? (
        <ShopServicesSection
          loading={loadingServices}
          services={services}
          selectedServiceId={selectedServiceId}
          onSelectService={setSelectedServiceId}
        />
      ) : null}

      {activeTab === 'queue' ? (
        <ShopBarbersQueueSection
          queueLength={queueLength}
          estimatedWaitMinutes={estimatedWaitMinutes}
          barbers={barbers}
        />
      ) : null}

      {activeTab === 'info' ? <ShopInfoSection shop={shop} /> : null}
    </ModalSheet>
  );
}
