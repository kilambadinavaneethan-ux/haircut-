import { ShopReviews } from './ShopReviews';
import React, { useEffect, useState } from 'react';
import { AppText, Button, FilterChips, ModalSheet } from '@quickcut/ui';
import { useShopDetail } from '../../hooks/useShopDetail';
import type { ShopWithQueueInfo } from '../../utils/geo';
import { JoinQueueFooter } from './JoinQueueFooter';
import { ShopBarbersQueueSection, ShopInfoSection } from './ShopBarbersQueueSection';
import { ShopDetailHeader, ShopDetailTabKey } from './ShopDetailHeader';
import { ShopServicesSection } from './ShopServicesSection';

interface ShopDetailModalProps {
  favourite: boolean;
  onFavourite: (id: string) => void;
  visible: boolean;
  shop: ShopWithQueueInfo | null;
  queueLength: number | null;
  estimatedWaitMinutes: number;

  hasActiveTicket: boolean;
  activeTicketNumber?: number;
  activeShopName?: string;
  onClose: () => void;
  onJoinedQueueSuccess: (queueEntryId: string) => void;
  onNavigateToLiveQueue?: () => void;
  onNavigateToHistory?: () => void;
}

export function ShopDetailModal({
  favourite,
  onFavourite,
  visible,
  shop,
  queueLength,
  estimatedWaitMinutes,

  hasActiveTicket,
  activeTicketNumber,
  activeShopName,
  onClose,
  onJoinedQueueSuccess,
  onNavigateToLiveQueue,
  onNavigateToHistory
}: ShopDetailModalProps) {
  const [activeTab, setActiveTab] = useState<ShopDetailTabKey>('services');

  const {
    fee,
    feesEnabled,
    barberId,
    setBarberId,
    services,
    barbers,
    loadingServices,
    selectedServiceId,
    setSelectedServiceId,
    isJoining,
    catalogError,
    checkoutError,
    clearCheckoutError,
    openEvaluation,
    notifyRequested,
    handleNotifyWhenOpen,
    reloadCatalog,
    handleJoinQueue
  } = useShopDetail({
    visible,
    shop,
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
          fee={fee}
          feesEnabled={feesEnabled}
          openEvaluation={openEvaluation}
          hasActiveTicket={hasActiveTicket}
          activeTicketNumber={activeTicketNumber}
          activeShopName={activeShopName}
          selectedService={selectedService}
          selectedServiceId={selectedServiceId}
          isJoining={isJoining}
          checkoutError={checkoutError}
          notifyRequested={notifyRequested}
          onNotifyWhenOpen={handleNotifyWhenOpen}
          onRefreshCatalog={reloadCatalog}
          onClearCheckoutError={clearCheckoutError}
          onJoinQueue={handleJoinQueue}
          onNavigateToLiveQueue={
            onNavigateToLiveQueue
              ? () => {
                  onClose();
                  onNavigateToLiveQueue();
                }
              : undefined
          }
          onNavigateToHistory={
            onNavigateToHistory
              ? () => {
                  onClose();
                  onNavigateToHistory();
                }
              : undefined
          }
        />
      }
    >
      {shop.stale && openEvaluation.isOpen ? (
        <AppText variant="caption">
          Queue offline
          {shop.syncedAt ? ' · Last synced ' + new Date(shop.syncedAt).toLocaleTimeString() : ''}
        </AppText>
      ) : null}
      <Button
        size="sm"
        variant="ghost"
        label={favourite ? 'Remove from favourites' : 'Save to favourites'}
        icon={favourite ? 'heart' : 'heart-outline'}
        onPress={() => onFavourite(shop.id)}
      />
      <ShopDetailHeader
        shop={shop}
        openEvaluation={openEvaluation}
        queueLength={queueLength}
        estimatedWaitMinutes={estimatedWaitMinutes}
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        errorMsg={catalogError}
        onRetry={reloadCatalog}
      />

      {activeTab === 'services' ? (
        <>
          {barbers.length > 0 ? (
            <>
              <AppText variant="body" weight="700">
                Choose a barber
              </AppText>
              <FilterChips
                scrollable
                options={[
                  { key: 'any', label: 'Any available' },
                  ...barbers.map(b => ({ key: b.id, label: b.name }))
                ]}
                value={barberId ?? 'any'}
                onChange={id => setBarberId(id === 'any' ? null : id)}
              />
            </>
          ) : null}
          <ShopServicesSection
            loading={loadingServices}
            services={services}
            selectedServiceId={selectedServiceId}
            onSelectService={setSelectedServiceId}
          />
        </>
      ) : null}

      {activeTab === 'queue' ? (
        <ShopBarbersQueueSection
          queueLength={openEvaluation.withinHours ? queueLength : null}
          estimatedWaitMinutes={openEvaluation.withinHours ? estimatedWaitMinutes : -1}
          barbers={barbers}
        />
      ) : null}

      {activeTab === 'info' ? (
        <>
          <ShopInfoSection shop={shop} />
          <ShopReviews key={shop.id} shopId={shop.id} />
        </>
      ) : null}
    </ModalSheet>
  );
}
