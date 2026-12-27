import type { Language } from '@quickcut/shared';

export const TRIMLY_COLORS = {
  darkBrown: '#3B2115',
  darkBrownDeep: '#28150C',
  darkBrownCard: '#4E2E1F',
  gold: '#C9A968',
  goldSoft: 'rgba(201, 169, 104, 0.18)',
  goldBorder: 'rgba(201, 169, 104, 0.42)',
  cream: '#FAF8F3',
  white: '#FFFFFF',
  textPrimary: '#211C18',
  textSecondary: '#6A5E55',
  border: '#EAE2D6',
  skeletonBase: '#EFE9DF',
  skeletonHighlight: '#F9F6F0'
} as const;

export const SEARCH_PLACEHOLDERS: readonly string[] = [
  'Search salons, services or stylists',
  'Search for a salon',
  'Search for a haircut',
  'Search for a facial',
  'Search for a stylist',
  'Search for bridal makeup',
  'Search for beard trimming'
];

export type PromoBannerAction = 'live_queue' | 'appointments' | 'fastest' | 'nearby';

export interface PromoBannerItem {
  id: string;
  titleEn: string;
  titleTa: string;
  subtitleEn: string;
  subtitleTa: string;
  ctaEn: string;
  ctaTa: string;
  icon: 'flash-outline' | 'sparkles-outline' | 'navigate-outline' | 'calendar-outline';
  accent: string;
  action: PromoBannerAction;
}

export const PROMO_BANNERS: readonly PromoBannerItem[] = [
  {
    id: 'skip-wait',
    titleEn: 'Skip the Waiting',
    titleTa: 'காத்திருப்பைத் தவிருங்கள்',
    subtitleEn: 'Join a live salon queue from anywhere.',
    subtitleTa: 'எங்கிருந்தும் நேரடி சலூன் வரிசையில் சேருங்கள்.',
    ctaEn: 'Explore Live Queues',
    ctaTa: 'நேரடி வரிசைகள்',
    icon: 'flash-outline',
    accent: '#C9A968',
    action: 'fastest'
  },
  {
    id: 'your-style',
    titleEn: 'Your Style. Your Time.',
    titleTa: 'உங்கள் ஸ்டைல். உங்கள் நேரம்.',
    subtitleEn: 'Book your favourite stylist with ease.',
    subtitleTa: 'உங்களுக்குப் பிடித்த சேவையாளரை முன்பதிவு செய்யுங்கள்.',
    ctaEn: 'Browse Salons',
    ctaTa: 'சலூன்களைப் பார்',
    icon: 'sparkles-outline',
    accent: '#D4B475',
    action: 'nearby'
  },
  {
    id: 'discover-nearby',
    titleEn: 'Discover Nearby Salons',
    titleTa: 'அருகிலுள்ள சலூன்களைக் கண்டறியுங்கள்',
    subtitleEn: 'Find a salon with a shorter wait.',
    subtitleTa: 'குறைந்த காத்திருப்பு நேரமுள்ள சலூனைத் தேர்ந்தெடுக்கவும்.',
    ctaEn: 'Shortest Wait',
    ctaTa: 'குறைந்த காத்திருப்பு',
    icon: 'navigate-outline',
    accent: '#C9A968',
    action: 'fastest'
  },
  {
    id: 'plan-look',
    titleEn: 'Plan Your Perfect Look',
    titleTa: 'சிறந்த தோற்றத்தைத் திட்டமிடுங்கள்',
    subtitleEn: 'Book an appointment in advance.',
    subtitleTa: 'முன்கூட்டியே நேரத்தை முன்பதிவு செய்யுங்கள்.',
    ctaEn: 'Book Appointment',
    ctaTa: 'முன்பதிவு செய்யுங்கள்',
    icon: 'calendar-outline',
    accent: '#D4B475',
    action: 'appointments'
  }
];

export interface HomeServiceCategoryItem {
  id: string;
  labelEn: string;
  labelTa: string;
  icon:
    | 'cut-outline'
    | 'man-outline'
    | 'sparkles-outline'
    | 'happy-outline'
    | 'color-palette-outline'
    | 'water-outline'
    | 'flower-outline'
    | 'grid-outline';
  keywords: readonly string[];
}

export const HOME_SERVICE_CATEGORIES: readonly HomeServiceCategoryItem[] = [
  {
    id: 'haircut',
    labelEn: 'Haircut',
    labelTa: 'முடி வெட்டு',
    icon: 'cut-outline',
    keywords: ['haircut', 'hair cut', 'cut', 'fade', 'trim', 'layer', 'step', 'bob']
  },
  {
    id: 'beard',
    labelEn: 'Beard',
    labelTa: 'தாடி',
    icon: 'man-outline',
    keywords: ['beard', 'shave', 'mustache', 'trimming']
  },
  {
    id: 'styling',
    labelEn: 'Hair Styling',
    labelTa: 'சிகை அலங்காரம்',
    icon: 'sparkles-outline',
    keywords: ['styling', 'blow dry', 'blowdry', 'curls', 'straightening', 'style']
  },
  {
    id: 'facial',
    labelEn: 'Facial',
    labelTa: 'ஃபேஷியல்',
    icon: 'happy-outline',
    keywords: ['facial', 'cleanup', 'clean up', 'de-tan', 'detan', 'glow', 'skin']
  },
  {
    id: 'colour',
    labelEn: 'Hair Colour',
    labelTa: 'முடி வண்ணம்',
    icon: 'color-palette-outline',
    keywords: ['colour', 'color', 'highlight', 'dye', 'balayage', 'henna']
  },
  {
    id: 'spa',
    labelEn: 'Hair Spa',
    labelTa: 'ஹேர் ஸ்பா',
    icon: 'water-outline',
    keywords: ['spa', 'keratin', 'smoothing', 'massage', 'wash', 'oil']
  },
  {
    id: 'makeup',
    labelEn: 'Makeup',
    labelTa: 'மேக்கப்',
    icon: 'flower-outline',
    keywords: ['makeup', 'bridal', 'threading', 'eyebrow', 'waxing', 'manicure', 'pedicure']
  },
  {
    id: 'more',
    labelEn: 'More',
    labelTa: 'மேலும்',
    icon: 'grid-outline',
    keywords: []
  }
];

const HOME_COPY: Record<string, { en: string; ta: string }> = {
  finding_salons_near_you: {
    en: 'Finding salons near you...',
    ta: 'உங்களுக்கு அருகிலுள்ள சலூன்களைத் தேடுகிறோம்...'
  },
  finding_salons_near: {
    en: 'Finding salons near',
    ta: 'அருகிலுள்ள சலூன்கள்:'
  },
  location_prompt_desc: {
    en: 'Allow location access to discover nearby salons and estimate your travel time.',
    ta: 'அருகிலுள்ள சலூன்களைக் கண்டறியவும் பயண நேரத்தைக் கணிக்கவும் இருப்பிட அனுமதி அளிக்கவும்.'
  },
  location_services_off: {
    en: 'Location services are turned off.',
    ta: 'இருப்பிட சேவைகள் முடக்கப்பட்டுள்ளன.'
  },
  location_permission_denied: {
    en: 'Location access is turned off. Choose a location manually to browse salons.',
    ta: 'இருப்பிட அனுமதி மறுக்கப்பட்டது. சலூன்களைப் பார்க்க இருப்பிடத்தைத் தேர்ந்தெடுக்கவும்.'
  },
  location_timeout: {
    en: 'Taking longer than usual to detect your location.',
    ta: 'உங்கள் இருப்பிடத்தைக் கண்டறிய வழக்கத்தை விட அதிக நேரம் ஆகிறது.'
  },
  offline_message: {
    en: 'No internet connection. Check your network and try again.',
    ta: 'இணைய இணைப்பு இல்லை. உங்கள் இணையத்தைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.'
  },
  choose_your_location: {
    en: 'Choose your location',
    ta: 'உங்கள் இருப்பிடத்தைத் தேர்ந்தெடுக்கவும்'
  },
  use_current_location: {
    en: 'Use current location',
    ta: 'தற்போதைய இருப்பிடத்தைப் பயன்படுத்தவும்'
  },
  choose_manually: {
    en: 'Choose Manually',
    ta: 'கைமுறையாகத் தேர்ந்தெடு'
  },
  enable_location: {
    en: 'Enable Location',
    ta: 'இருப்பிடத்தை இயக்கு'
  },
  retry: {
    en: 'Retry',
    ta: 'மீண்டும் முயற்சி'
  },
  select_on_map: {
    en: 'Select on Map',
    ta: 'வரைபடத்தில் தேர்ந்தெடு'
  },
  recent_locations: {
    en: 'Recent Locations',
    ta: 'சமீபத்திய இருப்பிடங்கள்'
  },
  clear_recent: {
    en: 'Clear',
    ta: 'அழி'
  },
  nearby_salons: {
    en: 'Nearby salons',
    ta: 'அருகிலுள்ள சலூன்கள்'
  },
  fastest_available_salons: {
    en: 'Fastest available salons',
    ta: 'குறைந்த காத்திருப்பு நேரமுள்ள சலூன்கள்'
  },
  favourite_salons: {
    en: 'Favourite salons',
    ta: 'விருப்பமான சலூன்கள்'
  },
  your_live_queue: {
    en: 'Your live queue',
    ta: 'உங்கள் நேரடி வரிசை'
  },
  view_my_queue: {
    en: 'View My Queue',
    ta: 'என் வரிசையைப் பார்'
  },
  view_appointment: {
    en: 'View Appointment',
    ta: 'முன்பதிவைப் பார்'
  },
  book_appointment: {
    en: 'Book appointment',
    ta: 'முன்பதிவு செய்யுங்கள்'
  },
  see_all: {
    en: 'See All',
    ta: 'அனைத்தும்'
  },
  map_view: {
    en: 'Map View',
    ta: 'வரைபடம்'
  },
  service_categories: {
    en: 'Services',
    ta: 'சேவைகள்'
  }
};

export function customerHomeT(key: string, language: Language = 'en'): string {
  const entry = HOME_COPY[key];
  if (!entry) return key;
  return language === 'ta' ? entry.ta : entry.en;
}
