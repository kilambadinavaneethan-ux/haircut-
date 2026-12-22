import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Barber } from '@quickcut/shared';
import { AppText, Button, ErrorBanner, FilterChips, Input, StatusPill } from '@quickcut/ui';
import { TrimlyLoader } from '../../components/loading';
import { BookingTypeSheet } from '../../components/BookingTypeSheet';
import { StylistSelectorSheet } from '../../components/StylistSelectorSheet';
import { type BookingMode, useShopDetail } from '../../hooks/useShopDetail';
import { openShopDirections, type ShopWithQueueInfo } from '../../utils/geo';
import { JoinQueueFooter } from './JoinQueueFooter';
import { SalonDetailBottomSheet } from './SalonDetailBottomSheet';
import { ShopInfoSection, ShopStylistsSection } from './ShopBarbersQueueSection';
import {
  ShopDetailCompactHeader,
  ShopDetailHeader,
  type ShopDetailTabKey,
  ShopDetailTabs
} from './ShopDetailHeader';
import { ShopAnalysisSection } from './ShopAnalysisSection';
import { ShopReviews } from './ShopReviews';
import { ShopServicesSection } from './ShopServicesSection';

interface ShopDetailModalProps {
  favourite: boolean;
  onFavourite: (id: string) => void;
  favouriteStylistIds?: readonly string[];
  onToggleFavouriteStylist?: (stylist: Barber) => void;
  visible: boolean;
  shop: ShopWithQueueInfo | null;
  queueLength: number | null;
  estimatedWaitMinutes: number;
  distanceKm?: number | null;
  distanceUnit?: 'km' | 'mi';
  initialBookingMode?: BookingMode;
  initialSelectedServiceIds?: string[];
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
  favouriteStylistIds = [],
  onToggleFavouriteStylist,
  visible,
  shop,
  queueLength,
  estimatedWaitMinutes,
  distanceKm = null,
  distanceUnit = 'km',
  initialBookingMode,
  initialSelectedServiceIds,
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
    selectedServices,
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
    availabilityNotice,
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
    initialBookingMode,
    initialSelectedServiceIds,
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

  const headerElement = (
    <ShopDetailHeader
      shop={shop}
      favourite={favourite}
      onToggleFavourite={onFavourite}
      onClose={onClose}
      openEvaluation={openEvaluation}
      queueLength={queueLength}
      estimatedWaitMinutes={estimatedWaitMinutes}
      barbers={barbers}
      distanceKm={distanceKm}
      distanceUnit={distanceUnit}
      activeTab={activeTab}
      onChangeTab={setActiveTab}
      errorMsg={catalogError}
      onRetry={reloadCatalog}
      showTabs={false}
    />
  );

  const compactHeaderElement = (
    <ShopDetailCompactHeader
      shop={shop}
      favourite={favourite}
      openEvaluation={openEvaluation}
      queueLength={queueLength}
      estimatedWaitMinutes={estimatedWaitMinutes}
      onToggleFavourite={onFavourite}
      onClose={onClose}
    />
  );

  const tabsElement = <ShopDetailTabs activeTab={activeTab} onChangeTab={setActiveTab} />;

  const footerElement = (
    <JoinQueueFooter
      fee={fee}
      feesEnabled={feesEnabled}
      bookingMode={bookingMode}
      selectedSlotIso={selectedSlotIso}
      openEvaluation={openEvaluation}
      hasActiveTicket={hasActiveTicket}
      activeTicketNumber={activeTicketNumber}
      activeShopName={activeShopName}
      selectedServices={selectedServices}
      multiSummary={multiSummary}
      isJoining={isJoining}
      checkoutError={checkoutError}
      notifyRequested={notifyRequested}
      onNotifyWhenOpen={handleNotifyWhenOpen}
      onRefreshCatalog={reloadCatalog}
      onClearCheckoutError={clearCheckoutError}
      onJoinQueue={handleJoinQueue}
      onNavigateToLiveQueue={onNavigateToLiveQueue}
      onNavigateToHistory={onNavigateToHistory}
    />
  );

  return (
    <SalonDetailBottomSheet
      visible={visible}
      onClose={onClose}
      header={headerElement}
      compactHeader={compactHeaderElement}
      tabs={tabsElement}
      footer={activeTab === 'services' ? footerElement : undefined}
      resetKey={shop.id}
    >
      {activeTab === 'services' ? (
        <View style={styles.stack}>
          <BookingTypeSheet
            bookingMode={bookingMode}
            onChangeBookingMode={setBookingMode}
            supportsLiveQueue={supportsLiveQueue}
            supportsAppointments={supportsAppointments}
          />

          <ShopServicesSection
            loading={loadingServices}
            salonType={shop.salon_type}
            services={services}
            selectedServiceIds={selectedServiceIds}
            audienceFilter={audienceFilter}
            onChangeAudienceFilter={setAudienceFilter}
            onToggleService={toggleServiceId}
          />

          <StylistSelectorSheet
            barbers={barbers}
            qualifiedStylists={qualifiedStylists}
            staffServices={staffServices}
            selectedServices={selectedServices}
            barberId={barberId}
            preferredGender={preferredGender}
            estimatedWaitMinutes={openEvaluation.withinHours ? estimatedWaitMinutes : -1}
            onSelectBarber={setBarberId}
            onSelectGender={setPreferredGender}
          />

          {bookingMode === 'appointment' ? (
            <View style={styles.sectionBlock}>
              <AppText variant="body" weight="700">
                Choose Date & Time Slot
              </AppText>

              {availabilityNotice ? (
                <StatusPill
                  label={availabilityNotice}
                  tone="warning"
                  icon="information-circle-outline"
                />
              ) : null}

              {loadingServices ? (
                <TrimlyLoader type="section" context="appointments" message="Checking available dates..." />
              ) : catalogError ? (
                <ErrorBanner
                  message="Unable to load available dates. Please try again."
                  retryLabel="Retry"
                  onRetry={reloadCatalog}
                />
              ) : dateOptions.length === 0 ? (
                <AppText variant="caption" color="muted">
                  No appointments are available during this period. Please check again later.
                </AppText>
              ) : (
                <>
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
                </>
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

      {activeTab === 'reviews' ? <ShopReviews key={shop.id} shopId={shop.id} /> : null}

      {activeTab === 'analysis' ? <ShopAnalysisSection key={shop.id} shopId={shop.id} /> : null}

      {activeTab === 'info' ? (
        <View style={styles.stack}>
          <ShopInfoSection shop={shop} facilities={facilities} />

          <ShopStylistsSection
            barbers={barbers}
            qualifiedStylists={qualifiedStylists}
            staffServices={staffServices}
            selectedServiceIds={selectedServiceIds}
            favouriteStylistIds={favouriteStylistIds}
            onToggleFavouriteStylist={onToggleFavouriteStylist}
          />

          <Button
            label="Get Directions"
            variant="outline"
            icon="navigate-outline"
            fullWidth
            onPress={() => openShopDirections(shop)}
          />
        </View>
      ) : null}
    </SalonDetailBottomSheet>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: 14
  },
  sectionBlock: {
    gap: 8,
    marginTop: 2
  }
});
