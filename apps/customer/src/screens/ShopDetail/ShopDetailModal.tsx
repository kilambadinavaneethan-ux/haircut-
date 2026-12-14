import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Button,
  AppText,
  FilterChips,
  Input,
  ModalSheet,
  SegmentedControl,
  StatusPill
} from '@quickcut/ui';
import { useShopDetail } from '../../hooks/useShopDetail';
import type { ShopWithQueueInfo } from '../../utils/geo';
import { JoinQueueFooter } from './JoinQueueFooter';
import {
  ShopBarbersQueueSection,
  ShopInfoSection,
  ShopStylistsSection
} from './ShopBarbersQueueSection';
import { ShopDetailHeader, ShopDetailTabKey } from './ShopDetailHeader';
import { ShopReviews } from './ShopReviews';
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

const GENDER_PREF_OPTIONS = [
  { key: 'any' as const, label: 'Any Qualified' },
  { key: 'male' as const, label: 'Male Stylist' },
  { key: 'female' as const, label: 'Female Stylist' }
];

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
    staffServices,
    facilities,
    qualifiedStylists,
    loadingServices,
    selectedServiceIds,
    multiSummary,
    toggleServiceId,
    audienceFilter,
    setAudienceFilter,
    preferredGender,
    setPreferredGender,
    bookingMode,
    setBookingMode,
    dateOptions,
    appointmentDate,
    setAppointmentDate,
    appointmentSlots,
    selectedSlotIso,
    setSelectedSlotIso,
    customerNotes,
    setCustomerNotes,
    appointmentSuccessMsg,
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

  const supportsLiveQueue = shop.supports_live_queue !== false && multiSummary.allSupportLiveQueue;
  const supportsAppointments = shop.supports_appointments !== false;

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
          bookingMode={bookingMode}
          selectedSlotIso={selectedSlotIso}
          openEvaluation={openEvaluation}
          hasActiveTicket={hasActiveTicket}
          activeTicketNumber={activeTicketNumber}
          activeShopName={activeShopName}
          multiSummary={multiSummary}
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
        <View style={styles.stack}>
          {supportsLiveQueue && supportsAppointments ? (
            <SegmentedControl
              options={[
                { key: 'live_queue', label: 'Join Live Queue' },
                { key: 'appointment', label: 'Book Appointment' }
              ]}
              value={bookingMode}
              onChange={setBookingMode}
            />
          ) : !supportsLiveQueue && supportsAppointments ? (
            <StatusPill
              label="Selected services require advance appointment booking"
              tone="info"
              icon="calendar-outline"
            />
          ) : null}

          <ShopServicesSection
            loading={loadingServices}
            salonType={shop.salon_type}
            services={services}
            selectedServiceIds={selectedServiceIds}
            audienceFilter={audienceFilter}
            onChangeAudienceFilter={setAudienceFilter}
            onToggleService={toggleServiceId}
          />

          {barbers.length > 0 ? (
            <View style={styles.sectionBlock}>
              <AppText variant="body" weight="700">
                Stylist Preference
              </AppText>
              <FilterChips
                scrollable
                options={GENDER_PREF_OPTIONS}
                value={preferredGender}
                onChange={setPreferredGender}
              />

              {qualifiedStylists.length === 0 ? (
                <StatusPill
                  label="No qualified stylist available for current selection"
                  tone="warning"
                  icon="alert-circle-outline"
                />
              ) : (
                <FilterChips
                  scrollable
                  options={[
                    { key: 'any', label: 'Any qualified' },
                    ...qualifiedStylists.map(b => ({
                      key: b.id,
                      label: b.display_name || b.name
                    }))
                  ]}
                  value={barberId ?? 'any'}
                  onChange={id => setBarberId(id === 'any' ? null : id)}
                />
              )}
            </View>
          ) : null}

          {bookingMode === 'appointment' ? (
            <View style={styles.sectionBlock}>
              <AppText variant="body" weight="700">
                Choose Date & Time Slot
              </AppText>
              <FilterChips
                scrollable
                options={dateOptions.map(d => ({ key: d.date, label: d.label }))}
                value={appointmentDate}
                onChange={setAppointmentDate}
              />

              {appointmentSlots.filter(s => s.available).length === 0 ? (
                <AppText variant="caption" color="muted">
                  No open slots on this date for the selected duration. Try another date.
                </AppText>
              ) : (
                <FilterChips
                  scrollable
                  options={appointmentSlots
                    .filter(s => s.available)
                    .map(s => ({ key: s.startIso, label: s.label }))}
                  value={selectedSlotIso ?? ''}
                  onChange={setSelectedSlotIso}
                />
              )}

              <Input
                label="Appointment Notes (optional)"
                placeholder="Any styling preference or occasion note..."
                value={customerNotes}
                onChangeText={setCustomerNotes}
              />
            </View>
          ) : null}

          {appointmentSuccessMsg ? (
            <StatusPill label={appointmentSuccessMsg} tone="success" icon="checkmark-circle" />
          ) : null}
        </View>
      ) : null}

      {activeTab === 'stylists' ? (
        <ShopStylistsSection
          barbers={barbers}
          qualifiedStylists={qualifiedStylists}
          staffServices={staffServices}
          selectedServiceIds={selectedServiceIds}
        />
      ) : null}

      {activeTab === 'queue' ? (
        <ShopBarbersQueueSection
          queueLength={openEvaluation.withinHours ? queueLength : null}
          estimatedWaitMinutes={openEvaluation.withinHours ? estimatedWaitMinutes : -1}
          barbers={barbers}
        />
      ) : null}

      {activeTab === 'reviews' ? <ShopReviews key={shop.id} shopId={shop.id} /> : null}

      {activeTab === 'info' ? <ShopInfoSection shop={shop} facilities={facilities} /> : null}
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: 12
  },
  sectionBlock: {
    gap: 8,
    marginTop: 4
  }
});
