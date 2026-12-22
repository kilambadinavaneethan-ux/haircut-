import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  LOADING_ANIMATION_POOLS,
  LOADING_ANIMATION_REGISTRY,
  resolvePoolForContext,
  TRIMLY_LOADING_THEME
} from '../../../apps/customer/src/components/loading/LoadingAnimationRegistry';
import {
  createEmptyRotationStore,
  deserializeRotationStore,
  pickNextAnimationFromPool
} from '../../../apps/customer/src/components/loading/LoadingAnimationManager';
import {
  getContextualLoadingMessage,
  getSlowLoadingHint,
  LOADING_MESSAGES
} from '../../../apps/customer/src/components/loading/LoadingMessages';

const ROOT = path.resolve(__dirname, '../../..');

describe('Trimly Customer Dynamic Loading Animation System', () => {
  it('registers exactly 25 unique animations including 5 Trimly exclusives', () => {
    assert.equal(LOADING_ANIMATION_REGISTRY.length, 25);
    const ids = new Set(LOADING_ANIMATION_REGISTRY.map(a => a.id));
    assert.equal(ids.size, 25);

    const exclusives = LOADING_ANIMATION_REGISTRY.filter(a => a.isTrimlyExclusive).map(a => a.id);
    assert.deepEqual(exclusives, [
      'scissors_cutting',
      'moving_comb',
      'rotating_trimly_logo',
      'barber_pole',
      'golden_logo_reveal'
    ]);

    const determinates = LOADING_ANIMATION_REGISTRY.filter(a => a.isDeterminate).map(a => a.id);
    assert.deepEqual(determinates, ['liquid_fill', 'percentage_bar', 'battery_charge']);
  });

  it('uses context-aware pools and never picks determinate loaders without real progress', () => {
    assert.equal(resolvePoolForContext('location', false), 'location');
    assert.equal(resolvePoolForContext('queue', false), 'queue');
    assert.equal(resolvePoolForContext('button', false), 'button');
    assert.equal(resolvePoolForContext('content', false), 'content');
    assert.equal(resolvePoolForContext('startup', false), 'startup');
    assert.equal(resolvePoolForContext('general', false), 'general');
    assert.equal(resolvePoolForContext('determinate', false), 'general');
    assert.equal(resolvePoolForContext('payment', true), 'determinate');
  });

  it('cycles through every animation once per shuffle and never repeats consecutively', () => {
    let store = createEmptyRotationStore();
    const poolSize = LOADING_ANIMATION_POOLS.general.length;
    const seen = new Set<string>();
    let prev: string | null = null;

    for (let i = 0; i < poolSize * 3; i++) {
      const { picked, nextStore } = pickNextAnimationFromPool(store, 'general');
      if (prev !== null) {
        assert.notEqual(picked, prev, `Immediate repeat at step ${i}: ${picked}`);
      }
      if (i < poolSize) seen.add(picked);
      prev = picked;
      store = nextStore;
    }
    assert.equal(seen.size, poolSize, 'Must show every animation once before reshuffling');

    // Separate pools remain independent and persist across serialize/deserialize
    const locPick = pickNextAnimationFromPool(store, 'location');
    const restored = deserializeRotationStore(JSON.stringify(locPick.nextStore));
    assert.equal(restored.pools.location?.last, locPick.picked);
    assert.equal(restored.pools.general?.last, store.pools.general?.last);
  });

  it('provides English and Tamil contextual loading messages and brand palette', () => {
    assert.equal(TRIMLY_LOADING_THEME.light.primary, '#3C2117');
    assert.equal(TRIMLY_LOADING_THEME.light.gold, '#C9A968');
    assert.equal(TRIMLY_LOADING_THEME.light.background, '#FAF8F3');
    assert.ok(Object.keys(LOADING_MESSAGES).length >= 12);
    assert.ok(getContextualLoadingMessage('location', 'en').length > 0);
    assert.ok(getContextualLoadingMessage('location', 'ta').length > 0);
    assert.ok(getSlowLoadingHint('ta').length > 0);
  });

  it('replaces all ActivityIndicator and LoadingState usages in Customer App and gates gallery to __DEV__', () => {
    const customerRoot = path.join(ROOT, 'apps/customer/src');
    const leftoverAI: string[] = [];
    const leftoverLS: string[] = [];
    const scan = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) scan(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) {
          const src = fs.readFileSync(full, 'utf8');
          if (/<ActivityIndicator\b/.test(src)) leftoverAI.push(full);
          if (/<LoadingState\b/.test(src)) leftoverLS.push(full);
        }
      }
    };
    scan(customerRoot);
    assert.deepEqual(leftoverAI, [], `Leftover ActivityIndicator: ${leftoverAI.join(', ')}`);
    assert.deepEqual(leftoverLS, [], `Leftover LoadingState: ${leftoverLS.join(', ')}`);

    const gallerySrc = fs.readFileSync(
      path.join(customerRoot, 'components/loading/LoadingAnimationGallery.tsx'),
      'utf8'
    );
    assert.ok(gallerySrc.includes('if (!__DEV__) return null;'));

    const brandSrc = fs.readFileSync(
      path.join(customerRoot, 'components/loading/animations/TrimlyBrandAnimations.tsx'),
      'utf8'
    );
    assert.ok(brandSrc.includes('<TrimlyLogo variant="transparent"'));
  });
});
