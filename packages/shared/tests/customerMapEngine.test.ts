import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { buildFreeMapHtml, type FreeMapThemeTokens } from '../src/utils/freeMapHtml';

const initialRegion = {
  latitude: 11.08,
  longitude: 77.88,
  latitudeDelta: 0.1,
  longitudeDelta: 0.1
};
const padding = { top: 108, left: 16, right: 52, bottom: 210 };
const page = (customerDiscovery: boolean) =>
  buildFreeMapHtml({
    mode: 'discovery',
    customerDiscovery,
    initialRegion,
    theme: {} as FreeMapThemeTokens
  })
    .split('<script>')[1]
    .split('</script>')[0];

// Run the actual embedded script against a deterministic provider spy. In
// particular, the installed MapLibre version has no supported() function.
function webview(leaflet = false) {
  const events: Array<Record<string, unknown>> = [];
  const offsets = new Map<string, string>();
  let attributionControls = 0;
  let removedVectorCredit = false;
  let center = 77;
  const actions: Array<{ center: number[]; zoom: number }> = [];
  const listeners = new EventEmitter();
  const map = {
    touchZoomRotate: { disableRotation() {} },
    on: listeners.on.bind(listeners),
    addControl() {},
    setPadding() {},
    project: () => ({ x: 180, y: 300 }),
    unproject: ([x, y]: number[]) => ({ lat: 12 - y / 1000, lng: center + x / 1000 }),
    getZoom: () => 14,
    stop: () => listeners.emit('moveend'),
    easeTo: (options: (typeof actions)[number]) => actions.push(options),
    setStyle: () => listeners.emit('style.load')
  };
  const win = {
    innerWidth: 360,
    innerHeight: 800,
    addEventListener() {},
    ReactNativeWebView: { postMessage: (s: string) => events.push(JSON.parse(s)) }
  };
  const doc = {
    addEventListener() {},
    getElementById(id: string) {
      if (id === 'qc-credits') return { getBoundingClientRect: () => ({ height: 15 }) };
      assert.equal(id, 'qc-vector-credit');
      return {
        remove() {
          removedVectorCredit = true;
        }
      };
    },
    documentElement: {
      classList: { add() {}, toggle() {} },
      style: { setProperty: (key: string, value: string) => offsets.set(key, value) }
    }
  };
  const provider = {
    Map: function () {
      return map;
    },
    AttributionControl: function () {
      attributionControls++;
    }
  };
  const script = page(true).replace(
    'function customerPins(',
    'window.pins = customerPins; function customerPins('
  );
  const pans: number[][] = [];
  const fallback = {
    map: () => ({
      ...map,
      getCenter: () => [0, 0],
      project: ([y, x]: number[]) => ({ add: ([dx, dy]: number[]) => [x + dx, y + dy] }),
      unproject: ([x, y]: number[]) => [y, x],
      latLngToContainerPoint: map.project,
      panTo: (point: number[]) => pans.push(point)
    }),
    control: {
      attribution: () => ({
        addTo() {
          attributionControls++;
        }
      })
    },
    tileLayer: () => ({ addTo: () => listeners })
  };
  const run = new Function('window', 'document', 'maplibregl', 'L', script + '\nreturn window;');
  const { __qcMap: api, pins } = run(win, doc, leaflet ? undefined : provider, fallback);
  assert.ok(events.some(e => e.type === 'ready'));
  listeners.emit('moveend');
  actions.length = 0;
  return {
    api,
    pins,
    events,
    actions,
    listeners,
    pans,
    offsets,
    attributionControls,
    removedVectorCredit,
    pan: () => {
      center += 0.2;
    }
  };
}

test('Only customer discovery replaces the compact control with linked credits', () => {
  const html = (customerDiscovery: boolean) =>
    buildFreeMapHtml({
      mode: 'discovery',
      customerDiscovery,
      initialRegion,
      theme: {} as FreeMapThemeTokens
    }).split('<script')[0];
  assert.doesNotMatch(html(false), /id="qc-credits"/);
  const [styles, body] = html(true).split('<body>');
  assert.doesNotMatch(styles, /clip-path:\s*inset\([^;]*--qc-attrib-bottom/);
  assert.match(styles, /#qc-credits\s*\{[^}]*background: transparent/);
  assert.equal(body.match(/id="qc-credits"/g)?.length, 1);
  assert.deepEqual(
    [...body.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map(m => m.slice(1)),
    [
      ['https://openmaptiles.org/', '© OpenMapTiles'],
      ['https://www.openstreetmap.org/copyright', '© OpenStreetMap']
    ]
  );
  for (const raster of [false, true]) {
    const map = webview(raster);
    assert.equal(map.attributionControls, 0);
    assert.equal(map.removedVectorCredit, raster);
    assert.ok(map.events.some(e => e.type === 'creditHeight' && e.height === 15));
    for (const bottom of [268, 431, 112]) {
      map.api.syncDiscovery({
        padding: { ...padding, bottom },
        shops: [],
        attributionBottomOffset: 2
      });
      assert.equal(map.offsets.get('--qc-attrib-bottom'), '2px');
      assert.equal(map.offsets.get('--qc-credit-inset'), '36px');
    }
  }
});

test('Customer engine stays opt-in and all generated scripts parse', () => {
  assert.doesNotMatch(page(false), /function customerController/);
  assert.doesNotThrow(() => new Function(page(false)));
  webview();
});

test('Rapid selections supersede movement, preserve zoom and do not trigger area queries', async () => {
  const { api, actions, listeners, events, pan } = webview();
  api.syncDiscovery({ padding, shops: [] });
  api.focusShop(initialRegion);
  api.focusShop({ latitude: 11.1, longitude: 77.9 });
  api.syncDiscovery({ padding, shops: [] });
  listeners.emit('moveend');
  api.focusShop({ ...initialRegion, onlyIfHidden: true });
  assert.equal(actions.length, 2);
  assert.deepEqual(actions[1].center, [77.9, 11.1]);
  assert.equal(actions[1].zoom, 14);
  assert.equal(
    events.some(e => e.type === 'viewport'),
    false
  );
  listeners.emit('movestart', { originalEvent: {} });
  pan();
  listeners.emit('moveend');
  listeners.emit('moveend');
  await new Promise(resolve => setTimeout(resolve, 190));
  const views = events.filter(e => e.type === 'viewport');
  assert.equal(views.length, 1);
  assert.equal(views[0].north, 12 - padding.top / 1000);
  assert.equal(views[0].south, 12 - (800 - padding.bottom) / 1000);
});

test('Clusters preserve stable IDs, selected state and actual counts in both projections', () => {
  const { pins } = webview();
  const a = { id: 'a', ...initialRegion, label: '8 min' };
  const b = { ...a, id: 'b', isSelected: true };
  for (const vector of [true, false]) {
    const [group] = pins([b, a], 18, vector, true);
    assert.deepEqual(group.clusterMemberIds, ['a', 'b']);
    assert.equal(group.clusterCount, 2);
    assert.equal(group.identical, true);
    assert.equal(group.isSelected, true);
    const adjacent = { ...b, latitude: b.latitude + 0.001 };
    assert.equal(pins([a, adjacent], 10, vector, true).length, 1);
    assert.equal(pins([a, adjacent], 18, vector, true).length, 2);
    assert.equal(pins([a], 10, vector, true)[0].label, '');
    assert.equal(pins([b], 10, vector, true)[0].label, '8 min');
    assert.equal(pins([a], 18, vector, true)[0].label, '8 min');
  }
});

test('Tile failure stays actionable through idle and explicit retry recovers', () => {
  const { api, listeners, events } = webview();
  listeners.emit('error', { tile: {} });
  listeners.emit('idle');
  assert.equal(events.at(-1)?.status, 'error');
  api.retryTiles({});
  listeners.emit('idle');
  assert.equal(events.at(-1)?.status, 'ok');
});

test('Leaflet fallback positions the shop above the sheet and skips identical padding', () => {
  const { api, pans } = webview(true);
  api.syncDiscovery({ padding, shops: [] });
  api.focusShop(initialRegion);
  api.syncDiscovery({ padding, shops: [] });
  assert.equal(pans.length, 3);
  assert.deepEqual(pans.at(-1), [
    initialRegion.latitude + (padding.bottom - padding.top) / 2,
    initialRegion.longitude + (padding.right - padding.left) / 2
  ]);
});
