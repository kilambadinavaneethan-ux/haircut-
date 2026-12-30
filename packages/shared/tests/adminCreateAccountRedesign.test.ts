import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { translate, validateAdminProvisionAccount } from '../src/index';
import { generateTemporaryPassword } from '../../../apps/admin/mobile/src/utils/adminUtils';

test('Admin Create Account Redesign Suite', async t => {
  await t.test('1. Requires explicit account type and mandatory gender for all roles', () => {
    const missingRole = validateAdminProvisionAccount({
      role: null,
      fullName: 'Rahul Kumar',
      gender: 'male',
      email: 'rahul@example.com',
      phone: '9876543210',
      password: 'StrongPassword!123',
      confirmPassword: 'StrongPassword!123',
      requireGender: true
    });
    assert.equal(missingRole.valid, false);
    assert.equal(missingRole.errors.role, 'Please select an account type.');

    for (const role of ['customer', 'owner', 'staff', 'admin'] as const) {
      const missingGender = validateAdminProvisionAccount({
        role,
        fullName: 'Test User',
        gender: null,
        email: 'test@example.com',
        phone: '',
        password: 'StrongPassword!123',
        confirmPassword: 'StrongPassword!123',
        shopId: role === 'staff' ? 'shop-1' : undefined,
        designation: role === 'staff' ? 'barber' : undefined,
        requireGender: true
      });
      assert.equal(missingGender.valid, false);
      assert.equal(missingGender.errors.gender, 'Please select a gender.');
    }
  });

  await t.test('2. Staff requires salon and designation; invalid email/phone rejected', () => {
    const missingSalon = validateAdminProvisionAccount({
      role: 'staff',
      fullName: 'Sam Wilson',
      gender: 'male',
      email: 'bad-email',
      phone: '123',
      password: 'StrongPassword!123',
      confirmPassword: 'StrongPassword!123',
      shopId: null,
      designation: null,
      requireGender: true
    });
    assert.equal(missingSalon.valid, false);
    assert.ok(missingSalon.errors.email);
    assert.ok(missingSalon.errors.phone);
    assert.equal(missingSalon.errors.shopId, 'Please select a salon for this staff member.');
    assert.equal(missingSalon.errors.designation, 'Please select a staff designation.');

    const validMaleCustomer = validateAdminProvisionAccount({
      role: 'customer',
      fullName: 'Rahul Kumar',
      gender: 'male',
      email: 'rahul@example.com',
      phone: '9876543210',
      password: 'StrongPassword!123',
      confirmPassword: 'StrongPassword!123',
      requireGender: true
    });
    assert.equal(validMaleCustomer.valid, true);

    const validFemaleOwner = validateAdminProvisionAccount({
      role: 'owner',
      fullName: 'Priya Devi',
      gender: 'female',
      email: 'priya@example.com',
      phone: '',
      password: 'StrongPassword!123',
      confirmPassword: 'StrongPassword!123',
      requireGender: true
    });
    assert.equal(validFemaleOwner.valid, true);
  });

  await t.test(
    '3. Cryptographically strong 16+ char temporary password contains all character classes',
    () => {
      const pw = generateTemporaryPassword(16);
      assert.equal(pw.length, 16);
      assert.match(pw, /[A-Z]/);
      assert.match(pw, /[a-z]/);
      assert.match(pw, /[0-9]/);
      assert.match(pw, /[!@#$%&*_\-+=]/);
    }
  );

  await t.test('4. English & Tamil translations and UI/migration contracts pass', () => {
    assert.equal(translate('create_account', 'en'), 'Create Account');
    assert.equal(translate('create_account', 'ta'), 'கணக்கை உருவாக்கு');
    assert.equal(translate('gender.select_prompt', 'en'), 'Please select a gender.');
    assert.equal(translate('gender.select_prompt', 'ta'), 'பாலினத்தைத் தேர்ந்தெடுக்கவும்.');
    assert.notEqual(translate('select_salon', 'ta'), 'Select Salon');

    const modalSrc = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'apps/admin/mobile/src/screens/Accounts/ProvisionAccountModal.tsx'
      ),
      'utf8'
    );
    assert.equal(modalSrc.includes('This account will have administrative access.'), true);
    assert.equal(modalSrc.includes('Enter full name'), true);
    assert.equal(modalSrc.includes('Enter email address'), true);
    assert.equal(modalSrc.includes('Enter mobile number'), true);

    const receiptSrc = fs.readFileSync(
      path.resolve(
        process.cwd(),
        'apps/admin/mobile/src/screens/Accounts/ProvisionReceiptModal.tsx'
      ),
      'utf8'
    );
    assert.equal(receiptSrc.includes('Account Created Successfully'), true);
    assert.equal(receiptSrc.includes('View Account'), true);

    assert.equal(
      fs.existsSync(
        path.resolve(
          process.cwd(),
          'supabase/migrations/20261216000002_admin_provision_gender_and_staff.sql'
        )
      ),
      true
    );
  });
});
