import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const REPO_ROOT = path.resolve(process.cwd());
function read(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8').replace(/\r/g, '');
}

test('All 6 theme combinations resolve accurately (System Default, Light, Dark)', () => {
  const src = read('apps/customer/src/theme/customerTheme.ts');
  const out: Record<string, unknown> = {};
  const js = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  }).outputText;

  new Function('exports', 'require', js)(out, (id: string) => {
    if (id === '@quickcut/ui') {
      return {
        lightTheme: {
          mode: 'light',
          colors: { status: { success: {}, danger: {}, warning: {}, info: {} } }
        },
        darkTheme: {
          mode: 'dark',
          colors: { status: { success: {}, danger: {}, warning: {}, info: {} } }
        }
      };
    }
    throw new Error(`Unexpected import: ${id}`);
  });

  const mod = out as {
    resolveCustomerThemeMode: (
      pref: 'system' | 'light' | 'dark',
      sys: 'light' | 'dark' | null
    ) => 'light' | 'dark';
    CUSTOMER_LIGHT_PALETTE: Record<string, string>;
    CUSTOMER_DARK_PALETTE: Record<string, string>;
  };

  // All 6 mandatory combinations
  assert.equal(mod.resolveCustomerThemeMode('system', 'light'), 'light');
  assert.equal(mod.resolveCustomerThemeMode('system', 'dark'), 'dark');
  assert.equal(mod.resolveCustomerThemeMode('dark', 'light'), 'dark');
  assert.equal(mod.resolveCustomerThemeMode('light', 'dark'), 'light');
  assert.equal(mod.resolveCustomerThemeMode('light', 'light'), 'light');
  assert.equal(mod.resolveCustomerThemeMode('dark', 'dark'), 'dark');

  // Exact Light Mode palette
  assert.equal(mod.CUSTOMER_LIGHT_PALETTE.background, '#FAF8F4');
  assert.equal(mod.CUSTOMER_LIGHT_PALETTE.card, '#FFFFFF');
  assert.equal(mod.CUSTOMER_LIGHT_PALETTE.primary, '#3D2118');
  assert.equal(mod.CUSTOMER_LIGHT_PALETTE.accent, '#E7BB68');
  assert.equal(mod.CUSTOMER_LIGHT_PALETTE.textPrimary, '#241B17');
  assert.equal(mod.CUSTOMER_LIGHT_PALETTE.textSecondary, '#71675F');
  assert.equal(mod.CUSTOMER_LIGHT_PALETTE.border, '#E5DDD2');

  // Exact Dark Mode palette
  assert.equal(mod.CUSTOMER_DARK_PALETTE.background, '#100E0D');
  assert.equal(mod.CUSTOMER_DARK_PALETTE.card, '#211C19');
  assert.equal(mod.CUSTOMER_DARK_PALETTE.elevated, '#2B211D');
  assert.equal(mod.CUSTOMER_DARK_PALETTE.navigation, '#241914');
  assert.equal(mod.CUSTOMER_DARK_PALETTE.accent, '#E7BB68');
  assert.equal(mod.CUSTOMER_DARK_PALETTE.accentForeground, '#21130D');
  assert.equal(mod.CUSTOMER_DARK_PALETTE.textPrimary, '#FFF9F2');
  assert.equal(mod.CUSTOMER_DARK_PALETTE.textSecondary, '#C9BDB3');
  assert.equal(mod.CUSTOMER_DARK_PALETTE.textMuted, '#B8AAA1');
  assert.equal(mod.CUSTOMER_DARK_PALETTE.border, '#493A32');
  assert.equal(mod.CUSTOMER_DARK_PALETTE.success, '#72D6A0');
  assert.equal(mod.CUSTOMER_DARK_PALETTE.warning, '#FFD180');
  assert.equal(mod.CUSTOMER_DARK_PALETTE.error, '#FF8585');
});

function hexToLum(hex: string): number {
  const c = hex.replace('#', '');
  const toLin = (s: string) => {
    const v = parseInt(s, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * toLin(c.slice(0, 2)) + 0.7152 * toLin(c.slice(2, 4)) + 0.0722 * toLin(c.slice(4, 6))
  );
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = Math.max(hexToLum(fg), hexToLum(bg));
  const l2 = Math.min(hexToLum(fg), hexToLum(bg));
  return (l1 + 0.05) / (l2 + 0.05);
}

test('Dark & Light Mode pairs meet WCAG AA contrast targets (>= 4.5:1 text, >= 3:1 UI)', () => {
  // Bottom Navigation (Dark Mode)
  assert.ok(contrastRatio('#21130D', '#E7BB68') >= 4.5, 'Active tab text on gold pill');
  assert.ok(contrastRatio('#C9BDB3', '#241914') >= 4.5, 'Inactive tab text on dark nav');
  // Core surfaces (Dark Mode)
  assert.ok(contrastRatio('#FFF9F2', '#100E0D') >= 4.5, 'Primary text on main bg');
  assert.ok(contrastRatio('#C9BDB3', '#211C19') >= 4.5, 'Secondary text on card');
  assert.ok(contrastRatio('#B8AAA1', '#211C19') >= 4.5, 'Muted text on card');
  assert.ok(contrastRatio('#E7BB68', '#100E0D') >= 4.5, 'Gold link/See All on main bg');
  assert.ok(contrastRatio('#72D6A0', '#211C19') >= 4.5, 'Positive amount on dark card');
  assert.ok(contrastRatio('#FF8585', '#211C19') >= 4.5, 'Negative amount on dark card');
  assert.ok(contrastRatio('#FFD180', '#211C19') >= 4.5, 'Warning text on dark card');
  // Light Mode core
  assert.ok(contrastRatio('#241B17', '#FAF8F4') >= 4.5, 'Light primary text');
  assert.ok(contrastRatio('#71675F', '#FFFFFF') >= 4.5, 'Light secondary text');
});

test('Bottom nav, Map dark style, Wallet header, Home links & Dev overlay contracts', () => {
  const tabBar = read('packages/ui/src/components/FloatingTabBar.tsx');
  assert.ok(tabBar.includes('theme.colors.navigationBackground'));
  assert.ok(tabBar.includes('theme.colors.activeTabBackground'));
  assert.ok(tabBar.includes('theme.colors.activeTabText'));
  assert.ok(tabBar.includes('theme.colors.inactiveTabText'));
  assert.equal(tabBar.includes('backgroundColor: theme.colors.ink'), false);

  const freeMap = read('packages/shared/src/utils/freeMapHtml.ts');
  assert.ok(freeMap.includes('https://tiles.openfreemap.org/styles/dark'));
  assert.ok(freeMap.includes('setTheme: function'));
  assert.ok(freeMap.includes('fallbackToLightStyle'));
  assert.ok(freeMap.includes('qc-is-dark'));
  assert.equal(
    freeMap.toLowerCase().includes('cartocdn'),
    false,
    'CARTO endpoint must not be used'
  );
  assert.equal(
    freeMap.toLowerCase().includes('carto.com'),
    false,
    'CARTO endpoint must not be used'
  );

  const shopsMap = read('apps/customer/src/components/ShopsMap.tsx');
  assert.ok(shopsMap.includes('OPENFREEMAP_DARK_STYLE_URL'));
  assert.ok(shopsMap.includes("buildFreeMapCommandScript('setTheme'"));
  assert.ok(shopsMap.includes("msg.type === 'mapFallback'"));

  const rootNav = read('apps/customer/src/app/RootNavigator.tsx');
  assert.ok(rootNav.includes('const statusBarStyle'));
  assert.ok(rootNav.includes('<StatusBar style={statusBarStyle} />'));

  const wallet = read('apps/customer/src/screens/Wallet/WalletScreen.tsx');
  assert.ok(wallet.includes('theme.colors.headerBackground'));
  assert.ok(wallet.includes('theme.colors.activeTabBackground'));
  assert.ok(wallet.includes('theme.colors.status.warning.text'));

  const discover = read('apps/customer/src/screens/Discover/DiscoverScreen.tsx');
  assert.ok(discover.includes('theme.colors.link'));
  assert.ok(discover.includes('<MapDiscovery'));
  const map = read('apps/customer/src/components/map/MapDiscovery.tsx');
  assert.ok(map.includes('theme.colors.mapControls'));
  assert.equal(discover.includes('backgroundColor: MAP_LOCATE_COLORS.surface'), false);

  const carousel = read('apps/customer/src/components/home/PromoBannerCarousel.tsx');
  assert.ok(carousel.includes("theme.mode === 'dark' ? '#E7BB68'"));

  const appJs = read('App.js');
  assert.ok(appJs.includes('customerDevBar'));
});

test('ThemeProvider listens to Appearance changes and AppProviders defaults Customer App to system', () => {
  const provider = read('packages/ui/src/theme/ThemeProvider.tsx');
  assert.ok(provider.includes('Appearance.addChangeListener'));
  assert.ok(provider.includes('Appearance.getColorScheme'));
  assert.ok(provider.includes('themePreference'));
  assert.ok(provider.includes('AppState.addEventListener'));

  const appProviders = read('apps/customer/src/app/AppProviders.tsx');
  assert.ok(appProviders.includes('defaultPreference="system"'));
  assert.ok(appProviders.includes('customerDarkTheme'));
  assert.ok(appProviders.includes('customerLightTheme'));
  assert.ok(appProviders.includes('storageNamespace="trimly-customer-display"'));

  const selector = read('apps/customer/src/screens/Profile/ThemeSelectorCard.tsx');
  assert.ok(selector.includes('System Default'));
  assert.ok(selector.includes('Light Mode'));
  assert.ok(selector.includes('Dark Mode'));
  assert.ok(selector.includes('phone-portrait-outline'));
  assert.ok(selector.includes('sunny-outline'));
  assert.ok(selector.includes('moon-outline'));
});

test('Core Customer App screens use theme tokens instead of hardcoded cream backgrounds', () => {
  const discover = read('apps/customer/src/screens/Discover/DiscoverScreen.tsx');
  assert.ok(discover.includes('backgroundColor: theme.colors.background'));
  assert.equal(discover.includes('backgroundColor: TRIMLY_COLORS.cream'), false);

  const wallet = read('apps/customer/src/screens/Wallet/WalletScreen.tsx');
  assert.ok(wallet.includes('backgroundColor: theme.colors.background'));

  const header = read('apps/customer/src/components/home/CustomerHomeHeader.tsx');
  assert.ok(header.includes("theme.mode === 'dark' ? '#241914'"));
  assert.ok(header.includes("theme.mode === 'dark' ? '#2B221E'"));

  const categories = read('apps/customer/src/components/home/ServiceCategoryGrid.tsx');
  assert.ok(categories.includes('theme.colors.surface'));

  const salonCard = read('apps/customer/src/components/home/HomeSalonHorizontalCard.tsx');
  assert.ok(salonCard.includes('theme.colors.surface'));
});
