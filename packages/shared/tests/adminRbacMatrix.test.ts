import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ADMIN_SUBROLES,
  getAdminRoleMeta,
  getAdminTabsForRole,
  hasAdminPermission,
  normalizeAdminSubrole
} from '../src/index';

test('Admin 6-Role RBAC Permission Matrix Suite', async t => {
  await t.test('1. Unknown or missing roles fail closed (all permissions denied)', () => {
    assert.equal(normalizeAdminSubrole(null), null);
    assert.equal(normalizeAdminSubrole('unknown_role'), null);
    assert.equal(hasAdminPermission(null, 'shops.view'), false);
    assert.equal(hasAdminPermission('unknown_role', 'admins.manage'), false);
    assert.deepEqual(
      getAdminTabsForRole('unknown_role').map(tab => tab.key),
      ['profile']
    );
  });

  await t.test('2. Super Admin has full platform permissions & 5 standard tabs', () => {
    assert.equal(hasAdminPermission('super_admin', 'admins.manage'), true);
    assert.equal(hasAdminPermission('super_admin', 'fees.configure'), true);
    assert.equal(hasAdminPermission('super_admin', 'locations.view'), true);
    assert.equal(hasAdminPermission('super_admin', 'platform.manage'), true);
    assert.deepEqual(
      getAdminTabsForRole('super_admin').map(tab => tab.key),
      ['home', 'shops', 'accounts', 'fees', 'more']
    );
  });

  await t.test(
    '3. Operations Admin: salons & queues allowed; financials, admins & GPS denied',
    () => {
      assert.equal(hasAdminPermission('operations_admin', 'shops.view'), true);
      assert.equal(hasAdminPermission('operations_admin', 'shops.approve'), true);
      assert.equal(hasAdminPermission('operations_admin', 'shops.suspend'), true);
      assert.equal(hasAdminPermission('operations_admin', 'queues.manage'), true);

      assert.equal(hasAdminPermission('operations_admin', 'payments.view'), false);
      assert.equal(hasAdminPermission('operations_admin', 'settlements.verify'), false);
      assert.equal(hasAdminPermission('operations_admin', 'fees.configure'), false);
      assert.equal(hasAdminPermission('operations_admin', 'admins.manage'), false);
      assert.equal(hasAdminPermission('operations_admin', 'locations.view'), false);

      assert.deepEqual(
        getAdminTabsForRole('operations_admin').map(tab => tab.key),
        ['home', 'shops', 'queues', 'profile']
      );
    }
  );

  await t.test(
    '4. Finance Admin: payments/settlements/refunds allowed; fee config, admins & GPS denied',
    () => {
      assert.equal(hasAdminPermission('finance_admin', 'payments.view'), true);
      assert.equal(hasAdminPermission('finance_admin', 'settlements.verify'), true);
      assert.equal(hasAdminPermission('finance_admin', 'refunds.process'), true);

      assert.equal(hasAdminPermission('finance_admin', 'fees.configure'), false);
      assert.equal(hasAdminPermission('finance_admin', 'admins.manage'), false);
      assert.equal(hasAdminPermission('finance_admin', 'accounts.suspend'), false);
      assert.equal(hasAdminPermission('finance_admin', 'shops.approve'), false);
      assert.equal(hasAdminPermission('finance_admin', 'locations.view'), false);

      assert.deepEqual(
        getAdminTabsForRole('finance_admin').map(tab => tab.key),
        ['home', 'payments', 'settlements', 'reports', 'profile']
      );
    }
  );

  await t.test(
    '5. Support Admin: tickets allowed; refunds, fees, settlements & suspension denied',
    () => {
      assert.equal(hasAdminPermission('support_admin', 'support.manage'), true);
      assert.equal(hasAdminPermission('support_admin', 'accounts.view'), true);
      assert.equal(hasAdminPermission('support_admin', 'payments.view'), true);
      assert.equal(hasAdminPermission('support_admin', 'audit.view'), true);

      assert.equal(hasAdminPermission('support_admin', 'refunds.process'), false);
      assert.equal(hasAdminPermission('support_admin', 'fees.configure'), false);
      assert.equal(hasAdminPermission('support_admin', 'settlements.verify'), false);
      assert.equal(hasAdminPermission('support_admin', 'accounts.suspend'), false);
      assert.equal(hasAdminPermission('support_admin', 'admins.manage'), false);

      assert.deepEqual(
        getAdminTabsForRole('support_admin').map(tab => tab.key),
        ['home', 'tickets', 'history', 'profile']
      );
    }
  );

  await t.test(
    '6. Account Admin: non-admin accounts allowed; admin management & GPS denied',
    () => {
      assert.equal(hasAdminPermission('account_admin', 'accounts.view'), true);
      assert.equal(hasAdminPermission('account_admin', 'accounts.create'), true);
      assert.equal(hasAdminPermission('account_admin', 'accounts.suspend'), true);
      assert.equal(hasAdminPermission('account_admin', 'audit.view'), true);

      assert.equal(hasAdminPermission('account_admin', 'admins.manage'), false);
      assert.equal(hasAdminPermission('account_admin', 'locations.view'), false);
      assert.equal(hasAdminPermission('account_admin', 'payments.view'), false);
      assert.equal(hasAdminPermission('account_admin', 'shops.approve'), false);

      assert.deepEqual(
        getAdminTabsForRole('account_admin').map(tab => tab.key),
        ['home', 'accounts', 'activity', 'profile']
      );
    }
  );

  await t.test(
    '7. Analytics Admin: read-only analytics allowed; all mutations & GPS denied',
    () => {
      assert.equal(hasAdminPermission('analytics_admin', 'analytics.view'), true);

      assert.equal(hasAdminPermission('analytics_admin', 'accounts.create'), false);
      assert.equal(hasAdminPermission('analytics_admin', 'accounts.suspend'), false);
      assert.equal(hasAdminPermission('analytics_admin', 'shops.approve'), false);
      assert.equal(hasAdminPermission('analytics_admin', 'fees.configure'), false);
      assert.equal(hasAdminPermission('analytics_admin', 'locations.view'), false);

      assert.deepEqual(
        getAdminTabsForRole('analytics_admin').map(tab => tab.key),
        ['home', 'analytics', 'reports', 'profile']
      );
    }
  );

  await t.test('8. Role badges (EN/TA) & SQL migration contracts pass', () => {
    for (const sub of ADMIN_SUBROLES) {
      const en = getAdminRoleMeta(sub, 'en');
      const ta = getAdminRoleMeta(sub, 'ta');
      assert.ok(en.label.length > 0);
      assert.ok(ta.localizedLabel.length > 0);
      assert.notEqual(ta.localizedLabel, en.label);
    }

    const sqlPath = path.resolve(
      process.cwd(),
      'supabase/migrations/20261216000003_admin_rbac_six_roles.sql'
    );
    assert.equal(fs.existsSync(sqlPath), true);
    const sql = fs.readFileSync(sqlPath, 'utf8');
    assert.equal(sql.includes('has_admin_permission'), true);
    assert.equal(sql.includes('Cannot demote the last active Super Admin'), true);
    assert.equal(sql.includes('bootstrap_super_admin'), true);
  });
});
