import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildCustomerDemographicsCsv,
  classifyCustomerGender,
  computeCustomerAnalyticsReport,
  computeCustomerDemographics,
  filterSalonsByCategory,
  translate
} from '../src/index';

test('Admin Gender Analytics & Platform Map Removal Suite', async t => {
  await t.test(
    'TEST 1 & 2 & 20: Platform Map is completely removed from Admin Mobile Home and Home does not load map data',
    () => {
      const dashboardSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'apps/admin/mobile/src/screens/Dashboard/DashboardScreen.tsx'),
        'utf8'
      );
      assert.equal(dashboardSrc.includes('HomePlatformMapCard'), false);
      assert.equal(
        fs.existsSync(
          path.resolve(
            process.cwd(),
            'apps/admin/mobile/src/screens/Dashboard/HomePlatformMapCard.tsx'
          )
        ),
        false
      );

      const rootNavSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'apps/admin/mobile/src/app/RootNavigator.tsx'),
        'utf8'
      );
      assert.match(rootNavSrc, /useAdminData\(adminUser,\s*activeTab === 'accounts'\)/);
    }
  );

  await t.test('TEST 3 & 4: Admin Shops map remains intact', () => {
    assert.equal(
      fs.existsSync(
        path.resolve(process.cwd(), 'apps/admin/mobile/src/screens/Shops/AdminShopsMap.tsx')
      ),
      true
    );
    assert.equal(
      fs.existsSync(
        path.resolve(process.cwd(), 'apps/admin/src/components/Shops/AdminWebShopsMap.tsx')
      ),
      true
    );
  });

  await t.test(
    'TEST 5: 60 male + 35 female + 5 unspecified = 100 customers (60% / 35% / 5%)',
    () => {
      const profiles = [
        ...Array.from({ length: 60 }, (_, i) => ({
          id: `m-${i}`,
          role: 'customer' as const,
          gender: 'male' as const
        })),
        ...Array.from({ length: 35 }, (_, i) => ({
          id: `f-${i}`,
          role: 'customer' as const,
          gender: 'female' as const
        })),
        { id: 'u-1', role: 'customer' as const, gender: null },
        { id: 'u-2', role: 'customer' as const, gender: 'prefer_not_to_say' as const },
        { id: 'u-3', role: 'customer' as const, gender: null },
        { id: 'u-4', role: 'customer' as const, gender: null },
        { id: 'u-5', role: 'customer' as const, gender: null },
        // Non-customer roles must be excluded
        { id: 'own-1', role: 'owner' as const, gender: 'male' as const },
        { id: 'stf-1', role: 'staff' as const, gender: 'female' as const },
        { id: 'adm-1', role: 'admin' as const, gender: null },
        // Duplicate customer ID must not inflate count
        { id: 'm-0', role: 'customer' as const, gender: 'male' as const }
      ];

      const summary = computeCustomerDemographics(profiles);
      assert.equal(summary.total, 100);
      assert.equal(summary.male, 60);
      assert.equal(summary.female, 35);
      assert.equal(summary.unspecified, 5);
      assert.equal(summary.malePct, 60);
      assert.equal(summary.femalePct, 35);
      assert.equal(summary.unspecifiedPct, 5);
    }
  );

  await t.test('TEST 6: Zero customers handles division safely without NaN', () => {
    const summary = computeCustomerDemographics([]);
    assert.deepEqual(summary, {
      total: 0,
      male: 0,
      female: 0,
      unspecified: 0,
      malePct: 0,
      femalePct: 0,
      unspecifiedPct: 0
    });
  });

  await t.test(
    'TEST 9 & 13 & 15 & 16: Legacy NULL/prefer_not_to_say classify as unspecified, multiple bookings keep 1 customer, guest separated, fees unaffected by gender',
    () => {
      assert.equal(classifyCustomerGender(null), 'unspecified');
      assert.equal(classifyCustomerGender(''), 'unspecified');
      assert.equal(classifyCustomerGender('prefer_not_to_say'), 'unspecified');
      assert.equal(classifyCustomerGender('male'), 'male');
      assert.equal(classifyCustomerGender('female'), 'female');

      const report = computeCustomerAnalyticsReport({
        profiles: [
          { id: 'c1', role: 'customer', gender: 'male', created_at: '2026-12-15T10:00:00Z' },
          { id: 'c2', role: 'customer', gender: 'female', created_at: '2026-12-15T10:00:00Z' },
          { id: 'c3', role: 'customer', gender: null, created_at: '2026-12-15T10:00:00Z' }
        ],
        shops: [
          { id: 's-men', salon_type: 'men' },
          { id: 's-women', salon_type: 'women' },
          { id: 's-unisex', salon_type: 'unisex' }
        ],
        queueEntries: [
          {
            id: 'q1',
            customer_id: 'c1',
            shop_id: 's-men',
            status: 'completed',
            is_walkin: false,
            appointment_id: null,
            called_at: null,
            service_started_at: null,
            total_duration_minutes: 30,
            total_price_paise: 15000,
            final_price_paise: 15000,
            original_price_paise: 15000,
            collected_paise: 15000,
            fee_paise: 500,
            platform_fee_inr: 5,
            created_at: '2026-12-15T11:00:00Z'
          },
          {
            id: 'q2',
            customer_id: 'c1',
            shop_id: 's-unisex',
            status: 'completed',
            is_walkin: false,
            appointment_id: null,
            called_at: null,
            service_started_at: null,
            total_duration_minutes: 30,
            total_price_paise: 20000,
            final_price_paise: 20000,
            original_price_paise: 20000,
            collected_paise: 20000,
            fee_paise: 500,
            platform_fee_inr: 5,
            created_at: '2026-12-15T12:00:00Z'
          },
          {
            id: 'q3',
            customer_id: null,
            shop_id: 's-women',
            status: 'completed',
            is_walkin: true,
            appointment_id: null,
            called_at: null,
            service_started_at: null,
            total_duration_minutes: 45,
            total_price_paise: 30000,
            final_price_paise: 30000,
            original_price_paise: 30000,
            collected_paise: 30000,
            fee_paise: 500,
            platform_fee_inr: 5,
            created_at: '2026-12-15T13:00:00Z'
          }
        ]
      });

      assert.equal(report.demographics.total, 3);
      assert.equal(report.bookings.totalBookings, 3);
      assert.equal(report.bookings.maleBookings, 2);
      assert.equal(report.bookings.guestBookings, 1);
      assert.equal(report.bookings.uniqueBookingCustomers, 1);
      assert.equal(report.bookings.repeatCustomers, 1);
      assert.equal(report.revenue.onlineFeesPaise, 1000);
      assert.equal(report.revenue.walkinFeesPaise, 500);
      assert.equal(report.revenue.maleServicePaise, 35000);
      assert.equal(report.revenue.guestServicePaise, 30000);

      const csv = buildCustomerDemographicsCsv(report, 'Today');
      assert.equal(csv.includes('Total Registered Customers,3,100%'), true);
      assert.equal(csv.includes('@'), false);
    }
  );

  await t.test(
    'TEST 11 & 12: Salon visibility & manual filters remain independent of gender',
    () => {
      const salons = [
        { id: '1', salon_type: 'men' as const },
        { id: '2', salon_type: 'women' as const },
        { id: '3', salon_type: 'unisex' as const }
      ];
      assert.equal(filterSalonsByCategory(salons, 'all').length, 3);
      assert.deepEqual(
        filterSalonsByCategory(salons, 'men').map(s => s.id),
        ['1']
      );
      assert.deepEqual(
        filterSalonsByCategory(salons, 'women').map(s => s.id),
        ['2']
      );
      assert.deepEqual(
        filterSalonsByCategory(salons, 'unisex').map(s => s.id),
        ['3']
      );
    }
  );

  await t.test('TEST 19: Tamil and English translations resolve cleanly without raw keys', () => {
    assert.equal(translate('customer_demographics', 'en'), 'Customer Demographics');
    assert.equal(translate('customer_demographics', 'ta'), 'வாடிக்கையாளர் விவரப் பகுப்பாய்வு');
    assert.equal(translate('gender.label', 'en'), 'Gender');
    assert.equal(translate('gender.label', 'ta'), 'பாலினம்');
    assert.equal(translate('gender.male', 'en'), 'Male');
    assert.equal(translate('gender.male', 'ta'), 'ஆண்');
    assert.equal(translate('gender.female', 'en'), 'Female');
    assert.equal(translate('gender.female', 'ta'), 'பெண்');
    assert.equal(translate('unspecified', 'ta'), 'குறிப்பிடப்படவில்லை');
    assert.equal(translate('view_analytics', 'ta'), 'பகுப்பாய்வைப் பார்க்கவும்');
  });
});
