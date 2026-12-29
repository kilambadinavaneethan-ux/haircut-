import assert from 'node:assert/strict';
import test from 'node:test';
import { HOME_SERVICE_CATEGORIES, PROMO_BANNERS } from './src/constants/homeRedesign';
import { homeGradient, homeSurfaces } from './src/theme/homeSurface';
import type { ShopWithQueueInfo } from './src/utils/geo';
import { homeShelves, liveQueueSalons } from './src/utils/homeShelves';

test('each promotion has a unique gradient in both modes and ends at the page colour', () => {
  const actions = PROMO_BANNERS.map(p => p.action);
  assert.equal(new Set(actions).size, 6);
  for (const mode of ['light', 'dark'] as const) {
    const palettes = homeSurfaces[mode];
    assert.equal(new Set(actions.map(a => palettes[a].join())).size, 6);
    for (const action of actions) {
      for (const [header, surface] of [
        [0, 0],
        [164, 616],
        [204, 654],
        [360, 844],
        [310, 400]
      ]) {
        const css = homeGradient(mode, action, header, surface);
        assert.ok(css.endsWith((mode === 'dark' ? '#100E0D' : '#FAF8F4') + ' 100%)'));
        const stops = Array.from(css.matchAll(/(\d+)%/g), m => Number(m[1]));
        assert.equal(stops.length, 7);
        assert.equal(stops[0], 0);
        assert.ok(stops.every((n, i) => i === 0 || n > stops[i - 1]));
      }
    }
  }
});
test('the baseline light gradient follows the specified stops and shifts with header size', () => {
  assert.equal(
    homeGradient('light', 'nearby', 192, 600),
    'linear-gradient(180deg, #321912 0%, #542D20 15%, #89543A 32%, #BE8863 50%, #EAD0B5 68%, #F5E9DA 85%, #FAF8F4 100%)'
  );
  assert.match(homeGradient('light', 'nearby', 280, 700), /#89543A 40%/);
  assert.match(homeGradient('dark', 'nearby', 192, 600), /#211815 70%/);
});
function shop(id: string, fields: Record<string, unknown> = {}) {
  return {
    id,
    stale: false,
    queueLength: 0,
    estimatedWaitMinutes: 0,
    hasAvailableBarber: true,
    ...fields
  } as ShopWithQueueInfo;
}
test('only known, current live queues get ranked, and only staffed empty queues qualify for immediate service', () => {
  const candidates = [
    shop('busy', { queueLength: 2, estimatedWaitMinutes: 30 }),
    shop('stale', { stale: true }),
    shop('unknown', { queueLength: null }),
    shop('appointments', { supports_live_queue: false }),
    shop('invalid', { estimatedWaitMinutes: Infinity }),
    shop('missing', { estimatedWaitMinutes: -1 }),
    shop('unconfirmed', { hasAvailableBarber: false }),
    shop('open')
  ];
  const live = liveQueueSalons(candidates);
  assert.deepEqual(
    live.map(s => s.id),
    ['unconfirmed', 'open', 'busy']
  );
  const shelves = homeShelves(candidates, live, [], [], true);
  assert.deepEqual(
    shelves.find(s => s.id === 'now')?.shops.map(s => s.id),
    ['open']
  );
  assert.equal(candidates[0].id, 'busy');
});
test('empty, repeated and unsupported rating shelves are removed without discarding distinct history', () => {
  const a = shop('a', { rating_avg: 4.5, rating_count: 20 });
  const b = shop('b', { rating_avg: 5, rating_count: 0 });
  const c = shop('c', { rating_avg: 4.8, rating_count: 3 });
  const d = shop('d', { rating_avg: 5, rating_count: 0.5 });
  const shelves = homeShelves([a, b, c, d], [], [d, c, b, a], [b], false);
  assert.deepEqual(
    shelves.map(s => s.id),
    ['nearby', 'rated', 'recent']
  );
  assert.equal(shelves[0].en, 'Explore salons');
  assert.deepEqual(shelves[1].shops, [c, a]);
  assert.deepEqual(homeShelves([], [], [], [], false), []);
});
test('hair and facial services stay distinct, with Tamil terms for the service strip', () => {
  const matches = (category: string, service: string) =>
    HOME_SERVICE_CATEGORIES.find(x => x.id === category)!.keywords.some(word =>
      service.includes(word)
    );
  assert.ok(matches('haircut', 'skin fade & line-up'));
  assert.ok(!matches('facial', 'skin fade & line-up'));
  assert.ok(!matches('beard', 'hair trimming'));
  assert.ok(matches('beard', 'தாடி'));
  assert.ok(matches('bridal', 'மணப்பெண் அலங்காரம்'));
});
