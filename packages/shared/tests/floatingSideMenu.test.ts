import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const REPO_ROOT = path.resolve(process.cwd());
function read(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8').replace(/\r/g, '');
}

test('Floating Side Menu creates all 8 components with exact Style No. 8 specs & branding', () => {
  const files = [
    'apps/customer/src/components/navigation/customerMenuConfig.ts',
    'apps/customer/src/components/navigation/useFloatingMenu.ts',
    'apps/customer/src/components/navigation/AnimatedHamburgerButton.tsx',
    'apps/customer/src/components/navigation/FloatingMenuOverlay.tsx',
    'apps/customer/src/components/navigation/FloatingMenuHeader.tsx',
    'apps/customer/src/components/navigation/FloatingMenuItem.tsx',
    'apps/customer/src/components/navigation/FloatingMenuSection.tsx',
    'apps/customer/src/components/navigation/FloatingSideMenu.tsx',
    'apps/customer/src/components/navigation/index.ts'
  ];
  for (const rel of files) {
    assert.ok(fs.existsSync(path.join(REPO_ROOT, rel)), `Missing ${rel}`);
  }

  const cfgSrc = read('apps/customer/src/components/navigation/customerMenuConfig.ts');
  const out: Record<string, unknown> = {};
  const js = ts.transpileModule(cfgSrc, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  }).outputText;
  new Function('exports', js)(out);

  const cfg = out as {
    FLOATING_MENU_COLORS: Record<string, string>;
    FLOATING_MENU_LAYOUT: {
      widthFraction: number;
      maxWidth: number;
      borderRadius: number;
      hamburgerSize: number;
    };
    FLOATING_MENU_SECTIONS: Array<{ id: string; items: Array<{ key: string }> }>;
    getFloatingMenuWidth: (w: number) => number;
  };

  assert.equal(cfg.FLOATING_MENU_COLORS.panelBg, '#3B2118');
  assert.equal(cfg.FLOATING_MENU_COLORS.panelDeep, '#321A14');
  assert.equal(cfg.FLOATING_MENU_COLORS.gold, '#E4BA68');
  assert.equal(cfg.FLOATING_MENU_COLORS.goldLight, '#F3D79A');
  assert.equal(cfg.FLOATING_MENU_LAYOUT.widthFraction, 0.8);
  assert.equal(cfg.FLOATING_MENU_LAYOUT.maxWidth, 360);
  assert.equal(cfg.FLOATING_MENU_LAYOUT.borderRadius, 28);
  assert.ok(cfg.FLOATING_MENU_LAYOUT.hamburgerSize >= 48);

  // Responsive width clamps cleanly on small phones (320dp) and tablets (800dp)
  assert.equal(cfg.getFloatingMenuWidth(320), 256);
  assert.equal(cfg.getFloatingMenuWidth(400), 320);
  assert.equal(cfg.getFloatingMenuWidth(800), 360);

  // All 3 required sections and 12 English-only items present (language switcher removed)
  assert.deepEqual(
    cfg.FLOATING_MENU_SECTIONS.map(s => s.id),
    ['activity', 'wallet', 'preferences']
  );
  assert.equal(
    cfg.FLOATING_MENU_SECTIONS.reduce((sum, s) => sum + s.items.length, 0),
    12
  );
  assert.equal(
    cfg.FLOATING_MENU_SECTIONS.flatMap(s => s.items).some(i => i.key === 'language'),
    false
  );
});

test('Floating menu wires themed logout confirmation, copy ID, drag-to-close & preserves bottom nav', () => {
  const menu = read('apps/customer/src/components/navigation/FloatingSideMenu.tsx');
  assert.ok(menu.includes('showConfirmDialog'));
  assert.ok(menu.includes('Log out of Trimmly?'));
  assert.ok(menu.includes("You'll need to sign in again to access your account."));

  const header = read('apps/customer/src/components/navigation/FloatingMenuHeader.tsx');
  assert.ok(header.includes('TrimlyLogo'));
  assert.ok(header.includes('Clipboard.setStringAsync'));
  assert.ok(header.includes('View Profile →'));

  const hook = read('apps/customer/src/components/navigation/useFloatingMenu.ts');
  assert.ok(hook.includes('PanResponder'));
  assert.ok(hook.includes('BackHandler'));

  const homeHeader = read('apps/customer/src/components/home/CustomerHomeHeader.tsx');
  assert.ok(homeHeader.includes('AnimatedHamburgerButton'));
  assert.ok(homeHeader.includes('onPressLocation'));

  const root = read('apps/customer/src/app/RootNavigator.tsx');
  assert.ok(root.includes('FloatingSideMenu'));
  assert.ok(root.includes('AnimatedBottomTabBar'));
});
