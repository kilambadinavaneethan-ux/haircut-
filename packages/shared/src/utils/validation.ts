import type { Profile, SalonType } from '../types/models';
import { type AdminProvisionScope, isValidAdminProvisionScope } from './adminAuthProvisioning';
import { type Language, translate } from './language';
import { parseAndFormatShopTime } from './shopHours';

export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_MAX_LENGTH = 72;
export const FULL_NAME_MAX_LENGTH = 80;

export const UI_ERROR_COLORS = {
  border: '#DC2626',
  text: '#DC2626',
  background: '#FEF2F2'
} as const;

export interface FormValidationResult<TFields extends string = string> {
  valid: boolean;
  errors: Partial<Record<TFields, string>>;
  errorCount: number;
  firstErrorField: TFields | null;
  summary: string | null;
}

export function formatValidationSummary(count: number, lang: Language = 'en'): string {
  if (count <= 0) return '';
  if (lang === 'ta') {
    return count === 1
      ? 'சிவப்பு நிறத்தில் காட்டப்பட்டுள்ள 1 விவரத்தைச் சரிசெய்யவும்.'
      : `சிவப்பு நிறத்தில் காட்டப்பட்டுள்ள ${count} விவரங்களைச் சரிசெய்யவும்.`;
  }
  return count === 1
    ? 'Please correct the 1 highlighted field.'
    : `Please correct the ${count} highlighted fields.`;
}

function makeSummary(count: number, lang: Language = 'en'): string | null {
  if (count <= 0) return null;
  return formatValidationSummary(count, lang);
}

function finalizeValidation<TFields extends string>(
  errors: Partial<Record<TFields, string>>,
  orderedFields: readonly TFields[],
  lang: Language = 'en'
): FormValidationResult<TFields> {
  const cleaned: Partial<Record<TFields, string>> = {};
  let firstErrorField: TFields | null = null;
  let errorCount = 0;

  for (const field of orderedFields) {
    const msg = errors[field];
    if (msg) {
      cleaned[field] = msg;
      if (!firstErrorField) firstErrorField = field;
      errorCount += 1;
    }
  }
  for (const [k, v] of Object.entries(errors)) {
    const key = k as TFields;
    if (typeof v === 'string' && v.length > 0 && !cleaned[key]) {
      cleaned[key] = v;
      if (!firstErrorField) firstErrorField = key;
      errorCount += 1;
    }
  }

  return {
    valid: errorCount === 0,
    errors: cleaned,
    errorCount,
    firstErrorField,
    summary: makeSummary(errorCount, lang)
  };
}

/**
 * Validates human names in English and Tamil Unicode (rejecting empty/digits-only/excessive length).
 */
export function validateFullName(value: string, lang: Language = 'en'): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return translate('validation.full_name_required', lang);
  }
  if (trimmed.length < 2 || trimmed.length > FULL_NAME_MAX_LENGTH) {
    return translate('validation.full_name_invalid', lang);
  }
  // Must contain at least one letter (Latin, Tamil \u0B80-\u0BFF, or Unicode letter)
  const hasLetter = /[\p{L}\u0B80-\u0BFF]/u.test(trimmed);
  const onlyAllowedChars = /^[\p{L}\p{M}\u0B80-\u0BFF\s.'-]+$/u.test(trimmed);
  if (!hasLetter || !onlyAllowedChars) {
    return translate('validation.full_name_invalid', lang);
  }
  return null;
}

export function validateEmail(value: string, lang: Language = 'en'): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return translate('validation.email_required', lang);
  }
  if (trimmed.length > 254 || /\s/.test(trimmed)) {
    return translate('validation.email_invalid', lang);
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!emailRegex.test(trimmed)) {
    return translate('validation.email_invalid', lang);
  }
  return null;
}

/**
 * Normalizes Indian mobile numbers into +91XXXXXXXXXX when valid, or null otherwise.
 */
export function normalizeIndianMobile(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-().]/g, '');
  if (!cleaned) return null;
  let digits = cleaned;
  if (digits.startsWith('+91')) {
    digits = digits.slice(3);
  } else if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(digits)) {
    return null;
  }
  return `+91${digits}`;
}

export function validateMobileNumber(
  value: string,
  options: { required?: boolean; lang?: Language } = {}
): string | null {
  const { required = false, lang = 'en' } = options;
  const trimmed = value.trim();
  if (!trimmed) {
    return required ? translate('validation.mobile_required', lang) : null;
  }
  if (!normalizeIndianMobile(trimmed)) {
    return translate('validation.mobile_invalid', lang);
  }
  return null;
}

/**
 * Validates passwords WITHOUT ever trimming leading/trailing characters.
 */
export function validatePassword(value: string, lang: Language = 'en'): string | null {
  if (value.length === 0) {
    return translate('validation.password_required', lang);
  }
  if (value.length < PASSWORD_MIN_LENGTH || value.length > PASSWORD_MAX_LENGTH) {
    return translate('validation.password_policy', lang);
  }
  return null;
}

export function validateConfirmPassword(
  password: string,
  confirmPassword: string,
  lang: Language = 'en'
): string | null {
  if (confirmPassword.length === 0) {
    return translate('validation.confirm_password_required', lang);
  }
  if (password !== confirmPassword) {
    return translate('validation.passwords_mismatch', lang);
  }
  return null;
}

export function validatePinCode(
  value: string,
  options: { required?: boolean; lang?: Language } = {}
): string | null {
  const { required = false, lang = 'en' } = options;
  const trimmed = value.trim();
  if (!trimmed) {
    return required ? translate('validation.pin_invalid', lang) : null;
  }
  if (!/^[1-9]\d{5}$/.test(trimmed)) {
    return translate('validation.pin_invalid', lang);
  }
  return null;
}

export function validateTermsAccepted(
  accepted: boolean,
  required = true,
  lang: Language = 'en'
): string | null {
  if (required && !accepted) {
    return translate('validation.terms_required', lang);
  }
  return null;
}

export function validateCustomerGender(
  gender: string | null | undefined,
  lang: Language = 'en'
): string | null {
  if (gender === 'male' || gender === 'female') {
    return null;
  }
  return translate('gender.required', lang);
}

export function validateCustomerSignUp(input: {
  fullName: string;
  gender?: string | null;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  termsAccepted: boolean;
  requireGender?: boolean;
  requireTerms?: boolean;
  requirePhone?: boolean;
  lang?: Language;
}) {
  const lang = input.lang ?? 'en';
  const errors: Record<string, string> = {};

  const fullNameErr = validateFullName(input.fullName, lang);
  if (fullNameErr) errors.fullName = fullNameErr;

  if (input.requireGender) {
    const genderErr = validateCustomerGender(input.gender, lang);
    if (genderErr) errors.gender = genderErr;
  }

  const emailErr = validateEmail(input.email, lang);
  if (emailErr) errors.email = emailErr;

  const phoneErr = validateMobileNumber(input.phone, {
    required: input.requirePhone ?? false,
    lang
  });
  if (phoneErr) errors.phone = phoneErr;

  const passwordErr = validatePassword(input.password, lang);
  if (passwordErr) errors.password = passwordErr;

  const confirmErr = validateConfirmPassword(input.password, input.confirmPassword, lang);
  if (confirmErr) errors.confirmPassword = confirmErr;

  const termsErr = validateTermsAccepted(input.termsAccepted, input.requireTerms ?? true, lang);
  if (termsErr) errors.terms = termsErr;

  return finalizeValidation(
    errors,
    ['fullName', 'gender', 'email', 'phone', 'password', 'confirmPassword', 'terms'] as const,
    lang
  );
}

export function validateStaffSignIn(input: { email: string; password: string; lang?: Language }) {
  const lang = input.lang ?? 'en';
  const errors: Record<string, string> = {};
  const emailErr = validateEmail(input.email, lang);
  if (emailErr) errors.email = emailErr;
  if (!input.password) errors.password = translate('validation.password_required', lang);
  return finalizeValidation(errors, ['email', 'password'] as const, lang);
}

export function validateStaffProvision(input: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword?: string;
  requireConfirmPassword?: boolean;
  lang?: Language;
}) {
  const lang = input.lang ?? 'en';
  const errors: Record<string, string> = {};

  const fullNameErr = validateFullName(input.fullName, lang);
  if (fullNameErr) errors.fullName = fullNameErr;

  const emailErr = validateEmail(input.email, lang);
  if (emailErr) errors.email = emailErr;

  const phoneErr = validateMobileNumber(input.phone, { required: false, lang });
  if (phoneErr) errors.phone = phoneErr;

  const pwErr = validatePassword(input.password, lang);
  if (pwErr) errors.password = pwErr;

  if (input.requireConfirmPassword || input.confirmPassword !== undefined) {
    const confirmErr = validateConfirmPassword(input.password, input.confirmPassword ?? '', lang);
    if (confirmErr) errors.confirmPassword = confirmErr;
  }

  return finalizeValidation(
    errors,
    ['fullName', 'email', 'phone', 'password', 'confirmPassword'] as const,
    lang
  );
}

export function validateOwnerAccountStep(input: {
  fullName: string;
  phone: string;
  email: string;
  password: string;
  confirmPassword: string;
  termsAccepted?: boolean;
  requireTerms?: boolean;
  requirePhone?: boolean;
  lang?: Language;
}) {
  const lang = input.lang ?? 'en';
  const errors: Record<string, string> = {};

  const fullNameErr = validateFullName(input.fullName, lang);
  if (fullNameErr) errors.fullName = fullNameErr;

  const phoneErr = validateMobileNumber(input.phone, {
    required: input.requirePhone ?? true,
    lang
  });
  if (phoneErr) errors.phone = phoneErr;

  const emailErr = validateEmail(input.email, lang);
  if (emailErr) errors.email = emailErr;

  const pwErr = validatePassword(input.password, lang);
  if (pwErr) errors.password = pwErr;

  const confirmErr = validateConfirmPassword(input.password, input.confirmPassword, lang);
  if (confirmErr) errors.confirmPassword = confirmErr;

  const termsErr = validateTermsAccepted(
    input.termsAccepted ?? true,
    input.requireTerms ?? true,
    lang
  );
  if (termsErr) errors.terms = termsErr;

  return finalizeValidation(
    errors,
    ['fullName', 'phone', 'email', 'password', 'confirmPassword', 'terms'] as const,
    lang
  );
}

export function validateOwnerShopStep(input: {
  salonType: SalonType | null | undefined;
  shopName: string;
  shopAddress: string;
  shopPhone?: string;
  city?: string;
  district?: string;
  pinCode?: string;
  openingTime: string;
  closingTime: string;
  requireLocation?: boolean;
  hasLocation?: boolean;
  lang?: Language;
}) {
  const lang = input.lang ?? 'en';
  const errors: Record<string, string> = {};

  if (!input.salonType) {
    errors.salonType = translate('validation.salon_type_required', lang);
  }
  if (!input.shopName.trim()) {
    errors.shopName = translate('validation.salon_name_required', lang);
  }
  if (!input.shopAddress.trim()) {
    errors.shopAddress = translate('validation.salon_address_required', lang);
  }
  if (input.shopPhone && input.shopPhone.trim()) {
    const phoneErr = validateMobileNumber(input.shopPhone, { required: false, lang });
    if (phoneErr) errors.shopPhone = phoneErr;
  }
  if (input.pinCode !== undefined) {
    const pinErr = validatePinCode(input.pinCode, { required: false, lang });
    if (pinErr) errors.pinCode = pinErr;
  }
  if (input.requireLocation && !input.hasLocation) {
    errors.shopLocation = translate('validation.salon_location_required', lang);
  }

  const openFmt = parseAndFormatShopTime(input.openingTime);
  const closeFmt = parseAndFormatShopTime(input.closingTime);
  if (!openFmt || !closeFmt || closeFmt <= openFmt) {
    errors.hours = translate('validation.hours_invalid', lang);
  }

  return finalizeValidation(
    errors,
    [
      'salonType',
      'shopName',
      'shopAddress',
      'shopPhone',
      'pinCode',
      'shopLocation',
      'hours'
    ] as const,
    lang
  );
}

export function validateOwnerFullSignUp(input: {
  fullName: string;
  phone: string;
  email: string;
  password: string;
  confirmPassword: string;
  termsAccepted: boolean;
  salonType: SalonType | null | undefined;
  shopName: string;
  shopAddress: string;
  shopPhone?: string;
  pinCode?: string;
  openingTime: string;
  closingTime: string;
  requireLocation?: boolean;
  hasLocation?: boolean;
  lang?: Language;
}) {
  const lang = input.lang ?? 'en';
  const acct = validateOwnerAccountStep({ ...input, requireTerms: true, lang });
  const shop = validateOwnerShopStep({ ...input, lang });
  return finalizeValidation(
    { ...acct.errors, ...shop.errors },
    [
      'fullName',
      'phone',
      'email',
      'password',
      'confirmPassword',
      'salonType',
      'shopName',
      'shopAddress',
      'shopPhone',
      'pinCode',
      'hours',
      'shopLocation',
      'terms'
    ] as const,
    lang
  );
}

export function validateAdminAuthSignUp(input: {
  fullName: string;
  phone: string;
  email: string;
  password: string;
  confirmPassword: string;
  scope: AdminProvisionScope | null | undefined;
  authorizerEmail: string;
  authorizerPassword: string;
  lang?: Language;
}) {
  const lang = input.lang ?? 'en';
  const errors: Record<string, string> = {};

  if (!isValidAdminProvisionScope(input.scope)) {
    errors.scope = 'Please select an administrator role.';
  }

  const fullNameErr = validateFullName(input.fullName, lang);
  if (fullNameErr) errors.fullName = fullNameErr;

  const phoneErr = validateMobileNumber(input.phone, { required: false, lang });
  if (phoneErr) errors.phone = phoneErr;

  const emailErr = validateEmail(input.email, lang);
  if (emailErr) errors.email = emailErr;

  const pwErr = validatePassword(input.password, lang);
  if (pwErr) errors.password = pwErr;

  const confirmErr = validateConfirmPassword(input.password, input.confirmPassword, lang);
  if (confirmErr) errors.confirmPassword = confirmErr;

  const authEmailErr = validateEmail(input.authorizerEmail, lang);
  if (authEmailErr) errors.authorizerEmail = authEmailErr;

  if (!input.authorizerPassword) {
    errors.authorizerPassword = translate('validation.password_required', lang);
  }

  return finalizeValidation(
    errors,
    [
      'scope',
      'fullName',
      'phone',
      'email',
      'password',
      'confirmPassword',
      'authorizerEmail',
      'authorizerPassword'
    ] as const,
    lang
  );
}

export function validateAdminProvisionAccount(input: {
  role: Profile['role'] | string | null | undefined;
  fullName: string;
  gender?: 'male' | 'female' | string | null;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  shopId?: string | null;
  designation?: string | null;
  requireGender?: boolean;
  lang?: Language;
}) {
  const lang = input.lang ?? 'en';
  const errors: Record<string, string> = {};

  if (!input.role || !['customer', 'staff', 'owner', 'admin'].includes(input.role)) {
    errors.role = 'Please select an account type.';
  }
  const fullNameErr = validateFullName(input.fullName, lang);
  if (fullNameErr) errors.fullName = fullNameErr;

  if (input.requireGender && input.gender !== 'male' && input.gender !== 'female') {
    errors.gender = lang === 'ta' ? 'பாலினத்தைத் தேர்ந்தெடுக்கவும்.' : 'Please select a gender.';
  }

  const emailErr = validateEmail(input.email, lang);
  if (emailErr) errors.email = emailErr;

  const phoneErr = validateMobileNumber(input.phone, { required: false, lang });
  if (phoneErr) errors.phone = phoneErr;

  if (input.role === 'staff') {
    if (input.shopId !== undefined && !input.shopId?.trim()) {
      errors.shopId = 'Please select a salon for this staff member.';
    }
    if (input.designation !== undefined && !input.designation?.trim()) {
      errors.designation = 'Please select a staff designation.';
    }
  }

  const pwErr = validatePassword(input.password, lang);
  if (pwErr) errors.password = pwErr;

  const confirmErr = validateConfirmPassword(input.password, input.confirmPassword, lang);
  if (confirmErr) errors.confirmPassword = confirmErr;

  return finalizeValidation(
    errors,
    [
      'role',
      'fullName',
      'gender',
      'email',
      'phone',
      'shopId',
      'designation',
      'password',
      'confirmPassword'
    ] as const,
    lang
  );
}

/**
 * Runs an async auth call with a bounded timeout so spinners never get permanently stuck.
 */
export async function withAuthTimeout<T>(promise: Promise<T>, timeoutMs = 18000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const timeoutErr = new Error('AUTH_REQUEST_TIMEOUT');
          timeoutErr.name = 'TimeoutError';
          reject(timeoutErr);
        }, timeoutMs);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Safely maps Supabase Auth & database failures to user-friendly messages without
 * leaking raw SQL details, credentials, or internal tokens.
 */
export function mapSupabaseAuthError(
  err: unknown,
  options: { lang?: Language; context?: 'signup' | 'signin' | 'provision' | 'shop' } = {}
): string {
  const lang = options.lang ?? 'en';
  const ctx = options.context ?? 'signup';

  const rawObj = typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : null;
  const rawCode = rawObj && typeof rawObj.code === 'string' ? rawObj.code.toLowerCase() : '';
  const status = rawObj && typeof rawObj.status === 'number' ? rawObj.status : 0;
  const rawMessage =
    err instanceof Error
      ? err.message
      : rawObj && typeof rawObj.message === 'string'
        ? rawObj.message
        : '';
  const lower = rawMessage.toLowerCase();

  if (
    rawMessage === 'AUTH_REQUEST_TIMEOUT' ||
    (err instanceof Error && err.name === 'TimeoutError') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    status === 504
  ) {
    return translate('validation.timeout', lang);
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('network request failed') ||
    lower.includes('network error') ||
    lower.includes('net::err') ||
    lower.includes('enotfound') ||
    lower.includes('offline')
  ) {
    return translate('validation.check_internet', lang);
  }

  if (
    rawCode === 'over_request_limit' ||
    rawCode === 'over_email_send_rate_limit' ||
    status === 429 ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return lang === 'ta'
      ? 'அதிக முறை முயற்சி செய்துவிட்டீர்கள். ஒரு நிமிடம் கழித்து மீண்டும் முயற்சிக்கவும்.'
      : 'Too many attempts. Please wait a minute and try again.';
  }

  if (
    rawCode === 'user_already_exists' ||
    lower.includes('already registered') ||
    lower.includes('already exists') ||
    lower.includes('duplicate key value violates unique constraint')
  ) {
    if (lower.includes('phone')) {
      return lang === 'ta'
        ? 'இந்த மொபைல் எண் ஏற்கனவே மற்றொரு கணக்கில் பயன்படுத்தப்பட்டுள்ளது.'
        : 'This mobile number is already linked to an existing account.';
    }
    if (ctx === 'signup') {
      return lang === 'ta'
        ? 'பதிவை முடிக்க முடியவில்லை. உங்களிடம் ஏற்கனவே கணக்கு இருந்தால், உள்நுழையவும்.'
        : 'Unable to complete registration. If you already have an account, try signing in or resetting your password.';
    }
    return 'An account with this email already exists.';
  }

  if (rawCode === 'weak_password' || lower.includes('password should be at least')) {
    return translate('validation.password_policy', lang);
  }

  if (
    rawCode === 'email_address_invalid' ||
    lower.includes('invalid format') ||
    lower.includes('unable to validate email address')
  ) {
    return translate('validation.email_invalid', lang);
  }

  if (rawCode === 'otp_expired' || lower.includes('expired')) {
    return lang === 'ta'
      ? 'சரிபார்ப்புக் குறியீடு காலாவதியானது. புதிய குறியீட்டைக் கோரவும்.'
      : 'This verification code or link has expired. Please request a new one.';
  }

  if (lower.includes('invalid otp') || lower.includes('token has expired or is invalid')) {
    return lang === 'ta'
      ? 'தவறான சரிபார்ப்புக் குறியீடு.'
      : 'Invalid verification code. Please check and try again.';
  }

  if (lower.includes('invalid login credentials')) {
    return lang === 'ta'
      ? 'தவறான மின்னஞ்சல் அல்லது கடவுச்சொல்.'
      : 'Invalid email or password. Please verify and try again.';
  }

  if (lower.includes('email not confirmed')) {
    return lang === 'ta'
      ? 'உங்கள் மின்னஞ்சலை இன்னும் உறுதிப்படுத்தவில்லை. உங்கள் இன்பாக்ஸைச் சரிபார்க்கவும்.'
      : 'Please verify your email address from the confirmation link in your inbox before signing in.';
  }

  if (lower.includes('database error querying schema')) {
    return 'Account verification is temporarily blocked by backend auth configuration. Please contact support.';
  }

  if (lower.includes('database error saving new user') || lower.includes('violates')) {
    return lang === 'ta'
      ? 'சுயவிவரத்தைச் சேமிக்க முடியவில்லை. விவரங்களைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.'
      : 'Could not finish setting up your profile right now. Please check your details and retry.';
  }

  if (
    lower.includes('not an administrator') ||
    lower.includes('authorizing') ||
    lower.includes('row-level security') ||
    lower.includes('unauthorized') ||
    status === 403
  ) {
    return rawMessage && !lower.includes('row-level security')
      ? rawMessage
      : 'You do not have permission to perform this action.';
  }

  if (status >= 500 || lower.includes('service unavailable')) {
    return lang === 'ta'
      ? 'சேவையகம் தற்காலிகமாக கிடைக்கவில்லை. சிறிது நேரம் கழித்து மீண்டும் முயற்சிக்கவும்.'
      : 'Authentication service is temporarily unavailable. Please try again shortly.';
  }

  // Known safe business errors written by Trimmly services
  if (
    rawMessage &&
    !lower.includes('postgres') &&
    !lower.includes('sqlstate') &&
    !lower.includes('jwt') &&
    rawMessage.length < 180
  ) {
    return rawMessage;
  }

  return translate('validation.registration_failed', lang);
}
