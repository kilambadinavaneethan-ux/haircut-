import type { Language } from '@quickcut/shared';

const OWNER_STRINGS: Record<string, { en: string; ta: string }> = {
  good_morning: { en: 'Good morning', ta: 'காலை வணக்கம்' },
  good_afternoon: { en: 'Good afternoon', ta: 'மதிய வணக்கம்' },
  good_evening: { en: 'Good evening', ta: 'மாலை வணக்கம்' },
  open: { en: 'Open', ta: 'திறந்துள்ளது' },
  paused: { en: 'Paused', ta: 'இடைநிறுத்தப்பட்டது' },
  closed: { en: 'Closed', ta: 'மூடப்பட்டது' },
  queue_open: { en: 'Queue Open', ta: 'வரிசை திறந்துள்ளது' },
  queue_paused: { en: 'Queue Paused', ta: 'வரிசை நிறுத்தப்பட்டது' },
  pause: { en: 'Pause', ta: 'நிறுத்து' },
  resume: { en: 'Resume', ta: 'தொடர்' },
  todays_overview: { en: "TODAY'S OVERVIEW", ta: 'இன்றைய சுருக்கம்' },
  revenue: { en: 'Revenue', ta: 'வருவாய்' },
  served: { en: 'Served', ta: 'முடிந்தது' },
  waiting: { en: 'Waiting', ta: 'காத்திருப்பு' },
  in_service: { en: 'In Service', ta: 'சேவையில்' },
  business_management: { en: 'Business Management', ta: 'வணிக மேலாண்மை' },
  reports: { en: 'Reports', ta: 'அறிக்கைகள்' },
  expenses: { en: 'Expenses', ta: 'செலவுகள்' },
  settlements: { en: 'Settlements', ta: 'தீர்வுகள்' },
  salaries: { en: 'Salaries', ta: 'சம்பளம்' },
  live_salon_status: { en: 'Live Salon Status', ta: 'நேரலை சலூன் நிலை' },
  staff_on_duty: { en: 'Staff on duty', ta: 'பணியில் உள்ளோர்' },
  average_wait: { en: 'Average wait', ta: 'சராசரி காத்திருப்பு' },
  appointments_today: { en: 'Appointments today', ta: 'இன்றைய முன்பதிவுகள்' },
  walkin_customers: { en: 'Walk-in customers', ta: 'நேரடி வாடிக்கையாளர்கள்' },
  revenue_overview: { en: 'Revenue Overview', ta: 'வருவாய் சுருக்கம்' },
  view_all: { en: 'View All', ta: 'அனைத்தும்' },
  no_completed_services: {
    en: 'No completed services yet.',
    ta: 'இதுவரை முடிந்த சேவைகள் இல்லை.'
  },
  home: { en: 'Home', ta: 'முகப்பு' },
  queue: { en: 'Queue', ta: 'வரிசை' },
  staff: { en: 'Staff', ta: 'பணியாளர்கள்' },
  services: { en: 'Services', ta: 'சேவைகள்' },
  profile: { en: 'Profile', ta: 'சுயவிவரம்' }
};

export function ownerT(key: string, language: Language = 'en', fallback?: string): string {
  const entry = OWNER_STRINGS[key];
  if (entry) {
    return language === 'ta' ? entry.ta : entry.en;
  }
  return fallback ?? key;
}
