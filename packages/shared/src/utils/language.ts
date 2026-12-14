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
