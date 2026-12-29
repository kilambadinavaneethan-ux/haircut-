import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';
import { looks, matchLook, parseSaved } from './src/utils/lookbook';
import { visitDiscovery } from './src/utils/visitDiscovery';

test('only active service names that match the requested style enable navigation', () => {
  const look = looks.find(l => l.id === 'low')!;
  assert.equal(matchLook(look, ['Haircut', 'High fade', 'Mid fade']), undefined);
  assert.equal(matchLook(look, ['Low skin fade']), 'Low skin fade');
  assert.equal(matchLook(look, ['லோ ஃபேட்']), 'லோ ஃபேட்');
  assert.equal(matchLook(look), undefined);
  assert.equal(
    matchLook(
      looks.find(l => l.id === 'braid')!,
      ['Bridal makeup']
    ),
    undefined
  );
});
test('saved styles tolerate stale IDs and damaged local state', () => {
  assert.deepEqual(parseSaved(null), []);
  assert.deepEqual(parseSaved('...'), []);
  assert.deepEqual(parseSaved('["unknown", "layer", "layer"]'), ['layer']);
});
test('personal shelves only use completed visits and available service matches', () => {
  const shops = [
    { id: 'a', serviceNames: ['Haircut'] },
    { id: 'b', serviceNames: ['haircut'] },
    { id: 'c', serviceNames: ['spa'] }
  ];
  const history = [
    { shop_id: 'a', status: 'completed', service: { name: ' Haircut ' } },
    { shop_id: 'c', status: 'cancelled', service: { name: 'spa' } }
  ];
  assert.deepEqual(visitDiscovery([history[0], ...history], shops), {
    recent: [shops[0]],
    recommended: [{ shop: shops[1], service: 'haircut' }]
  });
  assert.deepEqual(visitDiscovery([], shops), { recent: [], recommended: [] });
});
test('all local styles have WebP artwork within the editorial asset budget', () => {
  const root = path.resolve('apps/customer/assets/editorial');
  let bytes = 0;
  for (const file of readdirSync(root)) {
    const data = readFileSync(path.join(root, file));
    assert.equal(data.subarray(8, 12).toString(), 'WEBP');
    bytes += data.length;
  }
  assert.ok(bytes < 1024 * 1024);
  for (const l of looks) assert.ok(readFileSync(path.join(root, l.id + '.webp')).length > 1000);
});
test('actual SalonImage falls back to the brand after a failed request and retries on URL change', () => {
  const src = readFileSync('apps/customer/src/components/Editorial.tsx', 'utf8');
  const code = ts.transpileModule(src, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX
    }
  }).outputText;
  const state: string[] = [];
  let index = 0;
  const render = (type: string, props: Record<string, unknown>) => ({ type, props });
  const mocks: Record<string, unknown> = {
    'react/jsx-runtime': { jsx: render, jsxs: render },
    react: {
      useState: () => {
        const n = index++;
        return [
          state[n],
          (v: string) => {
            state[n] = v;
          }
        ];
      }
    },
    'react-native': { Image: 'Image', View: 'View', StyleSheet: {} },
    './Brand': { TrimlyLogo: 'Brand' },
    '@quickcut/ui': { useTheme: () => ({ colors: {} }) },
    './animations/AnimationProvider': {
      useTrimlyAnimationsOptional: () => ({ animationsActive: false })
    }
  };
  const mod = {} as {
    SalonImage: (p: { uri?: string; label: string }) => {
      props: { children: { type: string; props: { onError: () => void; onLoad: () => void } }[] };
    };
  };
  new Function('exports', 'require', code)(mod, (id: string) => mocks[id] ?? id);
  const draw = (uri?: string) => {
    index = 0;
    return mod.SalonImage({ uri, label: 'Test' }).props.children.filter(Boolean);
  };
  assert.deepEqual(
    draw().map(c => c.type),
    ['Brand']
  );
  assert.deepEqual(
    draw('file:///private').map(c => c.type),
    ['Brand']
  );
  draw('https://example.invalid/a')[1].props.onError();
  assert.deepEqual(
    draw('https://example.invalid/a').map(c => c.type),
    ['Brand']
  );
  draw('https://example.invalid/b')[1].props.onLoad();
  assert.deepEqual(
    draw('https://example.invalid/b').map(c => c.type),
    ['Image']
  );
});
