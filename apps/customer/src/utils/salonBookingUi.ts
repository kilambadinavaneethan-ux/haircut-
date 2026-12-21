import {
  type Barber,
  formatCurrencyINR,
  type Language,
  type Service,
  type ServiceAudience,
  type ShopOpenEvaluation,
  type StylistPreferenceGender,
  translate
} from '@quickcut/shared';

export type BookingMode = 'live_queue' | 'appointment';

export type AudienceFilterOptionKey = 'all' | ServiceAudience | 'common';

export interface AudienceDropdownOption {
  key: AudienceFilterOptionKey;
  label: string;
}

export function getAvailableServiceAudiences(
  services: readonly Service[]
): AudienceDropdownOption[] {
  const present = new Set<ServiceAudience>();
  services.forEach(svc => {
    const aud = svc.service_audience ?? 'all';
    if (aud === 'men' || aud === 'women' || aud === 'all') {
      present.add(aud);
    }
  });

  if (present.size <= 1) {
    return [];
  }

  const options: AudienceDropdownOption[] = [{ key: 'all', label: 'All Services' }];
  if (present.has('men')) options.push({ key: 'men', label: "Men's Services" });
  if (present.has('women')) options.push({ key: 'women', label: "Women's Services" });
  if (present.has('all')) options.push({ key: 'common', label: 'Common Services' });
  return options;
}

export function getStylistPreferenceLabel(params: {
  barberId: string | null;
  preferredGender: StylistPreferenceGender;
  barbers: readonly Barber[];
}): string {
  const { barberId, preferredGender, barbers } = params;
  if (barberId) {
    const found = barbers.find(b => b.id === barberId);
    if (found) return found.display_name || found.name;
  }
  if (preferredGender === 'male') return 'Male stylist';
  if (preferredGender === 'female') return 'Female stylist';
  return 'Any qualified stylist';
}

export interface FooterActionState {
  label: string;
  disabled: boolean;
  actionKind:
    | 'view_queue'
    | 'closed'
    | 'paused'
    | 'select_service'
    | 'select_slot'
    | 'submit_booking'
    | 'loading_price';
}

export function resolveFooterActionState(params: {
  fee: number | null;
  creditsWaived?: boolean;
  bookingMode: BookingMode;
  selectedSlotIso: string | null;
  openEvaluation: ShopOpenEvaluation;
  hasActiveTicket: boolean;
  serviceCount: number;
  isJoining: boolean;
}): FooterActionState {
  const {
    fee,
    creditsWaived = false,
    bookingMode,
    selectedSlotIso,
    openEvaluation,
    hasActiveTicket,
    serviceCount,
    isJoining
  } = params;

  if (bookingMode === 'live_queue' && hasActiveTicket) {
    return {
      label: 'View My Queue',
      disabled: false,
      actionKind: 'view_queue'
    };
  }

  if (bookingMode === 'live_queue' && !openEvaluation.isOpen) {
    if (openEvaluation.reason === 'paused') {
      return {
        label: 'Queue Paused',
        disabled: true,
        actionKind: 'paused'
      };
    }
    return {
      label: 'Shop Closed',
      disabled: true,
      actionKind: 'closed'
    };
  }

  if (serviceCount === 0) {
    return {
      label: 'Select a Service',
      disabled: true,
      actionKind: 'select_service'
    };
  }

  if (fee == null) {
    return {
      label: 'Loading pricing...',
      disabled: true,
      actionKind: 'loading_price'
    };
  }

  const payableOnlinePaise = creditsWaived ? 0 : Math.max(0, fee);

  if (bookingMode === 'appointment') {
    if (!selectedSlotIso) {
      return {
        label: 'Select Date & Time',
        disabled: true,
        actionKind: 'select_slot'
      };
    }
    return {
      label:
        payableOnlinePaise > 0
          ? `Pay ${formatCurrencyINR(payableOnlinePaise)} & Confirm Appointment →`
          : 'Confirm Appointment →',
      disabled: isJoining,
      actionKind: 'submit_booking'
    };
  }

  return {
    label:
      payableOnlinePaise > 0
        ? `Pay ${formatCurrencyINR(payableOnlinePaise)} & Join Queue →`
        : 'Join Queue →',
    disabled: isJoining,
    actionKind: 'submit_booking'
  };
}

export type ConvenienceFeeDisplayState = 'free' | 'waived' | 'paid';

export interface PaymentBreakdownViewModel {
  serviceCountLabel: string;
  subtotalText: string;
  feeState: ConvenienceFeeDisplayState;
  feeText: string;
  feeSummaryLine: string;
  showFeeNote: boolean;
  feeNoteText: string | null;
  payAtSalonText: string;
  payNowText: string | null;
  totalCustomerCostText: string;
  isFreeFee: boolean;
  isWaivedFee: boolean;
}

export function buildPaymentBreakdown(params: {
  serviceCount: number;
  serviceSubtotalPaise: number;
  feePaise: number;
  creditsWaived?: boolean;
  lang?: Language;
}): PaymentBreakdownViewModel {
  const {
    serviceCount,
    serviceSubtotalPaise,
    feePaise,
    creditsWaived = false,
    lang = 'en'
  } = params;
  const safeFeePaise = Math.max(0, Math.round(feePaise));
  const isFreeFee = safeFeePaise <= 0;
  const isWaivedFee = !isFreeFee && creditsWaived;
  const feeState: ConvenienceFeeDisplayState = isFreeFee
    ? 'free'
    : isWaivedFee
      ? 'waived'
      : 'paid';
  const serviceCountLabel = serviceCount === 1 ? '1 service' : `${serviceCount} services`;
  const feeValueText =
    feeState === 'free'
      ? lang === 'ta'
        ? 'இலவசம்'
        : 'FREE'
      : feeState === 'waived'
        ? lang === 'ta'
          ? 'தள்ளுபடி'
          : 'Waived'
        : formatCurrencyINR(safeFeePaise);
  const feeSummaryLine =
    feeState === 'free'
      ? translate('convenience_fee_free', lang)
      : feeState === 'waived'
        ? translate('convenience_fee_waived', lang)
        : `${lang === 'ta' ? 'வசதிக் கட்டணம்' : 'Convenience fee'}: ${formatCurrencyINR(safeFeePaise)}`;
  const showFeeNote = feeState === 'paid';
  const payableFeePaise = feeState === 'paid' ? safeFeePaise : 0;

  return {
    serviceCountLabel,
    subtotalText: formatCurrencyINR(serviceSubtotalPaise),
    feeState,
    feeText: feeValueText,
    feeSummaryLine,
    showFeeNote,
    feeNoteText: showFeeNote ? translate('convenience_fee_note', lang) : null,
    payAtSalonText: formatCurrencyINR(serviceSubtotalPaise),
    payNowText: feeState === 'paid' ? formatCurrencyINR(safeFeePaise) : null,
    totalCustomerCostText: formatCurrencyINR(serviceSubtotalPaise + payableFeePaise),
    isFreeFee,
    isWaivedFee
  };
}
