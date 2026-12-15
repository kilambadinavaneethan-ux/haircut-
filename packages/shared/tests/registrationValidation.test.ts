import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatValidationSummary,
  mapSupabaseAuthError,
  normalizeIndianMobile,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  translate,
  UI_ERROR_COLORS,
  validateAdminAuthSignUp,
  validateAdminProvisionAccount,
  validateConfirmPassword,
  validateCustomerSignUp,
  validateEmail,
  validateFullName,
  validateMobileNumber,
  validateOwnerAccountStep,
  validateOwnerFullSignUp,
  validateOwnerShopStep,
  validatePassword,
  validatePinCode,
  validateStaffProvision,
  validateStaffSignIn,
  withAuthTimeout
} from '../src';

const REPO_ROOT = path.resolve(__dirname, '../../..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

test('Test 1: Empty Customer registration form surfaces every required field error and summary', () => {
  const res = validateCustomerSignUp({
    fullName: '   ',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    termsAccepted: false,
    requireTerms: true,
    requirePhone: false,
    lang: 'en'
  });

  assert.equal(res.valid, false);
  assert.equal(res.firstErrorField, 'fullName');
  assert.equal(res.errorCount, 5);
  assert.equal(res.errors.fullName, 'Please enter your full name.');
  assert.equal(res.errors.email, 'Please enter your email address.');
  assert.equal(res.errors.password, 'Please enter your password.');
  assert.equal(res.errors.confirmPassword, 'Please confirm your password.');
  assert.equal(res.errors.terms, 'Please accept the Terms and Conditions to continue.');
  assert.equal(res.errors.phone, undefined);
  assert.equal(res.summary, 'Please correct the 5 highlighted fields.');
});

test('Test 2: Full name supports English and Tamil characters while rejecting digits-only or invalid names', () => {
  assert.equal(validateFullName('தமிழ் செல்வன்'), null);
  assert.equal(validateFullName('Navaneethan S S'), null);
  assert.equal(validateFullName('   '), 'Please enter your full name.');
  assert.equal(validateFullName('123456'), 'Please enter a valid name.');
  assert.equal(validateFullName('A'), 'Please enter a valid name.');
  assert.equal(validateFullName('A'.repeat(81)), 'Please enter a valid name.');
});

test('Test 3: Email validation rejects malformed addresses and ignores outer spaces safely', () => {
  assert.equal(validateEmail(''), 'Please enter your email address.');
  assert.equal(validateEmail('not-an-email'), 'Please enter a valid email address.');
  assert.equal(validateEmail('user@domain'), 'Please enter a valid email address.');
  assert.equal(validateEmail('  owner@quickcut.com  '), null);
});

test('Test 4: Indian mobile normalization accepts 10-digit and +91/0 prefixed numbers and rejects invalid ones', () => {
  assert.equal(normalizeIndianMobile('9876543210'), '+919876543210');
  assert.equal(normalizeIndianMobile('+91 98765-43210'), '+919876543210');
  assert.equal(normalizeIndianMobile('09876543210'), '+919876543210');
  assert.equal(normalizeIndianMobile('5123456789'), null);
  assert.equal(normalizeIndianMobile('12345'), null);

  assert.equal(validateMobileNumber('', { required: true }), 'Please enter your mobile number.');
  assert.equal(validateMobileNumber('', { required: false }), null);
  assert.equal(
    validateMobileNumber('12345', { required: false }),
    'Please enter a valid 10-digit mobile number.'
  );
  assert.equal(validateMobileNumber('+91 98765 43210', { required: true }), null);
});

test('Test 5: Password validation preserves leading/trailing whitespace and enforces exact min/max policy', () => {
  assert.equal(PASSWORD_MIN_LENGTH, 6);
  assert.equal(PASSWORD_MAX_LENGTH, 72);
  assert.equal(validatePassword('12345'), 'Password must be between 6 and 72 characters.');
  assert.equal(validatePassword(' '.repeat(73)), 'Password must be between 6 and 72 characters.');
  assert.equal(validatePassword('123456'), null);

  // Never trim passwords: '  pass12  ' !== 'pass12'
  assert.equal(validatePassword('  pass12  '), null);
  assert.equal(validateConfirmPassword('  pass12  ', 'pass12'), 'Passwords do not match.');
  assert.equal(validateConfirmPassword('  pass12  ', '  pass12  '), null);
});

test('Test 6: Privacy-preserving Supabase Auth error mapping handles duplicate email, phone, OTP, and SQL leaks', () => {
  assert.equal(
    mapSupabaseAuthError(
      { code: 'user_already_exists', message: 'User already registered' },
      {
        context: 'signup'
      }
    ),
    'Unable to complete registration. If you already have an account, try signing in or resetting your password.'
  );

  assert.equal(
    mapSupabaseAuthError(
      { message: 'duplicate key value violates unique constraint phone' },
      {
        context: 'signup'
      }
    ),
    'This mobile number is already linked to an existing account.'
  );

  assert.equal(
    mapSupabaseAuthError({ code: 'otp_expired', message: 'Token has expired' }),
    'This verification code or link has expired. Please request a new one.'
  );

  // Internal postgres details must never leak directly to UI
  const mappedSql = mapSupabaseAuthError({
    message: 'ERROR: postgres SQLSTATE 42P01 details leaked'
  });
  assert.equal(mappedSql.includes('SQLSTATE'), false);
  assert.equal(mappedSql.includes('postgres'), false);
});

test('Test 7: Offline network errors and timeouts map to friendly retryable messages', async () => {
  assert.equal(
    mapSupabaseAuthError(new Error('TypeError: Failed to fetch')),
    'Please check your internet connection and try again.'
  );

  await assert.rejects(
    () => withAuthTimeout(new Promise(() => undefined), 20),
    (err: unknown) =>
      err instanceof Error &&
      err.message === 'AUTH_REQUEST_TIMEOUT' &&
      mapSupabaseAuthError(err).includes('Registration is taking longer than expected')
  );
});

test('Test 8: Owner Mobile & Web full validation requires salon type, name, address, valid PIN & closing > opening hours', () => {
  const invalid = validateOwnerFullSignUp({
    fullName: 'Vikram',
    phone: '9876543210',
    email: 'owner@quickcut.com',
    password: 'Password123!',
    confirmPassword: 'Password123!',
    termsAccepted: true,
    salonType: null,
    shopName: '   ',
    shopAddress: '',
    pinCode: '01234',
    openingTime: '18:00:00',
    closingTime: '09:00:00'
  });

  assert.equal(invalid.valid, false);
  assert.equal(invalid.firstErrorField, 'salonType');
  assert.equal(invalid.errors.salonType, "Please select Men's, Women's or Unisex Salon.");
  assert.equal(invalid.errors.shopName, 'Please enter your salon name.');
  assert.equal(invalid.errors.shopAddress, 'Please enter your salon address.');
  assert.equal(invalid.errors.pinCode, 'Please enter a valid 6-digit PIN code.');
  assert.equal(invalid.errors.hours, 'Please select valid opening and closing hours.');

  assert.equal(validatePinCode('560038'), null);
  assert.equal(validatePinCode(''), null);

  const shopStepOk = validateOwnerShopStep({
    salonType: 'unisex',
    shopName: 'Crown & Silk Salon',
    shopAddress: '100ft Rd, Indiranagar',
    pinCode: '560038',
    openingTime: '09:00:00',
    closingTime: '21:00:00'
  });
  assert.equal(shopStepOk.valid, true);
});

test('Test 9: Owner Web account step & Staff sign-in/provision validators reject invalid and accept valid forms', () => {
  const acctInvalid = validateOwnerAccountStep({
    fullName: '',
    phone: '',
    email: 'bad',
    password: '123',
    confirmPassword: '456',
    termsAccepted: false,
    requireTerms: true,
    requirePhone: false
  });
  assert.equal(acctInvalid.valid, false);
  assert.equal(acctInvalid.errors.phone, undefined);
  assert.ok(acctInvalid.errors.fullName);
  assert.ok(acctInvalid.errors.terms);

  const staffSignInBad = validateStaffSignIn({ email: 'bad', password: '' });
  assert.equal(staffSignInBad.valid, false);
  assert.equal(staffSignInBad.errorCount, 2);

  const staffProvOk = validateStaffProvision({
    fullName: 'Sam Wilson',
    email: 'sam@quickcut.com',
    phone: '9876543210',
    password: 'Password123!'
  });
  assert.equal(staffProvOk.valid, true);
});

test('Test 10: Admin Auth signup & Admin account provisioning validate roles, passwords & authorizer credentials', () => {
  const adminSignUpInvalid = validateAdminAuthSignUp({
    fullName: 'Elena Rostova',
    phone: '',
    email: 'elena@quickcut.com',
    password: 'Password123!',
    confirmPassword: 'Password123',
    scope: 'super_admin',
    authorizerEmail: 'not-valid',
    authorizerPassword: ''
  });
  assert.equal(adminSignUpInvalid.valid, false);
  assert.equal(adminSignUpInvalid.firstErrorField, 'confirmPassword');
  assert.ok(adminSignUpInvalid.errors.authorizerEmail);
  assert.ok(adminSignUpInvalid.errors.authorizerPassword);

  const provisionInvalidRole = validateAdminProvisionAccount({
    role: 'superhero',
    fullName: 'Jordan',
    email: 'jordan@quickcut.com',
    phone: '',
    password: 'Password123!',
    confirmPassword: 'Password123!'
  });
  assert.equal(provisionInvalidRole.valid, false);
  assert.equal(provisionInvalidRole.firstErrorField, 'role');

  const provisionOk = validateAdminProvisionAccount({
    role: 'staff',
    fullName: 'Jordan',
    email: 'jordan@quickcut.com',
    phone: '+91 98765 43210',
    password: 'Password123!',
    confirmPassword: 'Password123!'
  });
  assert.equal(provisionOk.valid, true);
});

test('Test 11: Correcting a single invalid field clears only that field without clearing remaining errors', () => {
  const first = validateCustomerSignUp({
    fullName: '',
    email: 'bad-email',
    phone: '',
    password: '123',
    confirmPassword: '123',
    termsAccepted: false
  });
  assert.equal(first.errorCount, 4);

  const afterFixingEmail = validateCustomerSignUp({
    fullName: '',
    email: 'rahul@quickcut.com',
    phone: '',
    password: '123',
    confirmPassword: '123',
    termsAccepted: false
  });
  assert.equal(afterFixingEmail.errors.email, undefined);
  assert.equal(afterFixingEmail.errorCount, 3);
  assert.ok(afterFixingEmail.errors.fullName);
  assert.ok(afterFixingEmail.errors.password);
  assert.ok(afterFixingEmail.errors.terms);
});

test('Test 12: Tamil (ta) translation keys and validation summary render properly without English fallback', () => {
  const taName = translate('validation.full_name_required', 'ta');
  const taTerms = translate('validation.terms_required', 'ta');
  const taSummary = formatValidationSummary(3, 'ta');
  const taMapped = mapSupabaseAuthError(new Error('Failed to fetch'), { lang: 'ta' });

  assert.notEqual(taName, 'validation.full_name_required');
  assert.notEqual(taName, 'Please enter your full name.');
  assert.notEqual(taTerms, 'validation.terms_required');
  assert.ok(taSummary.includes('3'));
  assert.notEqual(taMapped, 'Please check your internet connection and try again.');
});

test('Test 13: UI error design constants match #DC2626 and #FEF2F2 exactly', () => {
  assert.equal(UI_ERROR_COLORS.border, '#DC2626');
  assert.equal(UI_ERROR_COLORS.text, '#DC2626');
  assert.equal(UI_ERROR_COLORS.background, '#FEF2F2');
});

test('Test 14: Regression guards across all 6 apps remove silent early returns, trimmed passwords, and blocked buttons', () => {
  // Admin Web must not silently return on missing fields
  const adminMgmt = readRepoFile('apps/admin/src/components/Accounts/AccountManagement.tsx');
  assert.equal(
    adminMgmt.includes('if (!newName.trim() || !newEmail.trim() || !newPassword.trim()) return;'),
    false
  );
  assert.ok(adminMgmt.includes('provisionLockRef'));

  // Owner Web must not trim password
  const ownerWebAuth = readRepoFile('apps/owner/src/screens/Auth/OwnerAuthScreen.tsx');
  assert.equal(ownerWebAuth.includes('password.trim()'), false);
  assert.ok(ownerWebAuth.includes('submitLockRef'));

  // Web forms must use noValidate so inline validation renders consistently
  const ownerWebFields = readRepoFile('apps/owner/src/screens/Auth/OwnerAuthFormFields.tsx');
  assert.ok(ownerWebFields.includes('noValidate'));
  const adminWebForm = readRepoFile('apps/admin/src/screens/Auth/AdminAuthForm.tsx');
  assert.ok(adminWebForm.includes('noValidate'));
  const adminWebModal = readRepoFile('apps/admin/src/components/Accounts/AccountModals.tsx');
  assert.ok(adminWebModal.includes('noValidate'));
  const ownerSubmitModal = readRepoFile('apps/owner/src/components/Shop/SubmitShopModal.tsx');
  assert.ok(ownerSubmitModal.includes('noValidate'));

  // Staff JoinShopCodeModal must allow pressing Join Shop to see validation error
  const joinShopModal = readRepoFile('apps/staff/src/components/JoinShopCodeModal.tsx');
  assert.equal(joinShopModal.includes('disabled={!isComplete}'), false);
  assert.ok(joinShopModal.includes('Please enter your joining code.'));

  // Admin Mobile AuthScreen must not flip back to signin tab on error
  const adminMobileAuth = readRepoFile('apps/admin/mobile/src/screens/Auth/AuthScreen.tsx');
  assert.equal(adminMobileAuth.includes('if (!signedIn)'), false);
  assert.ok(adminMobileAuth.includes('shouldSwitchToSignIn'));
  assert.ok(adminMobileAuth.includes('KeyboardAvoidingView'));
});

test('Test 15: Owner Mobile auth & onboarding service supports safe shop retry without duplicate auth signup', () => {
  const ownerAuthSvc = readRepoFile('apps/owner/mobile/src/services/ownerAuthService.ts');
  assert.ok(ownerAuthSvc.includes('shopCreationError'));
  assert.ok(ownerAuthSvc.includes('pendingShopDraft'));
  assert.ok(ownerAuthSvc.includes('alreadyExists'));

  const ownerHook = readRepoFile('apps/owner/mobile/src/hooks/useOwnerApp.ts');
  assert.ok(ownerHook.includes('pendingShopRecovery'));

  const firstShop = readRepoFile('apps/owner/mobile/src/screens/Onboarding/FirstShopScreen.tsx');
  assert.ok(firstShop.includes('initialDraft'));
  assert.ok(firstShop.includes('FormErrorBanner'));
});
