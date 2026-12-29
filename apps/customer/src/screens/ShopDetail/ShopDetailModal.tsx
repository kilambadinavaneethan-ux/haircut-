import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  type Barber,
  type BookingPaymentMode,
  calculateCustomWalletAllocation,
  type CustomerWallet
} from '@quickcut/shared';
import { AppText, Button, ErrorBanner, Input, StatusPill, usePreferences } from '@quickcut/ui';
import { TrimlyLoader } from '../../components/loading';
import { AppointmentChoices } from './AppointmentChoices';
import { BookingTypeSheet } from '../../components/BookingTypeSheet';
import { StylistSelectorSheet } from '../../components/StylistSelectorSheet';
import { type BookingMode, useShopDetail } from '../../hooks/useShopDetail';
import { openShopDirections, type ShopWithQueueInfo } from '../../utils/geo';
import { CheckoutPriceBreakdown } from './CheckoutPriceBreakdown';
import { JoinQueueFooter } from './JoinQueueFooter';
import { FULL_ONLINE_UNAVAILABLE_COPY, PaymentOptionSelector } from './PaymentOptionSelector';
import { SalonDetailBottomSheet } from './SalonDetailBottomSheet';
import { WalletCheckoutCard } from './WalletCheckoutCard';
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
  wallet?: CustomerWallet | null;
  onOpenAddMoney?: () => void;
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
  wallet = null,
  onOpenAddMoney,
  onClose,
  onJoinedQueueSuccess,
  onNavigateToLiveQueue,
  onNavigateToHistory
}: ShopDetailModalProps) {
  const { display } = usePreferences();
  const lang = display.language;
  const [activeTab, setActiveTab] = useState<ShopDetailTabKey>('services');
  const [bookingPaymentMode, setBookingPaymentMode] = useState<BookingPaymentMode>('pay_at_salon');
  const [useWallet, setUseWallet] = useState(false);
  const [customWalletText, setCustomWalletText] = useState('');
  const [priceBreakdownExpanded, setPriceBreakdownExpanded] = useState(false);
  const [scrollToEndSignal, setScrollToEndSignal] = useState(0);

  // Full online payments stay strictly gated by server-side merchant verification
  const fullOnlineEnabled = false;
  const fullOnlineDisabledReason = FULL_ONLINE_UNAVAILABLE_COPY;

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
      setBookingPaymentMode('pay_at_salon');
      setUseWallet(false);
      setCustomWalletText('');
      setPriceBreakdownExpanded(false);
      setScrollToEndSignal(0);
    }
  }, [visible, shop?.id]);

  const effectiveFee = fee == null ? null : feesEnabled ? fee : 0;
  const blockedFromBooking =
    bookingMode === 'live_queue' && (hasActiveTicket || !openEvaluation.isOpen);
  const showCheckoutPricing =
    !blockedFromBooking && multiSummary.serviceCount > 0 && effectiveFee != null;

  const parsedCustomWalletPaise = useMemo(() => {
    const trimmed = customWalletText.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return -1;
    return Math.round(num * 100);
  }, [customWalletText]);

  const payAtSalonBreakdown = useMemo(() => {
    if (!showCheckoutPricing || effectiveFee == null) return null;
    return calculateCustomWalletAllocation({
      serviceAmountPaise: multiSummary.finalServicePaise,
      convenienceFeePaise: effectiveFee,
      feesEnabled,
      paymentMode: 'pay_at_salon',
      walletCashAvailablePaise: wallet?.cash_paise ?? 0,
      walletCreditsAvailablePaise: wallet?.credits_paise ?? 0,
      useWallet,
      customWalletPaise: parsedCustomWalletPaise
    });
  }, [
    showCheckoutPricing,
    multiSummary.finalServicePaise,
    effectiveFee,
    feesEnabled,
    wallet?.cash_paise,
    wallet?.credits_paise,
    useWallet,
    parsedCustomWalletPaise
  ]);

  const fullOnlineBreakdown = useMemo(() => {
    if (!showCheckoutPricing || effectiveFee == null) return null;
    return calculateCustomWalletAllocation({
      serviceAmountPaise: multiSummary.finalServicePaise,
      convenienceFeePaise: effectiveFee,
      feesEnabled,
      paymentMode: 'pay_full_online',
      walletCashAvailablePaise: wallet?.cash_paise ?? 0,
      walletCreditsAvailablePaise: wallet?.credits_paise ?? 0,
      useWallet,
      customWalletPaise: parsedCustomWalletPaise,
      walletServicePaymentsEnabled: fullOnlineEnabled
    });
  }, [
    showCheckoutPricing,
    multiSummary.finalServicePaise,
    effectiveFee,
    feesEnabled,
    wallet?.cash_paise,
    wallet?.credits_paise,
    useWallet,
    parsedCustomWalletPaise,
    fullOnlineEnabled
  ]);

  const resolvedPaymentMode: BookingPaymentMode =
    fullOnlineEnabled && bookingPaymentMode === 'pay_full_online'
      ? 'pay_full_online'
      : 'pay_at_salon';

  const activeBreakdown =
    resolvedPaymentMode === 'pay_full_online' ? fullOnlineBreakdown : payAtSalonBreakdown;

  const handleToggleBreakdown = () => {
    setPriceBreakdownExpanded(prev => {
      const next = !prev;
      if (next) {
        setScrollToEndSignal(s => s + 1);
      }
      return next;
    });
  };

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
      activeBreakdown={activeBreakdown}
      bookingPaymentMode={resolvedPaymentMode}
      expanded={priceBreakdownExpanded}
      onToggleExpanded={handleToggleBreakdown}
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
      scrollToEndSignal={scrollToEndSignal}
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
                {lang === 'ta' ? 'தேதி மற்றும் நேரம்' : 'Choose Date & Time Slot'}
              </AppText>

              {availabilityNotice ? (
                <StatusPill
                  label={availabilityNotice}
                  tone="warning"
                  icon="information-circle-outline"
                />
              ) : null}

              {loadingServices ? (
                <TrimlyLoader
                  type="section"
                  context="appointments"
                  message="Checking available dates..."
                />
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
                  <AppointmentChoices
                    kind="date"
                    options={dateOptions.map(d => ({ key: d.date, label: d.label }))}
                    value={appointmentDate}
                    onChange={setAppointmentDate}
                  />

                  {appointmentSlots.filter(s => s.available).length === 0 ? (
                    <AppText variant="caption" color="muted">
                      No open slots on this date for the selected duration. Try another date.
                    </AppText>
                  ) : (
                    <AppointmentChoices
                      key={appointmentDate}
                      kind="time"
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

          {showCheckoutPricing && payAtSalonBreakdown && fullOnlineBreakdown && activeBreakdown ? (
            <View style={styles.checkoutBlock}>
              <PaymentOptionSelector
                selectedMode={resolvedPaymentMode}
                onSelectMode={setBookingPaymentMode}
                payAtSalonBreakdown={payAtSalonBreakdown}
                fullOnlineBreakdown={fullOnlineBreakdown}
                fullOnlineEnabled={fullOnlineEnabled}
                fullOnlineDisabledReason={fullOnlineDisabledReason}
                language={lang}
              />

              <WalletCheckoutCard
                cashAvailablePaise={wallet?.cash_paise ?? 0}
                creditsAvailablePaise={wallet?.credits_paise ?? 0}
                maxEligiblePaise={activeBreakdown.maxEligibleWalletPaise}
                appliedPaise={activeBreakdown.totalWalletUsedPaise}
                creditsAppliedPaise={activeBreakdown.walletCreditsUsedPaise}
                cashAppliedPaise={activeBreakdown.walletCashUsedPaise}
                remainingWalletAfterPaise={activeBreakdown.remainingTotalWalletAfterPaise}
                useWallet={useWallet}
                customAmountText={customWalletText}
                validationError={activeBreakdown.validationError}
                language={lang}
                onToggleUseWallet={() => {
                  setUseWallet(prev => !prev);
                  setCustomWalletText('');
                }}
                onChangeCustomAmount={setCustomWalletText}
                onUseMax={() => setCustomWalletText('')}
                onClear={() => {
                  setUseWallet(false);
                  setCustomWalletText('');
                }}
                onOpenAddMoney={onOpenAddMoney}
              />

              <CheckoutPriceBreakdown
                breakdown={activeBreakdown}
                selectedServices={selectedServices}
                expanded={priceBreakdownExpanded}
                onToggleExpanded={handleToggleBreakdown}
                language={lang}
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
  },
  checkoutBlock: {
    gap: 10,
    marginTop: 4
  }
});
