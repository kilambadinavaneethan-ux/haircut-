import type {
  Barber,
  SalonFacilities,
  SalonFilterCategory,
  SalonType,
  Service,
  ServiceAudience,
  Shop,
  StaffService,
  StylistPreferenceGender
} from '../types/models';
import { SALON_TYPE_COLORS } from '../theme';
import { DEFAULT_CONVENIENCE_FEE_PAISE } from './convenienceFee';
import type { Language } from './language';

export interface SalonTypeBadgeMeta {
  type: SalonType | null;
  label: string;
  labelTa: string;
  shortLabel: string;
  description: string;
  icon: 'cut-outline' | 'sparkles-outline' | 'people-outline' | 'storefront-outline';
  color: string;
  bgColor: string;
  borderColor: string;
}

export const SALON_TYPE_BADGES: Record<SalonType, SalonTypeBadgeMeta> = {
  men: {
    type: 'men',
    label: "Men's Salon",
    labelTa: 'ஆண்கள் சலூன்',
    shortLabel: 'Men',
    description: "Men's haircut, grooming and beard services.",
    icon: 'cut-outline',
    color: SALON_TYPE_COLORS.men,
    bgColor: '#EFF6FF',
    borderColor: '#BFDBFE'
  },
  women: {
    type: 'women',
    label: "Women's Salon",
    labelTa: 'பெண்கள் அழகு நிலையம்',
    shortLabel: 'Women',
    description: 'Beauty, hair care and styling services.',
    icon: 'sparkles-outline',
    color: SALON_TYPE_COLORS.women,
    bgColor: '#F5F3FF',
    borderColor: '#DDD6FE'
  },
  unisex: {
    type: 'unisex',
    label: 'Unisex Salon',
    labelTa: 'அனைவருக்குமான சலூன்',
    shortLabel: 'Unisex',
    description: 'Services for everyone.',
    icon: 'people-outline',
    color: SALON_TYPE_COLORS.unisex,
    bgColor: '#FFFBEB',
    borderColor: '#FDE68A'
  }
};

export function getSalonTypeBadge(
  salonType: SalonType | string | null | undefined,
  lang: Language = 'en'
): SalonTypeBadgeMeta & { localizedLabel: string } {
  if (salonType === 'men' || salonType === 'women' || salonType === 'unisex') {
    const meta = SALON_TYPE_BADGES[salonType];
    return { ...meta, localizedLabel: lang === 'ta' ? meta.labelTa : meta.label };
  }
  const fallback: SalonTypeBadgeMeta = {
    type: null,
    label: 'Salon',
    labelTa: 'சலூன்',
    shortLabel: 'Salon',
    description: 'Salon type confirmation pending.',
    icon: 'storefront-outline',
    color: '#6B7280',
    bgColor: '#F3F4F6',
    borderColor: '#E5E7EB'
  };
  return { ...fallback, localizedLabel: lang === 'ta' ? fallback.labelTa : fallback.label };
}

export type SalonFacilityKey = keyof Omit<SalonFacilities, 'shop_id' | 'updated_at'>;

export interface SalonFacilityDef {
  key: SalonFacilityKey;
  label: string;
  labelTa: string;
  icon: string;
}

export const SALON_FACILITY_DEFS: readonly SalonFacilityDef[] = [
  { key: 'air_conditioning', label: 'Air Conditioning', labelTa: 'ஏசி வசதி', icon: 'snow-outline' },
  { key: 'parking', label: 'Parking', labelTa: 'வாகன நிறுத்துமிடம்', icon: 'car-outline' },
  { key: 'wifi', label: 'Wi-Fi', labelTa: 'வை-பை', icon: 'wifi-outline' },
  { key: 'drinking_water', label: 'Drinking Water', labelTa: 'குடிநீர்', icon: 'water-outline' },
  { key: 'waiting_area', label: 'Waiting Area', labelTa: 'காத்திருப்பு பகுதி', icon: 'cafe-outline' },
  {
    key: 'private_service_room',
    label: 'Private Room',
    labelTa: 'தனி சேவை அறை',
    icon: 'lock-closed-outline'
  },
  {
    key: 'bridal_makeup_room',
    label: 'Bridal Room',
    labelTa: 'மணப்பெண் அறை',
    icon: 'ribbon-outline'
  },
  {
    key: 'hair_wash_station',
    label: 'Hair Wash',
    labelTa: 'ஹேர் வாஷ்',
    icon: 'rainy-outline'
  },
  {
    key: 'female_stylist_available',
    label: 'Female Stylist',
    labelTa: 'பெண் சேவையாளர்',
    icon: 'woman-outline'
  },
  {
    key: 'male_stylist_available',
    label: 'Male Stylist',
    labelTa: 'ஆண் சேவையாளர்',
    icon: 'man-outline'
  },
  {
    key: 'childrens_services',
    label: "Children's Services",
    labelTa: 'குழந்தைகள் சேவை',
    icon: 'happy-outline'
  },
  {
    key: 'wheelchair_accessible',
    label: 'Wheelchair Access',
    labelTa: 'சக்கர நாற்காலி வசதி',
    icon: 'accessibility-outline'
  },
  { key: 'upi_payment', label: 'UPI Payment', labelTa: 'UPI கட்டணம்', icon: 'qr-code-outline' },
  { key: 'cash_payment', label: 'Cash Payment', labelTa: 'ரொக்கக் கட்டணம்', icon: 'cash-outline' },
  {
    key: 'appointment_booking',
    label: 'Appointments',
    labelTa: 'முன்பதிவு',
    icon: 'calendar-outline'
  },
  { key: 'walkin_service', label: 'Walk-in Service', labelTa: 'நேரடி வருகை', icon: 'walk-outline' }
];

export function getEnabledFacilities(
  facilities?: Partial<SalonFacilities> | null
): SalonFacilityDef[] {
  if (!facilities) return [];
  return SALON_FACILITY_DEFS.filter(def => Boolean(facilities[def.key]));
}

export interface ServiceTemplateItem {
  name: string;
  categoryName: string;
  audience: ServiceAudience;
  recommendedMinutes: number;
  supportsLiveQueue: boolean;
  supportsAppointments: boolean;
  isPackage?: boolean;
  requiredResource?: string | null;
}

/**
 * Editable template catalog for Owner setup — contains NO fake prices so owners
 * explicitly confirm and save their own real salon pricing.
 */
export const SALON_SERVICE_TEMPLATES: readonly ServiceTemplateItem[] = [
  // Men
  {
    name: 'Standard Haircut',
    categoryName: 'Haircut',
    audience: 'men',
    recommendedMinutes: 25,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Premium Haircut',
    categoryName: 'Haircut',
    audience: 'men',
    recommendedMinutes: 35,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Fade Haircut',
    categoryName: 'Haircut',
    audience: 'men',
    recommendedMinutes: 35,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Layer Haircut',
    categoryName: 'Haircut',
    audience: 'men',
    recommendedMinutes: 35,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Kids Haircut',
    categoryName: 'Haircut',
    audience: 'men',
    recommendedMinutes: 20,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Hair Styling',
    categoryName: 'Haircut',
    audience: 'men',
    recommendedMinutes: 20,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Head Shave',
    categoryName: 'Haircut',
    audience: 'men',
    recommendedMinutes: 20,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Beard Trimming',
    categoryName: 'Beard',
    audience: 'men',
    recommendedMinutes: 15,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Beard Shaping',
    categoryName: 'Beard',
    audience: 'men',
    recommendedMinutes: 20,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Clean Shave',
    categoryName: 'Beard',
    audience: 'men',
    recommendedMinutes: 20,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Premium Shave',
    categoryName: 'Beard',
    audience: 'men',
    recommendedMinutes: 25,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Beard Colouring',
    categoryName: 'Beard',
    audience: 'men',
    recommendedMinutes: 30,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Head Massage',
    categoryName: 'Hair Care',
    audience: 'men',
    recommendedMinutes: 20,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Haircut and Beard Combo',
    categoryName: 'Packages',
    audience: 'men',
    recommendedMinutes: 40,
    supportsLiveQueue: true,
    supportsAppointments: true,
    isPackage: true
  },
  {
    name: 'Haircut and Massage Combo',
    categoryName: 'Packages',
    audience: 'men',
    recommendedMinutes: 45,
    supportsLiveQueue: true,
    supportsAppointments: true,
    isPackage: true
  },
  {
    name: 'Premium Grooming Package',
    categoryName: 'Packages',
    audience: 'men',
    recommendedMinutes: 75,
    supportsLiveQueue: false,
    supportsAppointments: true,
    isPackage: true
  },
  {
    name: 'Groom Makeup Package',
    categoryName: 'Packages',
    audience: 'men',
    recommendedMinutes: 90,
    supportsLiveQueue: false,
    supportsAppointments: true,
    isPackage: true
  },

  // Women
  {
    name: 'Hair Trimming',
    categoryName: 'Haircut',
    audience: 'women',
    recommendedMinutes: 25,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: "Women's Layer Haircut",
    categoryName: 'Haircut',
    audience: 'women',
    recommendedMinutes: 45,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Step Haircut',
    categoryName: 'Haircut',
    audience: 'women',
    recommendedMinutes: 45,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Bob Haircut',
    categoryName: 'Haircut',
    audience: 'women',
    recommendedMinutes: 40,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Blow Dry',
    categoryName: 'Haircut',
    audience: 'women',
    recommendedMinutes: 30,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Hair Highlighting',
    categoryName: 'Hair Care',
    audience: 'women',
    recommendedMinutes: 90,
    supportsLiveQueue: false,
    supportsAppointments: true
  },
  {
    name: 'Hair Smoothing',
    categoryName: 'Hair Care',
    audience: 'women',
    recommendedMinutes: 150,
    supportsLiveQueue: false,
    supportsAppointments: true
  },
  {
    name: 'Hair Straightening',
    categoryName: 'Hair Care',
    audience: 'women',
    recommendedMinutes: 150,
    supportsLiveQueue: false,
    supportsAppointments: true
  },
  {
    name: 'Keratin Treatment',
    categoryName: 'Hair Care',
    audience: 'women',
    recommendedMinutes: 120,
    supportsLiveQueue: false,
    supportsAppointments: true
  },
  {
    name: 'Eyebrow Threading',
    categoryName: 'Beauty',
    audience: 'women',
    recommendedMinutes: 10,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Face Threading',
    categoryName: 'Beauty',
    audience: 'women',
    recommendedMinutes: 20,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Makeup',
    categoryName: 'Beauty',
    audience: 'women',
    recommendedMinutes: 60,
    supportsLiveQueue: false,
    supportsAppointments: true,
    requiredResource: 'private_room'
  },
  {
    name: 'Hand Waxing',
    categoryName: 'Waxing',
    audience: 'women',
    recommendedMinutes: 25,
    supportsLiveQueue: true,
    supportsAppointments: true,
    requiredResource: 'private_room'
  },
  {
    name: 'Leg Waxing',
    categoryName: 'Waxing',
    audience: 'women',
    recommendedMinutes: 35,
    supportsLiveQueue: true,
    supportsAppointments: true,
    requiredResource: 'private_room'
  },
  {
    name: 'Manicure',
    categoryName: 'Nail Care',
    audience: 'women',
    recommendedMinutes: 35,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Pedicure',
    categoryName: 'Nail Care',
    audience: 'women',
    recommendedMinutes: 45,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Nail Polish',
    categoryName: 'Nail Care',
    audience: 'women',
    recommendedMinutes: 15,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Nail Art',
    categoryName: 'Nail Care',
    audience: 'women',
    recommendedMinutes: 40,
    supportsLiveQueue: false,
    supportsAppointments: true
  },
  {
    name: 'Nail Extensions',
    categoryName: 'Nail Care',
    audience: 'women',
    recommendedMinutes: 75,
    supportsLiveQueue: false,
    supportsAppointments: true
  },
  {
    name: 'Bridal Makeup',
    categoryName: 'Bridal',
    audience: 'women',
    recommendedMinutes: 180,
    supportsLiveQueue: false,
    supportsAppointments: true,
    requiredResource: 'bridal_room'
  },
  {
    name: 'Engagement Makeup',
    categoryName: 'Bridal',
    audience: 'women',
    recommendedMinutes: 120,
    supportsLiveQueue: false,
    supportsAppointments: true,
    requiredResource: 'bridal_room'
  },
  {
    name: 'Reception Makeup',
    categoryName: 'Bridal',
    audience: 'women',
    recommendedMinutes: 120,
    supportsLiveQueue: false,
    supportsAppointments: true,
    requiredResource: 'bridal_room'
  },
  {
    name: 'Saree Draping',
    categoryName: 'Bridal',
    audience: 'women',
    recommendedMinutes: 30,
    supportsLiveQueue: false,
    supportsAppointments: true,
    requiredResource: 'private_room'
  },
  {
    name: 'Bridal Hairstyle',
    categoryName: 'Bridal',
    audience: 'women',
    recommendedMinutes: 60,
    supportsLiveQueue: false,
    supportsAppointments: true,
    requiredResource: 'bridal_room'
  },
  {
    name: 'Bridal Package',
    categoryName: 'Bridal',
    audience: 'women',
    recommendedMinutes: 240,
    supportsLiveQueue: false,
    supportsAppointments: true,
    isPackage: true,
    requiredResource: 'bridal_room'
  },

  // Common / All
  {
    name: 'Hair Wash',
    categoryName: 'Hair Care',
    audience: 'all',
    recommendedMinutes: 15,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Hair Spa',
    categoryName: 'Hair Care',
    audience: 'all',
    recommendedMinutes: 45,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Hair Colouring',
    categoryName: 'Hair Care',
    audience: 'all',
    recommendedMinutes: 60,
    supportsLiveQueue: false,
    supportsAppointments: true
  },
  {
    name: 'Hair Treatment',
    categoryName: 'Hair Care',
    audience: 'all',
    recommendedMinutes: 45,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Facial',
    categoryName: 'Skin Care',
    audience: 'all',
    recommendedMinutes: 45,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Cleanup',
    categoryName: 'Skin Care',
    audience: 'all',
    recommendedMinutes: 30,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'Face Massage',
    categoryName: 'Skin Care',
    audience: 'all',
    recommendedMinutes: 20,
    supportsLiveQueue: true,
    supportsAppointments: true
  },
  {
    name: 'De-tan Service',
    categoryName: 'Skin Care',
    audience: 'all',
    recommendedMinutes: 30,
    supportsLiveQueue: true,
    supportsAppointments: true
  }
];

export function filterSalonsByCategory<T extends Pick<Shop, 'salon_type'>>(
  salons: readonly T[],
  category: SalonFilterCategory
): T[] {
  if (category === 'all') return [...salons];
  if (category === 'men') {
    return salons.filter(s => s.salon_type === 'men' || s.salon_type === 'unisex');
  }
  if (category === 'women') {
    return salons.filter(s => s.salon_type === 'women' || s.salon_type === 'unisex');
  }
  return salons.filter(s => s.salon_type === 'unisex');
}

export function filterAdminShopsByTypeAndStatus<T extends Pick<Shop, 'salon_type' | 'status'>>(
  shops: readonly T[],
  salonTypeFilter: 'all' | SalonType | 'unclassified',
  statusFilter: 'all' | 'pending' | 'approved' | 'suspended'
): T[] {
  return shops.filter(shop => {
    const matchesStatus = statusFilter === 'all' || shop.status === statusFilter;
    if (!matchesStatus) return false;
    if (salonTypeFilter === 'all') return true;
    if (salonTypeFilter === 'unclassified') return !shop.salon_type;
    return shop.salon_type === salonTypeFilter;
  });
}

export function filterServicesByAudience<T extends Pick<Service, 'service_audience'>>(
  services: readonly T[],
  audienceFilter: 'all' | ServiceAudience | 'common'
): T[] {
  if (audienceFilter === 'all') return [...services];
  const target = audienceFilter === 'common' ? 'all' : audienceFilter;
  return services.filter(svc => (svc.service_audience ?? 'all') === target);
}

export interface MultiServiceBookingSummary {
  serviceCount: number;
  serviceIds: string[];
  originalServicePaise: number;
  discountPaise: number;
  finalServicePaise: number;
  convenienceFeePaise: number;
  customerTotalPaise: number;
  ownerServiceRevenuePaise: number;
  totalDurationMinutes: number;
  allSupportLiveQueue: boolean;
  allSupportAppointments: boolean;
  requiresPrivateRoom: boolean;
}

export function calculateMultiServiceSummary(
  services: readonly Service[],
  convenienceFeePaise: number = DEFAULT_CONVENIENCE_FEE_PAISE
): MultiServiceBookingSummary {
  const seen = new Set<string>();
  let originalServicePaise = 0;
  let discountPaise = 0;
  let totalDurationMinutes = 0;
  let allSupportLiveQueue = services.length > 0;
  let allSupportAppointments = services.length > 0;
  let requiresPrivateRoom = false;

  for (const svc of services) {
    if (!svc || !svc.id || seen.has(svc.id)) continue;
    seen.add(svc.id);
    const pricePaise = Math.max(0, Math.round((Number(svc.price) || 0) * 100));
    const disc = Math.min(pricePaise, Math.max(0, Math.round(Number(svc.discount_paise) || 0)));
    originalServicePaise += pricePaise;
    discountPaise += disc;
    totalDurationMinutes += Math.max(1, Math.round(Number(svc.avg_minutes) || 20));
    if (svc.supports_live_queue === false) allSupportLiveQueue = false;
    if (svc.supports_appointments === false) allSupportAppointments = false;
    if (svc.required_resource === 'private_room' || svc.required_resource === 'bridal_room') {
      requiresPrivateRoom = true;
    }
  }

  const finalServicePaise = Math.max(0, originalServicePaise - discountPaise);
  const feePaise = seen.size > 0 ? Math.max(0, Math.round(convenienceFeePaise || 0)) : 0;

  return {
    serviceCount: seen.size,
    serviceIds: Array.from(seen),
    originalServicePaise,
    discountPaise,
    finalServicePaise,
    convenienceFeePaise: feePaise,
    customerTotalPaise: finalServicePaise + feePaise,
    ownerServiceRevenuePaise: finalServicePaise,
    totalDurationMinutes,
    allSupportLiveQueue,
    allSupportAppointments,
    requiresPrivateRoom
  };
}

export function isStylistQualifiedForServices(
  barber: Pick<Barber, 'id' | 'is_active' | 'gender'>,
  serviceIds: readonly string[],
  staffServices: readonly StaffService[],
  preferredGender: StylistPreferenceGender = 'any'
): boolean {
  if (!barber.is_active) return false;
  if (preferredGender === 'male' && barber.gender !== 'male') return false;
  if (preferredGender === 'female' && barber.gender !== 'female') return false;
  if (serviceIds.length === 0) return true;

  const barberLinks = staffServices.filter(s => s.barber_id === barber.id && s.is_active);
  // Backward compatibility: if the salon hasn't configured explicit skill mappings on this stylist
  // AND no other service restriction blocks them, treat an active stylist as qualified.
  const anyLinksConfiguredInShop = staffServices.some(s => s.is_active);
  if (!anyLinksConfiguredInShop) return true;
  if (barberLinks.length === 0) return false;

  const allowedSet = new Set(barberLinks.map(s => s.service_id));
  return serviceIds.every(id => allowedSet.has(id));
}

export function getQualifiedStylistsForServices<
  T extends Pick<Barber, 'id' | 'is_active' | 'gender'>
>(
  barbers: readonly T[],
  serviceIds: readonly string[],
  staffServices: readonly StaffService[],
  preferredGender: StylistPreferenceGender = 'any'
): T[] {
  return barbers.filter(b =>
    isStylistQualifiedForServices(b, serviceIds, staffServices, preferredGender)
  );
}
