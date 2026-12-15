import {
  type Barber,
  formatCurrencyINR,
  type Service,
  type ServiceAudience,
  type ShopOpenEvaluation,
  type StylistPreferenceGender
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
  bookingMode: BookingMode;
  selectedSlotIso: string | null;
  openEvaluation: ShopOpenEvaluation;
  hasActiveTicket: boolean;
  serviceCount: number;
  isJoining: boolean;
}): FooterActionState {
  const {
    fee,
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
        fee > 0 ? `Pay ${formatCurrencyINR(fee)} & Confirm Appointment →` : 'Confirm Appointment →',
      disabled: isJoining,
      actionKind: 'submit_booking'
    };
  }

  return {
    label: fee > 0 ? `Pay ${formatCurrencyINR(fee)} & Join Queue →` : 'Join Queue →',
    disabled: isJoining,
    actionKind: 'submit_booking'
  };
}

export interface PaymentBreakdownViewModel {
  serviceCountLabel: string;
  subtotalText: string;
  feeText: string;
  payAtSalonText: string;
  payNowText: string | null;
  totalCustomerCostText: string;
  isFreeFee: boolean;
}

export function buildPaymentBreakdown(params: {
  serviceCount: number;
  serviceSubtotalPaise: number;
  feePaise: number;
}): PaymentBreakdownViewModel {
  const { serviceCount, serviceSubtotalPaise, feePaise } = params;
  const isFreeFee = feePaise <= 0;
  const serviceCountLabel = serviceCount === 1 ? '1 service' : `${serviceCount} services`;

  return {
    serviceCountLabel,
    subtotalText: formatCurrencyINR(serviceSubtotalPaise),
    feeText: isFreeFee ? 'FREE' : formatCurrencyINR(feePaise),
    payAtSalonText: formatCurrencyINR(serviceSubtotalPaise),
    payNowText: isFreeFee ? null : formatCurrencyINR(feePaise),
    totalCustomerCostText: formatCurrencyINR(serviceSubtotalPaise + Math.max(0, feePaise)),
    isFreeFee
  };
}
