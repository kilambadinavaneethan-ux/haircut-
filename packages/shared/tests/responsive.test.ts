import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutMetrics, tabTrackWidth, scannerSize } from '../../ui/src/layout/metrics';
const edges = { left: 0, right: 0, top: 24, bottom: 16 };
test('layout boundaries are based on the usable window', () => {
  for (const [width, name] of [
    [320, 'extraSmall'],
    [359, 'extraSmall'],
    [360, 'small'],
    [389, 'small'],
    [390, 'standard'],
    [429, 'standard'],
    [430, 'large'],
    [599, 'large'],
    [600, 'tablet'],
    [899, 'tablet'],
    [900, 'expanded']
  ] as const) {
    assert.equal(layoutMetrics(width + 20, 640, 1, { ...edges, left: 12, right: 8 }).size, name);
  }
  assert.equal(layoutMetrics(360, 640, 1, edges).short, true);
  assert.equal(layoutMetrics(390, 844, 1, edges).stack, false);
  assert.equal(layoutMetrics(390, 844, 2, edges).stack, true);
});
test('phone and tablet grids, scanner and tab touch bounds at 100–200% text', () => {
  for (const [w, h] of [
    [320, 568],
    [360, 640],
    [360, 800],
    [375, 812],
    [390, 844],
    [412, 915],
    [430, 932],
    [600, 960],
    [768, 1024],
    [1024, 1366],
    [1366, 768]
  ]) {
    for (const scale of [1, 1.3, 1.5, 2]) {
      const metrics = layoutMetrics(w, h, scale, edges);
      const n = metrics.columns(158, 10, 4);
      assert.ok(n >= 1 && n <= 4);
      assert.ok(n === 1 || n * 158 * scale + 10 * (n - 1) <= metrics.contentWidth);
      assert.ok(metrics.contentWidth + metrics.gutter * 2 <= w);
      const track = tabTrackWidth(w - 42, 5, scale, 4);
      assert.ok((track - 16) / 5 >= 48);
      const camera = h * 0.4;
      assert.ok(scannerSize(w, camera) <= Math.min(w, camera, 280));
    }
  }
  assert.equal(scannerSize(280, 190), 158);
  assert.equal(scannerSize(0, 0), 0);
});
