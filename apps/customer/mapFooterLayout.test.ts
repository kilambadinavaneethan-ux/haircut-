import assert from 'node:assert/strict';
import test from 'node:test';
import { mapFooterLayout } from './src/components/map/mapFooterLayout';

test('Credits clear the home indicator and stay put when the capsule changes size', () => {
  for (const safeBottom of [0, 16, 24, 34, 48]) {
    for (const textHeight of [14, 20, 42]) {
      const normal = mapFooterLayout(safeBottom, textHeight, 66);
      for (const barHeight of [58, 66, 76]) {
        const layout = mapFooterLayout(safeBottom, textHeight, barHeight);
        assert.equal(layout.creditBottom - safeBottom, 2);
        assert.equal(layout.navigationOffset - layout.creditBottom - textHeight, 5);
        assert.equal(layout.navigationOffset, normal.navigationOffset);
        assert.equal(layout.previewBottom - layout.navigationOffset - barHeight, 10);
      }
    }
  }
});
