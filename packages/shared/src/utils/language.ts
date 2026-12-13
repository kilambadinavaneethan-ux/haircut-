export type Language = 'en';

export function translate(key: string, _lang: Language = 'en'): string {
  void _lang;
  return key;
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
  _lang: Language = 'en',
  timeZone = 'Asia/Kolkata'
): string {
  void _lang;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(d);
}
