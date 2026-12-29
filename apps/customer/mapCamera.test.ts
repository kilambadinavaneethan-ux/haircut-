import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cameraCommand,
  regionFor,
  selectedSalon,
  isViewport,
  type CameraTarget
} from './src/components/map/mapCamera';

const shops = ['A', 'B', 'C'].map((id, i) => ({
  id,
  latitude: 11.08 + i * 0.005,
  longitude: 77.88
}));
test('Selection follows salon IDs across refreshed wait rankings, removals and empty results', () => {
  assert.equal(selectedSalon([...shops].reverse(), 'B')?.id, 'B');
  assert.equal(selectedSalon([shops[2], shops[0]], 'B')?.id, 'C');
  assert.equal(selectedSalon([], 'C'), null);
});
test('Only the last valid swipe can focus after delayed map startup, without resetting zoom', () => {
  const intents = shops.map(({ id }): CameraTarget => ({
    kind: 'shop',
    id,
    durationMs: 390,
    onlyIfHidden: false
  }));
  const commands = intents.map(target => cameraCommand(target, shops[2], true)).filter(Boolean);
  assert.deepEqual(commands, [
    {
      method: 'focusShop',
      payload: {
        latitude: shops[2].latitude,
        longitude: 77.88,
        durationMs: 390,
        onlyIfHidden: false
      }
    }
  ]);
  assert.equal(cameraCommand(intents[0], null, true), null);
  assert.equal(
    cameraCommand({ ...intents[2], kind: 'shop', id: 'C', onlyIfHidden: true }, shops[2], false)
      ?.payload.durationMs,
    0
  );
});
test('Only explicit region commands change radius and bogus bridge bounds are rejected', () => {
  const area = regionFor(shops[0], 5);
  assert.equal(area.latitude, 11.08);
  assert.equal(regionFor(shops[0], 10).longitudeDelta, area.longitudeDelta * 2);
  assert.equal(
    cameraCommand({ kind: 'area', center: shops[0], radius: 5, durationMs: 920 }, null, true)
      ?.method,
    'animateToRegion'
  );
  const box = { ...shops[0], south: 11, north: 11.2, west: 77.82, east: 77.91, zoom: 14 };
  assert.ok(isViewport(box));
  assert.ok(!isViewport({ ...box, west: NaN }));
  assert.ok(!isViewport({ ...box, south: 12 }));
});
