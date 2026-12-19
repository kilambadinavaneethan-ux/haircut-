import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  canAccessPage,
  canPerformAction,
  getAllowedMenuItems,
  getDefaultDashboard,
  isValidAdminProvisionScope,
  normalizeAdminSubrole,
  validateAdminAuthSignUp
} from '../src/index';

const ROOT = path.resolve(__dirname, '../../..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Admin registration rejects missing or invalid roles and never defaults to super_admin', () => {
  assert.equal(isValidAdminProvisionScope(null), false);
  assert.equal(isValidAdminProvisionScope(''), false);
  assert.equal(isValidAdminProvisionScope('superadmin'), false);
  assert.equal(isValidAdminProvisionScope('support_admin'), true);
  assert.equal(isValidAdminProvisionScope('finance_admin'), true);
  assert.equal(isValidAdminProvisionScope('analytics_admin'), true);
  assert.equal(isValidAdminProvisionScope('operations_admin'), true);
  assert.equal(isValidAdminProvisionScope('account_admin'), true);
  assert.equal(isValidAdminProvisionScope('super_admin'), true);

  const missingRole = validateAdminAuthSignUp({
    fullName: 'Support Tester',
    phone: '',
    email: 'support.test@quickcut.com',
    password: 'Password123!',
    confirmPassword: 'Password123!',
    scope: null,
    authorizerEmail: 'admin@quickcut.com',
    authorizerPassword: 'Password123!'
  });
  assert.equal(missingRole.valid, false);
  assert.ok(missingRole.errors.scope);

  const validRole = validateAdminAuthSignUp({
    fullName: 'Finance Tester',
    phone: '',
    email: 'finance.test@quickcut.com',
    password: 'Password123!',
    confirmPassword: 'Password123!',
    scope: 'finance_admin',
    authorizerEmail: 'admin@quickcut.com',
    authorizerPassword: 'Password123!'
  });
  assert.equal(validRole.valid, true);
  assert.equal(validRole.errors.scope, undefined);
});

test('Zero silent super_admin defaults remain across provisioning, auth, and UI code', () => {
  const provisioning = read('packages/shared/src/utils/adminAuthProvisioning.ts');
  const mobileAuth = read('apps/admin/mobile/src/services/adminAuthService.ts');
  const mobileAccounts = read('apps/admin/mobile/src/services/adminAccountsService.ts');
  const mobileAuthScreen = read('apps/admin/mobile/src/screens/Auth/AuthScreen.tsx');
  const mobileAccountsScreen = read('apps/admin/mobile/src/screens/Accounts/AccountsScreen.tsx');
  const mobileMgmt = read('apps/admin/mobile/src/screens/More/AdminManagementScreen.tsx');
  const webAuth = read('apps/admin/src/services/adminWebAuthService.ts');
  const webAuthScreen = read('apps/admin/src/screens/Auth/AdminAuthScreen.tsx');
  const webSidebar = read('apps/admin/src/screens/Dashboard/AdminSidebar.tsx');
  const webShell = read('apps/admin/src/app/AdminWebShell.tsx');

  // Provisioning must never default or swallow RPC errors
  assert.ok(!provisioning.includes("params.newScope ?? 'super_admin'"));
  assert.ok(!provisioning.includes('.catch(() => undefined)'));
  assert.ok(provisioning.includes('admin_provision_admin_role'));
  assert.ok(provisioning.includes('Role verification failed'));

  // Mobile auth & accounts must fail closed
  assert.ok(!mobileAuth.includes("profile?.admin_scope ?? 'super_admin'"));
  assert.ok(!mobileAuth.includes("params.scope ?? 'super_admin'"));
  assert.ok(!mobileAccountsScreen.includes("currentAdminScope = 'super_admin'"));
  assert.ok(mobileAccounts.includes('admin_provision_admin_role'));
  assert.ok(mobileAccounts.includes('Role verification failed'));
  assert.ok(mobileMgmt.includes('Role Verification Failed'));

  // Registration forms must start with null (no preselected super_admin)
  assert.ok(mobileAuthScreen.includes('useState<AdminProvisionScope | null>(null)'));
  assert.ok(webAuthScreen.includes('useState<AdminProvisionScope | null>(null)'));

  // Web auth must not auto-heal admin profiles or default to super_admin
  assert.ok(!webAuth.includes("params.scope ?? 'super_admin'"));
  assert.ok(!webAuth.includes("email?.includes('admin')"));
  assert.ok(!webSidebar.includes("admin_scope || 'super_admin'"));
  assert.ok(webShell.includes('403 ACCESS DENIED'));
  assert.ok(webShell.includes('getAllowedMenuItems'));
  assert.ok(webShell.includes('canAccessPage'));
});

test('6-Role Web sidebar & page RBAC matrix denies unauthorized pages (fail closed)', () => {
  const allItems = [
    { id: 'overview' as const, label: 'Overview' },
    { id: 'shops' as const, label: 'Shops' },
    { id: 'accounts' as const, label: 'Accounts' },
    { id: 'activity' as const, label: 'Live Activity' },
    { id: 'fraud' as const, label: 'Fraud & Safety' },
    { id: 'tickets' as const, label: 'Support Desk' },
    { id: 'settings' as const, label: 'Settings' },
    { id: 'logs' as const, label: 'Audit Logs' }
  ];

  // Unknown / null role -> denied everything except profile
  assert.equal(normalizeAdminSubrole('invalid'), null);
  assert.equal(canAccessPage(null, 'overview'), false);
  assert.equal(canAccessPage('invalid', 'settings'), false);
  assert.equal(getDefaultDashboard(null), 'profile');
  assert.deepEqual(getAllowedMenuItems(null, allItems), []);

  // Super Admin -> all 8 pages
  assert.equal(getAllowedMenuItems('super_admin', allItems).length, 8);
  assert.equal(canPerformAction('super_admin', 'admins.manage'), true);

  // Operations Admin -> overview, shops, activity, fraud (no settings/tickets/logs/accounts)
  assert.deepEqual(
    getAllowedMenuItems('operations_admin', allItems).map(i => i.id),
    ['overview', 'shops', 'activity', 'fraud']
  );
  assert.equal(canAccessPage('operations_admin', 'settings'), false);

  // Finance Admin -> overview, settings (Finance only — PlatformSettings gated)
  assert.deepEqual(
    getAllowedMenuItems('finance_admin', allItems).map(i => i.id),
    ['overview', 'settings']
  );
  assert.equal(canAccessPage('finance_admin', 'shops'), false);
  assert.equal(canPerformAction('finance_admin', 'platform.manage'), false);

  // Support Admin -> overview, accounts, tickets, settings (payment view), logs
  assert.equal(canAccessPage('support_admin', 'tickets'), true);
  assert.equal(canAccessPage('support_admin', 'shops'), false);
  assert.equal(canPerformAction('support_admin', 'admins.manage'), false);

  // Account Admin -> overview, accounts, logs
  assert.deepEqual(
    getAllowedMenuItems('account_admin', allItems).map(i => i.id),
    ['overview', 'accounts', 'logs']
  );
  assert.equal(canPerformAction('account_admin', 'admins.manage'), false);

  // Analytics Admin -> overview, activity (read-only)
  assert.deepEqual(
    getAllowedMenuItems('analytics_admin', allItems).map(i => i.id),
    ['overview', 'activity']
  );
  assert.equal(canPerformAction('analytics_admin', 'accounts.create'), false);
  assert.equal(canPerformAction('analytics_admin', 'shops.approve'), false);
});

test('SQL migration removes DEFAULT super_admin, adds atomic RPC, and protects last Super Admin', () => {
  const mig = read('supabase/migrations/20261219000001_fix_admin_role_assignment_and_rbac.sql');
  const setup = read('supabase/setup_all.sql');

  assert.ok(mig.includes('ALTER COLUMN admin_scope DROP DEFAULT'));
  assert.ok(mig.includes('CREATE OR REPLACE FUNCTION public.admin_provision_admin_role'));
  assert.ok(mig.includes('Cannot downgrade the last active Super Admin'));
  assert.ok(mig.includes('ADMIN_ROLE_PROVISIONED'));
  assert.ok(setup.includes('20261219000001_fix_admin_role_assignment_and_rbac.sql'));
});
