// Editorial styles describe the reference only. Match an explicitly listed technique.
export const looks = [
  { id: 'low', en: 'Low fade', ta: 'லோ ஃபேட்', match: /\blow[ -]?(skin[ -]?)?fade\b|லோ ஃபேட்/i },
  { id: 'layer', en: 'Layer cut', ta: 'லேயர் கட்', match: /\blayer(ed|s)?\b|லேயர்/i },
  { id: 'mid', en: 'Mid fade', ta: 'மிட் ஃபேட்', match: /\bmid[ -]?(skin[ -]?)?fade\b|மிட் ஃபேட்/i },
  {
    id: 'braid',
    en: 'Bridal hairstyles',
    ta: 'மணப்பெண் சிகையலங்காரம்',
    match: /bridal.*(hair|braid|updo)|மணப்பெண் சிகை/i
  },
  { id: 'high', en: 'High fade', ta: 'ஹை ஃபேட்', match: /\bhigh[ -]?(skin[ -]?)?fade\b|ஹை ஃபேட்/i },
  {
    id: 'crop',
    en: 'Textured crop',
    ta: 'டெக்ஸ்சர்டு கிராப்',
    match: /textured[ -]?crop|டெக்ஸ்சர்டு கிராப்/i
  },
  { id: 'french', en: 'French crop', ta: 'ஃபிரெஞ்ச் கிராப்', match: /french[ -]?crop|ஃபிரெஞ்ச் கிராப்/i },
  {
    id: 'classic',
    en: 'Classic haircut',
    ta: 'கிளாசிக் ஹேர்கட்',
    match: /classic (hair ?)?cut|கிளாசிக் ஹேர்கட்/i
  },
  { id: 'curly', en: 'Curly hairstyles', ta: 'சுருள் முடி', match: /\bcurl(y|s|ing)?\b|சுருள்/i },
  { id: 'beard', en: 'Beard styles', ta: 'தாடி அலங்காரம்', match: /\bbeard\b|தாடி/i },
  { id: 'colour', en: 'Hair colour', ta: 'முடி வண்ணம்', match: /hair colo[u]?r|balayage|முடி வண்ணம்/i }
] as const;
export type Look = (typeof looks)[number];
export function parseSaved(raw?: string | null): string[] {
  try {
    const ids: unknown = JSON.parse(raw || '[]');
    return Array.isArray(ids) ? looks.filter(l => ids.includes(l.id)).map(l => l.id) : [];
  } catch {
    return [];
  }
}
export function matchLook(look: Look, names?: readonly string[]) {
  return names?.find(name => look.match.test(name));
}
