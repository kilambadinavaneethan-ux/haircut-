export type Language = 'en' | 'ta';

export const TRANSLATIONS: Record<string, { en: string; ta: string }> = {
  mens_salon: { en: "Men's Salon", ta: 'ஆண்கள் சலூன்' },
  womens_salon: { en: "Women's Salon", ta: 'பெண்கள் அழகு நிலையம்' },
  unisex_salon: { en: 'Unisex Salon', ta: 'அனைவருக்குமான சலூன்' },
  all_salons: { en: 'All Salons', ta: 'அனைத்து சலூன்கள்' },
  unclassified_salon: { en: 'Unclassified Salon', ta: 'வகைப்படுத்தப்படாத சலூன்' },
  all: { en: 'All', ta: 'அனைத்தும்' },
  men: { en: 'Men', ta: 'ஆண்கள்' },
  women: { en: 'Women', ta: 'பெண்கள்' },
  unisex: { en: 'Unisex', ta: 'இருபாலர்' },
  gender: { en: 'Gender', ta: 'பாலினம்' },
  male: { en: 'Male', ta: 'ஆண்' },
  female: { en: 'Female', ta: 'பெண்' },
  'gender.label': { en: 'Gender', ta: 'பாலினம்' },
  'gender.male': { en: 'Male', ta: 'ஆண்' },
  'gender.female': { en: 'Female', ta: 'பெண்' },
  'gender.all': { en: 'All Genders', ta: 'அனைத்து பாலினங்களும்' },
  all_genders: { en: 'All Genders', ta: 'அனைத்து பாலினங்களும்' },
  create_account: { en: 'Create Account', ta: 'கணக்கை உருவாக்கு' },
  account_type: { en: 'Account Type', ta: 'கணக்கு வகை' },
  full_name: { en: 'Full Name', ta: 'முழுப் பெயர்' },
  email_address: { en: 'Email Address', ta: 'மின்னஞ்சல் முகவரி' },
  phone_number: { en: 'Phone Number', ta: 'கைபேசி எண்' },
  temporary_password: { en: 'Temporary Password', ta: 'தற்காலிக கடவுச்சொல்' },
  select_salon: { en: 'Select Salon', ta: 'சலூனைத் தேர்ந்தெடுக்கவும்' },
  'gender.select_prompt': { en: 'Please select a gender.', ta: 'பாலினத்தைத் தேர்ந்தெடுக்கவும்.' },
  'gender.optional': { en: 'Gender', ta: 'பாலினம்' },
  'gender.prefer_not_to_say': { en: 'Unspecified', ta: 'குறிப்பிடப்படவில்லை' },
  'gender.required': {
    en: 'Please select your gender.',
    ta: 'உங்கள் பாலினத்தைத் தேர்வு செய்யவும்.'
  },
  customer_demographics: {
    en: 'Customer Demographics',
    ta: 'வாடிக்கையாளர் விவரப் பகுப்பாய்வு'
  },
  unspecified: { en: 'Unspecified', ta: 'குறிப்பிடப்படவில்லை' },
  total_customers: { en: 'Total Customers', ta: 'மொத்த வாடிக்கையாளர்கள்' },
  male_customers: { en: 'Male Customers', ta: 'ஆண் வாடிக்கையாளர்கள்' },
  female_customers: { en: 'Female Customers', ta: 'பெண் வாடிக்கையாளர்கள்' },
  new_registrations: { en: 'New Registrations', ta: 'புதிய பதிவுகள்' },
  customer_analytics: { en: 'Customer Analytics', ta: 'வாடிக்கையாளர் பகுப்பாய்வு' },
  salon_categories: { en: 'Salon Categories', ta: 'சலூன் வகைகள்' },
  view_analytics: { en: 'View Analytics', ta: 'பகுப்பாய்வைப் பார்க்கவும்' },
  completed_bookings: { en: 'Completed Bookings', ta: 'நிறைவடைந்த முன்பதிவுகள்' },
  common_services: { en: 'Common Services', ta: 'பொதுவான சேவைகள்' },
  select_services: { en: 'Select Services', ta: 'சேவைகளைத் தேர்வு செய்யவும்' },
  select_stylist: { en: 'Select Stylist', ta: 'சேவையாளரைத் தேர்வு செய்யவும்' },
  book_appointment: { en: 'Book Appointment', ta: 'முன்பதிவு செய்யவும்' },
  join_queue: { en: 'Join Queue', ta: 'வரிசையில் சேரவும்' },
  available_time: { en: 'Available Time', ta: 'கிடைக்கும் நேரம்' },
  estimated_duration: { en: 'Estimated Duration', ta: 'மதிப்பிடப்பட்ட நேரம்' },
  convenience_fee: { en: 'Convenience Fee', ta: 'வசதிக் கட்டணம்' },
  total_amount: { en: 'Total Amount', ta: 'மொத்தத் தொகை' },
  any_qualified_stylist: { en: 'Any Qualified Stylist', ta: 'தகுதியான எந்த சேவையாளரும்' },
  male_stylist: { en: 'Male Stylist', ta: 'ஆண் சேவையாளர்' },
  female_stylist: { en: 'Female Stylist', ta: 'பெண் சேவையாளர்' },
  services: { en: 'Services', ta: 'சேவைகள்' },
  stylists: { en: 'Stylists', ta: 'சேவையாளர்கள்' },
  queue: { en: 'Queue', ta: 'வரிசை' },
  reviews: { en: 'Reviews', ta: 'மதிப்புரைகள்' },
  salon_info: { en: 'Salon Info', ta: 'சலூன் விவரம்' },
  facilities: { en: 'Facilities', ta: 'வசதிகள்' },
  search_salons_placeholder: {
    en: 'Search salons, services or stylists...',
    ta: 'சலூன், சேவை அல்லது சேவையாளரைத் தேடுங்கள்...'
  },
  complete_salon_profile: {
    en: 'Complete your salon profile',
    ta: 'உங்கள் சலூன் விவரத்தை பூர்த்தி செய்யவும்'
  },
  select_salon_type: {
    en: 'Select Your Salon Type',
    ta: 'உங்கள் சலூன் வகையைத் தேர்வு செய்யவும்'
  },
  // Validation & Auth Messages (English + Tamil)
  'validation.full_name_required': {
    en: 'Please enter your full name.',
    ta: 'உங்கள் முழுப் பெயரை உள்ளிடவும்.'
  },
  'validation.full_name_invalid': {
    en: 'Please enter a valid name.',
    ta: 'சரியான பெயரை உள்ளிடவும்.'
  },
  'validation.email_required': {
    en: 'Please enter your email address.',
    ta: 'உங்கள் மின்னஞ்சல் முகவரியை உள்ளிடவும்.'
  },
  'validation.email_invalid': {
    en: 'Please enter a valid email address.',
    ta: 'சரியான மின்னஞ்சல் முகவரியை உள்ளிடவும்.'
  },
  'validation.mobile_required': {
    en: 'Please enter your mobile number.',
    ta: 'உங்கள் மொபைல் எண்ணை உள்ளிடவும்.'
  },
  'validation.mobile_invalid': {
    en: 'Please enter a valid 10-digit mobile number.',
    ta: 'சரியான 10 இலக்க மொபைல் எண்ணை உள்ளிடவும்.'
  },
  'validation.password_required': {
    en: 'Please enter your password.',
    ta: 'உங்கள் கடவுச்சொல்லை உள்ளிடவும்.'
  },
  'validation.password_policy': {
    en: 'Password must be between 6 and 72 characters.',
    ta: 'கடவுச்சொல் 6 முதல் 72 எழுத்துகளுக்குள் இருக்க வேண்டும்.'
  },
  'validation.confirm_password_required': {
    en: 'Please confirm your password.',
    ta: 'உங்கள் கடவுச்சொல்லை உறுதிப்படுத்தவும்.'
  },
  'validation.passwords_mismatch': {
    en: 'Passwords do not match.',
    ta: 'கடவுச்சொற்கள் பொருந்தவில்லை.'
  },
  'validation.terms_required': {
    en: 'Please accept the Terms and Conditions to continue.',
    ta: 'தொடர விதிமுறைகள் மற்றும் நிபந்தனைகளை ஏற்கவும்.'
  },
  'validation.salon_type_required': {
    en: "Please select Men's, Women's or Unisex Salon.",
    ta: 'உங்கள் சலூன் வகையைத் தேர்வு செய்யவும்.'
  },
  'validation.salon_name_required': {
    en: 'Please enter your salon name.',
    ta: 'உங்கள் சலூன் பெயரை உள்ளிடவும்.'
  },
  'validation.salon_address_required': {
    en: 'Please enter your salon address.',
    ta: 'உங்கள் சலூன் முகவரியை உள்ளிடவும்.'
  },
  'validation.salon_location_required': {
    en: 'Please select your salon location on the map.',
    ta: 'உங்கள் சலூன் இருப்பிடத்தைத் தேர்வு செய்யவும்.'
  },
  'validation.pin_invalid': {
    en: 'Please enter a valid 6-digit PIN code.',
    ta: 'சரியான 6 இலக்க அஞ்சல் குறியீட்டை உள்ளிடவும்.'
  },
  'validation.hours_invalid': {
    en: 'Please select valid opening and closing hours.',
    ta: 'சரியான திறப்பு மற்றும் மூடும் நேரத்தைத் தேர்வு செய்யவும்.'
  },
  'validation.joining_code_required': {
    en: 'Please enter your joining code.',
    ta: 'உங்கள் இணைப்புக் குறியீட்டை உள்ளிடவும்.'
  },
  'validation.joining_code_invalid': {
    en: 'Invalid or expired joining code.',
    ta: 'தவறான அல்லது காலாவதியான இணைப்புக் குறியீடு.'
  },
  'validation.salon_required': {
    en: 'Please select a salon.',
    ta: 'ஒரு சலூனைத் தேர்வு செய்யவும்.'
  },
  'validation.unable_join_salon': {
    en: 'Unable to join this salon.',
    ta: 'இந்த சலூனில் இணைய முடியவில்லை.'
  },
  'validation.staff_details_required': {
    en: 'Please complete all required staff details.',
    ta: 'தேவையான அனைத்து ஊழியர் விவரங்களையும் நிரப்பவும்.'
  },
  'validation.complete_required': {
    en: 'Please complete all required fields.',
    ta: 'தேவையான அனைத்து விவரங்களையும் நிரப்பவும்.'
  },
  'validation.check_internet': {
    en: 'Please check your internet connection and try again.',
    ta: 'உங்கள் இணைய இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.'
  },
  'validation.timeout': {
    en: 'Registration is taking longer than expected. Please check your email or sign-in status before retrying.',
    ta: 'பதிவு எதிர்பார்த்ததை விட அதிக நேரம் எடுக்கிறது. மீண்டும் முயற்சிக்கும் முன் உங்கள் மின்னஞ்சலைச் சரிபார்க்கவும்.'
  },
  'validation.registration_success': {
    en: 'Registration successful.',
    ta: 'பதிவு வெற்றிகரமாக முடிந்தது.'
  },
  'validation.registration_failed': {
    en: 'Registration failed. Please try again.',
    ta: 'பதிவு தோல்வியடைந்தது. மீண்டும் முயற்சிக்கவும்.'
  }
};

export function translate(key: string, lang: Language = 'en'): string {
  const entry = TRANSLATIONS[key];
  if (!entry) return key;
  return entry[lang] || entry.en;
}

export function formatCurrencyINR(paise: number, decimals = 0): string {
  const rupees = (Number.isFinite(paise) ? paise : 0) / 100;
  return (
    '₹' +
    rupees.toLocaleString('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    })
  );
}

export function formatDurationLabel(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe} min`;
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
}

export function formatShopLocalDate(
  iso: string | number = Date.now(),
  timeZone = 'Asia/Kolkata'
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(d);
  return ['year', 'month', 'day'].map(type => parts.find(p => p.type === type)?.value).join('-');
}

export function formatShopLocalDateTime(
  iso: string | number,
  lang: Language = 'en',
  timeZone = 'Asia/Kolkata'
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat(lang === 'ta' ? 'ta-IN' : 'en-IN', {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(d);
}
