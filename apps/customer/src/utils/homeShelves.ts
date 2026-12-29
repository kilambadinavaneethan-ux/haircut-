import type { ShopWithQueueInfo } from './geo';

export type Shelf = {
  id: 'nearby' | 'now' | 'fastest' | 'rated' | 'saved' | 'recent';
  en: string;
  ta: string;
  shops: ShopWithQueueInfo[];
};
type Rated = ShopWithQueueInfo & { rating_avg?: number; rating_count?: number };
export const homeRating = (s: Rated) =>
  typeof s.rating_avg === 'number' &&
  s.rating_avg > 0 &&
  s.rating_avg <= 5 &&
  typeof s.rating_count === 'number' &&
  Number.isSafeInteger(s.rating_count) &&
  s.rating_count > 0
    ? s.rating_avg
    : 0;

// Apply the same checks to the queue promotion, the rail and its expanded list.
export function liveQueueSalons(candidates: ShopWithQueueInfo[]) {
  return candidates
    .filter(
      s =>
        !s.stale &&
        s.supports_live_queue !== false &&
        s.queueLength != null &&
        Number.isSafeInteger(s.queueLength) &&
        s.queueLength >= 0 &&
        Number.isFinite(s.estimatedWaitMinutes) &&
        s.estimatedWaitMinutes >= 0
    )
    .sort((a, b) => a.estimatedWaitMinutes - b.estimatedWaitMinutes);
}

export function homeShelves(
  nearby: ShopWithQueueInfo[],
  live: ShopWithQueueInfo[],
  saved: ShopWithQueueInfo[],
  recent: ShopWithQueueInfo[],
  located: boolean
) {
  const shelves: Shelf[] = [
    {
      id: 'nearby',
      en: located ? 'Near you' : 'Explore salons',
      ta: located ? 'உங்கள் அருகில்' : 'சலூன்கள்',
      shops: nearby
    },
    {
      id: 'now',
      en: 'Available right now',
      ta: 'இப்போது கிடைக்கும்',
      shops: live.filter(
        s => s.queueLength === 0 && s.hasAvailableBarber === true && s.estimatedWaitMinutes === 0
      )
    },
    {
      id: 'fastest',
      en: 'Shortest waiting time',
      ta: 'குறைந்த காத்திருப்பு நேரம்',
      shops: live
    },
    {
      id: 'rated',
      en: 'Top-rated salons',
      ta: 'சிறந்த மதிப்பீடு பெற்றவை',
      shops: nearby.filter(s => homeRating(s) > 0).sort((a, b) => homeRating(b) - homeRating(a))
    },
    { id: 'saved', en: 'Favourite salons', ta: 'பிடித்த சலூன்கள்', shops: saved },
    { id: 'recent', en: 'Recently visited', ta: 'சமீபத்தில் சென்றவை', shops: recent }
  ];
  const seen = new Set<string>();
  return shelves.filter(s => {
    if (!s.shops.length) return false;
    const signature = s.shops
      .slice(0, 10)
      .map(x => x.id)
      .sort()
      .join('|');
    if (seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });
}
