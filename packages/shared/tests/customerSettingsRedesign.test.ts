import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatRadiusOptionLabel,
  getCustomerAppVersionInfo,
  resolveSettingsBackAction,
  SETTINGS_ROUTE_TITLES,
  type SettingsRouteKey
} from '../../../apps/customer/src/utils/settingsUi';

const REPO_ROOT = path.resolve(__dirname, '../../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

test('resolveSettingsBackAction returns to main Settings from subpages and exits on main', () => {
  assert.deepEqual(resolveSettingsBackAction('main'), { action: 'exit_settings' });

  const subpages: SettingsRouteKey[] = [
    'privacy',
    'notifications',
    'preferences',
    'support',
    'about',
    'account'
  ];
  for (const page of subpages) {
    assert.deepEqual(resolveSettingsBackAction(page), {
      action: 'navigate_subpage',
      nextRoute: 'main'
    });
  }
});

test('SETTINGS_ROUTE_TITLES and getCustomerAppVersionInfo match app manifest', () => {
  assert.deepEqual(SETTINGS_ROUTE_TITLES, {
    main: 'Profile',
    privacy: 'Privacy',
    legal: 'Privacy & Legal',
    notifications: 'Notifications',
    preferences: 'App Preferences',
    support: 'Help & Support',
    about: 'About Trimmly',
    account: 'Account Management'
  });

  const manifest = JSON.parse(readRepoFile('apps/customer/app.json')) as {
    expo: { name: string; version: string; android: { versionCode: number } };
  };
  const versionInfo = getCustomerAppVersionInfo();
  assert.equal(versionInfo.name, manifest.expo.name);
  assert.equal(versionInfo.version, manifest.expo.version);
  assert.equal(versionInfo.versionCode, manifest.expo.android.versionCode);
  assert.equal(
    versionInfo.label,
    `v${manifest.expo.version} (Build ${manifest.expo.android.versionCode})`
  );
});

test('formatRadiusOptionLabel formats kilometres and miles accurately', () => {
  assert.equal(formatRadiusOptionLabel(2, 'km'), '2 km');
  assert.equal(formatRadiusOptionLabel(10, 'km'), '10 km');
  assert.equal(formatRadiusOptionLabel(5, 'mi'), '3.1 mi');
  assert.equal(formatRadiusOptionLabel(25, 'mi'), '15.5 mi');
});

test('Customer Settings redesign UI contracts remove clutter, hide bottom nav, and preserve features', () => {
  const appJs = readRepoFile('App.js');
  const rootNav = readRepoFile('apps/customer/src/app/RootNavigator.tsx');
  const profileScreen = readRepoFile('apps/customer/src/screens/Profile/ProfileScreen.tsx');
  const sections = readRepoFile('apps/customer/src/screens/Profile/ProfileSettingsSections.tsx');
  const modals = readRepoFile('apps/customer/src/screens/Profile/SettingsInfoModals.tsx');

  // Dev launcher Back to All Apps button hidden in production bundles
  assert.ok(appJs.includes('{__DEV__ ? ('));
  assert.equal(appJs.split('Back to All Apps').length - 1, 6);

  // RootNavigator keeps 4-tab floating bottom bar visible across Home, My Queue, History, Profile
  assert.ok(rootNav.includes("currentTab === 'profile'"));
  assert.equal(rootNav.includes("selectTab('history')"), true);
  assert.ok(rootNav.includes('AnimatedBottomTabBar'));
  assert.ok(rootNav.includes('WalletScreen'));

  // ProfileScreen: Fresha-inspired header, Trimmly Wallet card, 5 grouped menu cards, no duplicate My Queue, safe-area padding
  assert.equal(profileScreen.includes('Got an idea?'), false);
  assert.equal(profileScreen.includes('DisplaySettings'), false);
  assert.equal(profileScreen.includes('title="My Queue"'), false);
  assert.ok(profileScreen.includes('useSafeAreaInsets'));
  assert.ok(profileScreen.includes('View Wallet →'));
  assert.ok(profileScreen.includes('[walletHidden, setWalletHidden] = useState(true)'));
  assert.ok(
    profileScreen.includes("walletHidden ? '₹•••••' : formatCurrencyINR(availableWalletPaise, 2)")
  );
  assert.ok(profileScreen.includes('Cash •••• | Credits ••••'));
  assert.ok(profileScreen.includes('Cash ${formatCurrencyINR(cashPaise, 2)}'));
  assert.ok(profileScreen.includes('!walletHidden && wallet?.frozen_paise'));
  for (const file of [
    'components/navigation/FloatingDrawerExtras',
    'screens/Wallet/WalletScreen'
  ]) {
    assert.ok(
      readRepoFile(`apps/customer/src/${file}.tsx`).includes('[hidden, setHidden] = useState(true)')
    );
  }
  assert.ok(profileScreen.includes('BackHandler.addEventListener'));
  assert.ok(profileScreen.includes('Trimmly v{appVersion.version}'));
  assert.ok(profileScreen.includes('<ThemeSelectorCard'));
  assert.ok(profileScreen.includes("language === 'ta' ? 'வெளியேறு' : 'Logout'"));
  assert.ok(profileScreen.includes("language === 'ta' ? 'கணக்கை நீக்கு' : 'Delete Account'"));
  assert.ok(profileScreen.includes('showConfirmDialog'));

  // All 6 subpages & preserved recovery RPC
  for (const fnName of [
    'PrivacySettingsView',
    'NotificationsSettingsView',
    'AppPreferencesView',
    'HelpSupportView',
    'AboutQuickCutView',
    'AccountManagementView'
  ]) {
    assert.ok(sections.includes(`export function ${fnName}`));
  }
  assert.ok(sections.includes('request_my_account_deletion'));
  assert.ok(sections.includes('Hide name'));
  assert.ok(sections.includes('Hide phone number'));
  assert.ok(sections.includes('Queue turn alerts'));
  assert.ok(sections.includes('Chair-ready sound'));
  assert.ok(sections.includes('Vibration'));
  assert.ok(sections.includes('Silent hours'));
  assert.ok(sections.includes('Map or List view'));
  assert.ok(sections.includes('Kilometres or Miles'));
  assert.ok(sections.includes('Nearby search radius'));
  assert.ok(sections.includes('Live queue auto-refresh'));
  assert.ok(sections.includes('Sync shops and wait times'));
  assert.ok(sections.includes('Send feedback'));
  assert.ok(sections.includes('Contact Trimmly team'));
  assert.ok(sections.includes('FAQs'));

  // Modals support FAQs and Legal topics without emoji hacks
  assert.ok(modals.includes('faqs:'));
  assert.ok(modals.includes('legal:'));
});
