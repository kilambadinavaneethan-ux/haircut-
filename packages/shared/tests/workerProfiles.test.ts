import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateStaffRepeatRatios,
  calculateVerifiedExperience,
  formatMonthsExperience,
  isValidWorkerId,
  normalizeWorkerId,
  sanitizeStaffRemovalError,
  translate
} from '../src';

const ROOT = path.resolve(__dirname, '../../..');

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('Worker ID normalization and strict format validation', () => {
  assert.equal(normalizeWorkerId(' tr-st-100250 '), 'TR-ST-100250');
  assert.equal(normalizeWorkerId('TR - ST - 100250'), 'TR-ST-100250');
  assert.equal(isValidWorkerId('TR-ST-100250'), true);
  assert.equal(isValidWorkerId('tr-st-100245'), true);
  assert.equal(isValidWorkerId('TR-ST-12'), false);
  assert.equal(isValidWorkerId('100250'), false);
  assert.equal(isValidWorkerId('owner@quickcut.com'), false);
  assert.equal(isValidWorkerId('+919876543210'), false);
});

test('Verified experience merges overlapping intervals and counts distinct salons', () => {
  const res = calculateVerifiedExperience([
    { shopId: 'shop-A', joinedAt: '2024-01-01T00:00:00Z', leftAt: '2025-01-01T00:00:00Z' },
    // Overlapping period at shop-B should NOT double count 2024-07..2025-01
    { shopId: 'shop-B', joinedAt: '2024-07-01T00:00:00Z', leftAt: '2025-07-01T00:00:00Z' },
    // Returning to shop-A should count shop-A ONLY ONCE in shopsWorked
    { shopId: 'shop-A', joinedAt: '2025-07-01T00:00:00Z', leftAt: '2026-01-01T00:00:00Z' }
  ]);
  assert.equal(res.shopsWorked, 2);
  assert.equal(res.totalMonths, 24);
  assert.equal(res.years, 2);
  assert.equal(res.label, '2 yrs');
  assert.equal(formatMonthsExperience(15), '1 yr 3 mos');
  assert.equal(formatMonthsExperience(12), '1 yr');
  assert.equal(formatMonthsExperience(0), 'Less than 1 mo');
});

test('Repeat customer ratio deduplicates multi-service visits and separates windows', () => {
  const now = Date.parse('2026-12-20T00:00:00Z');
  const ratios = calculateStaffRepeatRatios(
    [
      // Customer 1 visited shop-1 twice within 90d (one visit has 2 services sharing visitId)
      {
        customerId: 'c1',
        shopId: 'shop-1',
        visitId: 'v1',
        status: 'completed',
        completedAt: '2026-11-10T00:00:00Z'
      },
      {
        customerId: 'c1',
        shopId: 'shop-1',
        visitId: 'v1',
        status: 'completed',
        completedAt: '2026-11-10T00:00:00Z'
      },
      {
        customerId: 'c1',
        shopId: 'shop-1',
        visitId: 'v2',
        status: 'completed',
        completedAt: '2026-12-01T00:00:00Z'
      },
      // Customer 2 visited shop-1 once (old) and shop-2 once (recent)
      {
        customerId: 'c2',
        shopId: 'shop-1',
        visitId: 'v3',
        status: 'completed',
        completedAt: '2026-01-05T00:00:00Z'
      },
      {
        customerId: 'c2',
        shopId: 'shop-2',
        visitId: 'v4',
        status: 'completed',
        completedAt: '2026-12-10T00:00:00Z'
      },
      // Excluded records
      {
        customerId: 'c3',
        shopId: 'shop-1',
        visitId: 'v5',
        status: 'cancelled',
        completedAt: '2026-12-12T00:00:00Z'
      },
      {
        customerId: 'c4',
        shopId: 'shop-1',
        visitId: 'v6',
        status: 'completed',
        completedAt: '2026-12-12T00:00:00Z',
        isTestAccount: true
      }
    ],
    'shop-1',
    now
  );

  // Lifetime: 2 unique (c1, c2), both returned >=2 times -> 100%
  assert.equal(ratios.lifetime.uniqueCustomers, 2);
  assert.equal(ratios.lifetime.repeatCustomers, 2);
  assert.equal(ratios.lifetime.repeatRatioPct, 100);
  // Last 90 days: c1 (2 visits), c2 (1 visit) -> 50%
  assert.equal(ratios.last90Days.uniqueCustomers, 2);
  assert.equal(ratios.last90Days.repeatRatioPct, 50);
  // Current salon (shop-1): c1 (2 visits), c2 (1 visit) -> 50%
  assert.equal(ratios.currentSalon.uniqueCustomers, 2);
  assert.equal(ratios.currentSalon.repeatRatioPct, 50);
});

test('SQL migration, setup_all.sql, EN/TA keys & UI contracts are wired', () => {
  const mig = read('supabase/migrations/20261220000004_worker_id_search_joining_requests.sql');
  const setup = read('supabase/setup_all.sql');
  for (const fn of [
    'search_staff_by_worker_id',
    'get_professional_profile',
    'request_professional_profile_access',
    'respond_professional_profile_access',
    'send_staff_joining_request',
    'accept_staff_joining_request',
    'decline_staff_joining_request',
    'revoke_staff_joining_request',
    'get_staff_employment_history',
    'get_staff_performance_summary',
    'admin_search_professionals',
    'admin_update_professional_verification'
  ]) {
    assert.ok(mig.includes(`FUNCTION public.${fn}`), `Missing RPC in migration: ${fn}`);
    assert.ok(setup.includes(`FUNCTION public.${fn}`), `Missing RPC in setup_all.sql: ${fn}`);
  }

  // Add Staff menu order: Search Worker by ID is first
  const sheet = read('apps/owner/mobile/src/components/AddStaffOptionsSheet.tsx');
  const idxSearch = sheet.indexOf('Search Worker by ID');
  const idxCreate = sheet.indexOf('Create Staff Account');
  const idxCode = sheet.indexOf('Generate Joining Code');
  const idxHistory = sheet.indexOf('Invitation History');
  assert.ok(idxSearch > 0 && idxSearch < idxCreate && idxCreate < idxCode && idxCode < idxHistory);

  // Tamil & English translations resolve cleanly
  assert.notEqual(translate('worker.search_title', 'en'), 'worker.search_title');
  assert.notEqual(translate('worker.search_title', 'ta'), 'worker.search_title');
  assert.notEqual(translate('worker.unavailable', 'ta'), 'worker.unavailable');
});

test('Soft staff removal sanitizes raw DB errors and eliminates DELETE FROM barbers', () => {
  // Never expose raw PostgreSQL / FK constraint names to users
  const fkMsg = sanitizeStaffRemovalError(
    new Error(
      'update or delete on table "barbers" violates foreign key constraint "staff_breaks_barber_id_fkey" on table "staff_breaks"'
    )
  );
  assert.ok(!fkMsg.includes('staff_breaks_barber_id_fkey'));
  assert.ok(!fkMsg.includes('barbers'));
  assert.ok(!fkMsg.includes('violates'));

  assert.equal(
    sanitizeStaffRemovalError(new Error('Finish the active in-chair customer first.')),
    'This staff member has active bookings. Please reassign or complete them before removing the staff member.'
  );
  assert.equal(
    sanitizeStaffRemovalError(new Error('This worker is already inactive.')),
    'This worker is already inactive.'
  );
  assert.equal(
    sanitizeStaffRemovalError(new Error('Unauthorized: Only the shop owner can remove.')),
    'You do not have permission to perform this action.'
  );

  // Migration enforces non-destructive soft removal and syncs into setup_all.sql
  const mig = read('supabase/migrations/20261221000001_soft_staff_removal_and_fk_safety.sql');
  const setup = read('supabase/setup_all.sql');
  assert.ok(!/^\s*DELETE\s+FROM\s+public\.barbers/im.test(mig));
  assert.ok(mig.includes("membership_status = 'former'"));
  assert.ok(mig.includes('UPDATE public.staff_breaks'));
  assert.ok(mig.includes('get_staff_removal_preview'));
  assert.ok(mig.includes('STAFF_REMOVED_FROM_SALON'));
  assert.ok(setup.includes('20261221000001_soft_staff_removal_and_fk_safety.sql'));
  assert.ok(setup.includes('get_staff_removal_preview'));

  // Client fallback never calls .delete() on 'barbers'
  const helperSrc = read('packages/shared/src/utils/shopJoinCodes.ts');
  assert.ok(!helperSrc.includes("from('barbers') as unknown as DeleteTable"));
  assert.ok(helperSrc.includes('update({ is_active: false })'));

  // Owner UI has all 5 filters + exact confirmation popup copy
  const staffUi = read('apps/owner/mobile/src/screens/Staff/StaffScreen.tsx');
  for (const label of [
    'Active Staff',
    'Inactive Staff',
    'Former Staff',
    'Pending Invitations',
    'All Staff'
  ]) {
    assert.ok(staffUi.includes(label), `Missing staff filter: ${label}`);
  }
  const removeModal = read('apps/owner/mobile/src/components/RemoveStaffModal.tsx');
  assert.ok(removeModal.includes('Remove Staff Member?'));
  assert.ok(removeModal.includes('Remove from Salon'));
  assert.ok(
    removeModal
      .replace(/\s+/g, ' ')
      .includes(
        'This staff member has active bookings. Please reassign or complete them before removing the staff member.'
      )
  );
  // Staff unassigned screen exposes permanent Worker ID & joining requests
  const emptyScreen = read('apps/staff/src/screens/Unassigned/JoinShopEmptyScreen.tsx');
  assert.ok(emptyScreen.includes('YOUR PERMANENT TRIMMLY WORKER ID'));
  assert.ok(emptyScreen.includes('StaffJoiningRequestsSheet'));
  assert.ok(emptyScreen.includes('StaffPrivacySettingsSheet'));
});

test('Forward fix migration replaces qes.barber_id with qes.assigned_stylist_id and sanitizes search errors', () => {
  const fixMig = read('supabase/migrations/20261221000002_fix_worker_profile_qes_column.sql');
  const setup = read('supabase/setup_all.sql');
  // The active executable SQL inside the fix migration must never reference qes.barber_id
  const fixCodeOnly = fixMig
    .split('\n')
    .filter(l => !l.trim().startsWith('--'))
    .join('\n');
  assert.ok(!fixCodeOnly.includes('qes.barber_id'));
  assert.ok(fixCodeOnly.includes('qes.assigned_stylist_id'));
  assert.ok(fixCodeOnly.includes('service_name_snapshot'));
  assert.ok(fixCodeOnly.includes('stats_unavailable'));
  assert.ok(setup.includes('20261221000002_fix_worker_profile_qes_column.sql'));
  assert.ok(setup.includes('qes.assigned_stylist_id'));

  const svc = read('apps/owner/mobile/src/services/workerProfileService.ts');
  assert.ok(svc.includes('sanitizeWorkerSearchError'));
  assert.ok(svc.includes('Unable to load worker profile. Please try again.'));

  const modal = read('apps/owner/mobile/src/screens/Staff/HireProfessionalModal.tsx');
  assert.ok(modal.includes('Invite to Salon'));
  assert.ok(modal.includes('Already Joined'));
  assert.ok(modal.includes('Invitation Pending'));
  assert.ok(modal.includes('Unable to load performance statistics.'));
});

test('Corrective migration 20261221000003 breaks RLS recursion and wires 6-period performance RPC', () => {
  const mig = read('supabase/migrations/20261221000003_fix_worker_search_and_profile_rls.sql');
  const standalone = read('fix_trimly_worker_search_and_profile_rls.sql');
  assert.equal(mig, standalone, 'Standalone SQL file must match migration verbatim');

  const codeOnly = mig
    .split('\n')
    .filter(l => !l.trim().startsWith('--'))
    .join('\n');

  assert.ok(!codeOnly.includes('qes.barber_id'));
  assert.ok(codeOnly.includes('qes.assigned_stylist_id'));
  assert.ok(codeOnly.includes('is_own_professional_profile'));
  assert.ok(codeOnly.includes('has_approved_professional_access'));
  assert.ok(codeOnly.includes('is_current_owner_of_worker'));
  assert.ok(codeOnly.includes('get_my_performance_stats'));

  // Extract policy blocks only and confirm ZERO direct cross-table subqueries remain
  const polSection = codeOnly.slice(
    codeOnly.indexOf('CREATE POLICY prof_profiles_read'),
    codeOnly.indexOf('CREATE OR REPLACE FUNCTION public.get_professional_profile')
  );
  assert.ok(!polSection.includes('FROM public.professional_profile_access_requests'));
  assert.ok(!polSection.includes('FROM public.professional_profiles'));
  assert.ok(!polSection.includes('FROM public.shop_staff'));

  const perfScreen = read('apps/staff/src/screens/Performance/MyPerformanceScreen.tsx');
  assert.ok(perfScreen.includes('get_my_performance_stats'));
  assert.ok(perfScreen.includes('Unable to load your performance. Please try again.'));
  assert.ok(perfScreen.includes('Copy Worker ID'));
  for (const label of ['Today', '7 Days', '30 Days', '90 Days', 'Year', 'Lifetime']) {
    assert.ok(perfScreen.includes(label), `Missing period chip: ${label}`);
  }
});
