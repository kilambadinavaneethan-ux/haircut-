import type { Language } from '@quickcut/shared';

const STAFF_STRINGS: Record<string, { en: string; ta: string }> = {
  // Greetings & Header
  good_morning: { en: 'Good morning', ta: 'காலை வணக்கம்' },
  good_afternoon: { en: 'Good afternoon', ta: 'மதிய வணக்கம்' },
  good_evening: { en: 'Good evening', ta: 'மாலை வணக்கம்' },
  open: { en: 'Open', ta: 'திறந்துள்ளது' },
  paused: { en: 'Paused', ta: 'இடைநிறுத்தப்பட்டது' },
  closed: { en: 'Closed', ta: 'மூடப்பட்டது' },
  queue_paused_banner: {
    en: 'Salon queue is paused — new online check-ins are on hold.',
    ta: 'சலூன் வரிசை இடைநிறுத்தப்பட்டுள்ளது — புதிய ஆன்லைன் பதிவுகள் நிறுத்தப்பட்டுள்ளன.'
  },

  // Stats
  waiting: { en: 'Waiting', ta: 'காத்திருப்பு' },
  in_chair: { en: 'In Chair', ta: 'சேவையில்' },
  served_today: { en: 'Served Today', ta: 'இன்று முடிந்தது' },

  // Availability
  available: { en: 'Available', ta: 'கிடைக்கும்' },
  serving: { en: 'Serving', ta: 'சேவையில்' },
  on_break: { en: 'On Break', ta: 'இடைவேளை' },
  offline: { en: 'Offline', ta: 'ஆஃப்லைன்' },
  shift_completed: { en: 'Shift Completed', ta: 'பணி முடிந்தது' },
  update_availability: { en: 'Update your availability', ta: 'உங்கள் நிலையை மாற்றவும்' },
  take_break: { en: 'Take a Break', ta: 'இடைவேளை எடுக்கவும்' },
  resume_work: { en: 'Resume Work', ta: 'வேலையைத் தொடரவும்' },
  end_shift: { en: 'End Shift', ta: 'பணியை முடிக்கவும்' },
  start_shift: { en: 'Start Shift', ta: 'பணியைத் தொடங்கவும்' },

  // Quick Actions
  scan_qr: { en: 'Scan QR', ta: 'QR ஸ்கேன்' },
  add_walkin: { en: 'Add Walk-in', ta: 'நேரடி வாடிக்கையாளர்' },

  // Currently Serving
  currently_serving: { en: 'CURRENTLY SERVING', ta: 'தற்போதைய சேவை' },
  complete_service: { en: 'Complete Service', ta: 'சேவையை முடிக்கவும்' },

  // Waiting Queue
  waiting_queue: { en: 'Waiting Queue', ta: 'காத்திருப்பு வரிசை' },
  live: { en: 'Live', ta: 'நேரலை' },
  no_customers_waiting: { en: 'No customers waiting', ta: 'காத்திருக்கும் வாடிக்கையாளர்கள் இல்லை' },
  empty_queue_hint: {
    en: 'Scan QR or add a walk-in to get started.',
    ta: 'தொடங்க QR ஸ்கேன் செய்யவும் அல்லது நேரடி வாடிக்கையாளரைச் சேர்க்கவும்.'
  },
  start: { en: 'Start', ta: 'தொடங்கு' },
  verify_qr: { en: 'Verify QR', ta: 'QR சரிபார்' },
  call_next: { en: 'Call Next', ta: 'அடுத்தவரை அழை' },
  continue_service: { en: 'Continue Service', ta: 'சேவையைத் தொடர்' },
  view_details: { en: 'View Details', ta: 'விவரங்களைப் பார்' },

  // Appointments
  upcoming_appointments: { en: 'Upcoming Appointments', ta: 'வரவிருக்கும் முன்பதிவுகள்' },
  view_all: { en: 'View All', ta: 'அனைத்தும்' },

  // Navigation
  home: { en: 'Home', ta: 'முகப்பு' },
  profile: { en: 'Profile', ta: 'சுயவிவரம்' },

  // Profile Sections
  personal_information: { en: 'Personal Information', ta: 'தனிப்பட்ட விவரம்' },
  salon_information: { en: 'Salon Information', ta: 'சலூன் விவரம்' },
  my_performance: { en: 'My Performance', ta: 'என் செயல்திறன்' },
  settings: { en: 'Settings', ta: 'அமைப்புகள்' },
  account: { en: 'Account', ta: 'கணக்கு' }
};

export function staffT(key: string, language: Language = 'en', fallback?: string): string {
  const entry = STAFF_STRINGS[key];
  if (entry) {
    return language === 'ta' ? entry.ta : entry.en;
  }
  return fallback ?? key;
}
