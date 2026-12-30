import { BRAND_NAME } from '../constants/brand';
/**
 * Trimmly Pre-Launch Privacy, Legal, Accessibility & Compliance Core (EN / TA)
 *
 * IMPORTANT:
 * - Policy templates below are DRAFT informational templates pending review by
 *   qualified Indian legal counsel. They are NEVER auto-published.
 * - Missing business/legal registration fields remain explicit configurable
 *   placeholders — never invent CIN, GSTIN, address, phone, or officer names.
 * - Holding real customer funds across multiple independent salons may trigger
 *   RBI Prepaid Payment Instrument (PPI) / Payment Aggregator requirements.
 *   Legal sign-off is required before enabling live-money wallet features.
 */

export type LegalDocType =
  | 'privacy_policy'
  | 'terms_conditions'
  | 'cookie_policy'
  | 'cancellation_refund_policy'
  | 'wallet_policy';

export type LegalDocStatus = 'draft' | 'published' | 'archived';

export type ConsentPurpose =
  | 'terms_privacy'
  | 'marketing_email'
  | 'marketing_sms'
  | 'optional_diagnostics'
  | 'location_foreground'
  | 'refund_wallet_alternative';

export type PrivacyRequestType =
  | 'data_export'
  | 'data_correction'
  | 'account_deletion'
  | 'consent_withdrawal'
  | 'grievance'
  | 'refund_complaint';

export type PrivacyRequestStatus =
  'open' | 'acknowledged' | 'in_progress' | 'resolved' | 'rejected';

export interface LegalBusinessDetails {
  brandName: string;
  legalEntityName: string;
  supportEmail: string;
  supportPhone: string;
  businessAddress: string;
  grievanceOfficerName: string;
  grievanceOfficerEmail: string;
  grievanceOfficerPhone: string;
  registrationDetails: string;
  jurisdictionCity: string;
  configured: boolean;
}

/** Configurable placeholders only — replace with verified legal details before launch. */
export const TRIMLY_LEGAL_BUSINESS_DETAILS: LegalBusinessDetails = {
  brandName: BRAND_NAME,
  legalEntityName: '[To be configured — Registered Legal Entity Name]',
  supportEmail: '[To be configured — Official Support Email]',
  supportPhone: '[To be configured — Official Support Phone]',
  businessAddress: '[To be configured — Registered Office Address, India]',
  grievanceOfficerName: '[To be configured — Grievance Officer Full Name]',
  grievanceOfficerEmail: '[To be configured — Grievance Officer Email]',
  grievanceOfficerPhone: '[To be configured — Grievance Officer Phone]',
  registrationDetails: '[To be configured — CIN / LLPIN / Udyam / GSTIN if applicable]',
  jurisdictionCity: '[To be configured — City, State, India]',
  configured: false
};

export interface LegalSection {
  headingEn: string;
  headingTa: string;
  bodyEn: string;
  bodyTa: string;
}

export interface LegalDocumentDraft {
  docType: LegalDocType;
  version: string;
  status: LegalDocStatus;
  requiresReconsent: boolean;
  isLegalReviewed: boolean;
  effectiveAt: string | null;
  titleEn: string;
  titleTa: string;
  summaryEn: string;
  summaryTa: string;
  sections: LegalSection[];
}

export interface ThirdPartyProcessorInfo {
  name: string;
  category: string;
  dataShared: string;
  purpose: string;
  optional: boolean;
  notes: string;
}

export const THIRD_PARTY_DATA_PROCESSORS: readonly ThirdPartyProcessorInfo[] = [
  {
    name: 'Supabase (PostgreSQL, Auth, Realtime, Storage, Edge Functions)',
    category: 'Backend & Authentication',
    dataShared:
      'Account credentials hash, profile details, bookings, queue tickets, reviews, wallet ledger, salon photos',
    purpose: 'Core app database, authentication, live queue updates, and secure APIs',
    optional: false,
    notes:
      'Enforced via Row Level Security (RLS); verify data residency region before production launch.'
  },
  {
    name: 'Razorpay',
    category: 'Payment Gateway (Test Mode in Staging)',
    dataShared:
      'Order ID, payable amount, currency (INR), customer name/email/phone for checkout receipts',
    purpose: 'Processing online payments, payment verification, webhooks, and refunds to source',
    optional: false,
    notes:
      'Live keys remain disabled until KYC, PPI/Route legal review, and merchant approval complete.'
  },
  {
    name: 'OpenStreetMap / Leaflet Map Tiles',
    category: 'Maps & Discovery',
    dataShared:
      'Approximate viewport map tile coordinates & standard HTTP IP/user-agent from tile request',
    purpose: 'Rendering nearby salon maps in Customer & Admin apps',
    optional: true,
    notes:
      'Customer can switch to List view without loading map tiles. Check OSM tile usage policy for high scale.'
  },
  {
    name: 'Expo Notifications / OS Push Services (FCM / APNs)',
    category: 'Push Notifications',
    dataShared: 'Device push token, queue turn alert text (no passwords or payment details)',
    purpose: 'Optional turn-approaching alerts and booking confirmations',
    optional: true,
    notes: 'Disabled cleanly when notification permission is denied or toggled off.'
  }
];

export interface CookieStorageEntry {
  key: string;
  technology: 'localStorage' | 'sessionStorage' | 'cookie';
  category: 'strictly_necessary' | 'preferences' | 'optional_diagnostics';
  purposeEn: string;
  purposeTa: string;
  retention: string;
  apps: ('owner_web' | 'admin_web')[];
}

export const COOKIE_STORAGE_INVENTORY: readonly CookieStorageEntry[] = [
  {
    key: 'sb-<project-ref>-auth-token',
    technology: 'localStorage',
    category: 'strictly_necessary',
    purposeEn: 'Stores the authenticated Supabase session token so you stay signed in.',
    purposeTa: 'நீங்கள் உள்நுழைந்திருக்க Supabase அமர்வு டோக்கனை சேமிக்கிறது.',
    retention: 'Until sign-out or token expiry',
    apps: ['owner_web', 'admin_web']
  },
  {
    key: 'qc_setting_brand_name / qc_setting_support_email',
    technology: 'localStorage',
    category: 'preferences',
    purposeEn: 'Caches local Admin Portal display settings in the browser.',
    purposeTa: 'நிர்வாகத் தளத்தின் காட்சி அமைப்புகளை உலாவியில் சேமிக்கிறது.',
    retention: 'Until cleared by user or browser reset',
    apps: ['admin_web']
  },
  {
    key: 'trimly_storage_consent_v1',
    technology: 'localStorage',
    category: 'strictly_necessary',
    purposeEn: 'Remembers your web storage and optional diagnostics consent preference.',
    purposeTa: 'உங்கள் இணைய சேமிப்பு மற்றும் விருப்ப ஒப்புதல் தேர்வை நினைவில் வைத்திருக்கிறது.',
    retention: '12 months or until updated',
    apps: ['owner_web', 'admin_web']
  }
];

export interface AssetLicenseEntry {
  asset: string;
  location: string;
  ownerOrSource: string;
  licenseStatus: 'proprietary_owned' | 'open_source_verified' | 'review_required';
  license: string;
}

export const ASSET_LICENSE_INVENTORY: readonly AssetLicenseEntry[] = [
  {
    asset: 'Trimmly Golden T-Shaped Scissors Logo',
    location: 'packages/ui & app assets',
    ownerOrSource: 'Original Trimmly brand asset uploaded by founder',
    licenseStatus: 'proprietary_owned',
    license: 'Proprietary — All rights reserved (verify trademark filing)'
  },
  {
    asset: 'Ionicons (@expo/vector-icons)',
    location: 'node_modules/@expo/vector-icons',
    ownerOrSource: 'Ionic / Expo',
    licenseStatus: 'open_source_verified',
    license: 'MIT License'
  },
  {
    asset: 'Inter & Outfit Web Fonts',
    location: 'apps/owner/index.html, apps/admin/index.html (Google Fonts)',
    ownerOrSource: 'Google Fonts',
    licenseStatus: 'open_source_verified',
    license: 'SIL Open Font License 1.1'
  },
  {
    asset: 'Leaflet Map Library',
    location: 'packages/shared/src/utils/freeMapHtml.ts',
    ownerOrSource: 'Leaflet',
    licenseStatus: 'open_source_verified',
    license: 'BSD-2-Clause License'
  },
  {
    asset: 'OpenStreetMap Map Tiles',
    location: 'Free map viewer',
    ownerOrSource: 'OpenStreetMap contributors',
    licenseStatus: 'review_required',
    license: 'ODbL (attribution required; commercial volume tile limits apply)'
  },
  {
    asset: 'Salon Cover Photos / Avatars',
    location: 'Supabase Storage (uploaded by salon owners / users)',
    ownerOrSource: 'User-uploaded content',
    licenseStatus: 'review_required',
    license: 'Confirm owner rights via Terms & Conditions before public display'
  }
];

export const COMPLIANCE_STORAGE_CONSENT_KEY = 'trimly_storage_consent_v1';
export const COMPLIANCE_STORAGE_CONSENT_VERSION = '2026.12.1';

export interface WebStorageConsentState {
  version: string;
  necessary: true;
  optionalDiagnostics: boolean;
  decidedAt: string;
}

export function hasValidCookieConsent(
  raw: string | null | undefined,
  requiredVersion: string = COMPLIANCE_STORAGE_CONSENT_VERSION
): WebStorageConsentState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<WebStorageConsentState>;
    if (
      parsed &&
      parsed.version === requiredVersion &&
      parsed.necessary === true &&
      typeof parsed.optionalDiagnostics === 'boolean' &&
      typeof parsed.decidedAt === 'string' &&
      !Number.isNaN(Date.parse(parsed.decidedAt))
    ) {
      return {
        version: parsed.version,
        necessary: true,
        optionalDiagnostics: parsed.optionalDiagnostics,
        decidedAt: parsed.decidedAt
      };
    }
    return null;
  } catch {
    return null;
  }
}

export interface ConsentRecordInput {
  docType: LegalDocType;
  docVersion: string;
  purpose: ConsentPurpose;
  granted: boolean;
  sourceApp: 'customer' | 'staff' | 'owner_mobile' | 'admin_mobile' | 'owner_web' | 'admin_web';
  nowIso?: string;
}

export interface NormalizedConsentRecord {
  doc_type: LegalDocType;
  doc_version: string;
  consent_purpose: ConsentPurpose;
  granted: boolean;
  source_app: ConsentRecordInput['sourceApp'];
  accepted_at: string;
  withdrawn_at: string | null;
}

export function buildConsentRecord(input: ConsentRecordInput): NormalizedConsentRecord {
  const version = input.docVersion.trim();
  if (!version) {
    throw new Error('Policy version is required to record consent.');
  }
  const ts = input.nowIso ?? new Date().toISOString();
  if (Number.isNaN(Date.parse(ts))) {
    throw new Error('Valid ISO timestamp is required.');
  }
  return {
    doc_type: input.docType,
    doc_version: version,
    consent_purpose: input.purpose,
    granted: Boolean(input.granted),
    source_app: input.sourceApp,
    accepted_at: ts,
    withdrawn_at: input.granted ? null : ts
  };
}

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|authorization|cookie|signature|api[_-]?key|service[_-]?role|cvv|card[_-]?number|bank[_-]?account|account[_-]?number|ifsc|aadhaar|pan|phone|mobile|email|lat|lng|latitude|longitude/i;

/** Recursively redacts sensitive personal data & secrets before logging or diagnostics. */
export function redactSensitiveLogData<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map(item => redactSensitiveLogData(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitiveLogData(v);
      }
    }
    return out as T;
  }
  if (typeof value === 'string') {
    return value
      .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]')
      .replace(/\b(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, '[REDACTED_PHONE]')
      .replace(
        /(?:rzp_(?:live|test)_[A-Za-z0-9]+|sb_secret_[A-Za-z0-9_-]+)/g,
        '[REDACTED_KEY]'
      ) as unknown as T;
  }
  return value;
}

export interface GrievanceSlaDates {
  createdAt: string;
  ackDueAt: string;
  resolutionDueAt: string;
  ackHoursLimit: 48;
  resolutionDaysLimit: 30;
}

/** Computes statutory India Consumer Protection (E-Commerce) Rules 2020 SLAs. */
export function computeGrievanceSla(createdAtIso: string): GrievanceSlaDates {
  const baseMs = Date.parse(createdAtIso);
  if (Number.isNaN(baseMs)) {
    throw new Error('Invalid grievance createdAt timestamp.');
  }
  const ackMs = baseMs + 48 * 60 * 60 * 1000;
  const resMs = baseMs + 30 * 24 * 60 * 60 * 1000;
  return {
    createdAt: new Date(baseMs).toISOString(),
    ackDueAt: new Date(ackMs).toISOString(),
    resolutionDueAt: new Date(resMs).toISOString(),
    ackHoursLimit: 48,
    resolutionDaysLimit: 30
  };
}

export function validateLegalDocumentDraft(draft: {
  version: string;
  titleEn: string;
  titleTa: string;
  bodyEn: string;
  bodyTa: string;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (
    !/^\d{4}\.\d{2}\.\d{2}(?:\.\d+)?$/.test(draft.version.trim()) &&
    !/^\d+\.\d+\.\d+$/.test(draft.version.trim())
  ) {
    errors.push('Version must use YYYY.MM.DD or semver (e.g., 1.0.0).');
  }
  if (draft.titleEn.trim().length < 3) errors.push('English title is required.');
  if (draft.titleTa.trim().length < 2) errors.push('Tamil title is required.');
  if (draft.bodyEn.trim().length < 30)
    errors.push('English policy body must be at least 30 characters.');
  if (draft.bodyTa.trim().length < 20)
    errors.push('Tamil policy body must be at least 20 characters.');
  return { valid: errors.length === 0, errors };
}

export interface CustomerDataExportInput {
  profile: Record<string, unknown> | null;
  consents: unknown[];
  bookings: unknown[];
  reviews: unknown[];
  walletSummary: Record<string, unknown> | null;
  privacyRequests: unknown[];
  exportedAt?: string;
}

/** Builds a clean, redacted customer-facing JSON export with no secrets or internal keys. */
export function formatCustomerDataExport(input: CustomerDataExportInput) {
  return {
    format: 'trimly-customer-data-export-v1',
    exported_at: input.exportedAt ?? new Date().toISOString(),
    notice:
      'Contains personal records scoped strictly to your authenticated Trimmly account. Passwords, payment gateway secrets, and other users’ data are excluded.',
    profile: redactSensitiveExportFields(input.profile),
    consents: input.consents,
    bookings: input.bookings,
    reviews: input.reviews,
    wallet_summary: input.walletSummary,
    privacy_requests: input.privacyRequests
  };
}

function redactSensitiveExportFields(
  obj: Record<string, unknown> | null
): Record<string, unknown> | null {
  if (!obj) return null;
  const blocked = new Set([
    'password',
    'password_hash',
    'access_token',
    'refresh_token',
    'service_role'
  ]);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!blocked.has(k.toLowerCase())) {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Bilingual (EN/TA) DRAFT legal documents.
 * Status is ALWAYS 'draft' and isLegalReviewed is ALWAYS false until reviewed
 * and explicitly published by a Super Admin after legal counsel sign-off.
 */
export const COMPLIANCE_DEFAULT_DOCUMENTS: readonly LegalDocumentDraft[] = [
  {
    docType: 'privacy_policy',
    version: '1.0.0',
    status: 'draft',
    requiresReconsent: false,
    isLegalReviewed: false,
    effectiveAt: null,
    titleEn: 'Privacy Policy (Draft — Pending Legal Review)',
    titleTa: 'தனியுரிமைக் கொள்கை (வரைவு — சட்ட மதிப்பாய்வு நிலுவையில்)',
    summaryEn:
      'How Trimmly collects, uses, stores, protects, and deletes your personal data under India’s DPDP Act, 2023 & Rules, 2025.',
    summaryTa:
      'இந்தியாவின் DPDP சட்டம் 2023 மற்றும் விதிகள் 2025-ன் கீழ் Trimmly உங்கள் தனிப்பட்ட தரவை எவ்வாறு கையாளுகிறது.',
    sections: [
      {
        headingEn: '1. Data We Collect',
        headingTa: '1. நாங்கள் சேகரிக்கும் தரவு',
        bodyEn:
          'We collect only necessary data: name, email, optional phone number, optional gender preference, profile photo (optional), booking and queue history, reviews for completed visits, payment order references (no card numbers stored by Trimmly), wallet ledger records, and foreground GPS location when discovering nearby salons. Staff attendance GPS applies ONLY when the Super Admin enables workplace location verification and only during active check-in / salon operations — never outside working periods.',
        bodyTa:
          'தேவையான தரவை மட்டுமே சேகரிக்கிறோம்: பெயர், மின்னஞ்சல், விருப்பத் தொலைபேசி எண், விருப்பப் பாலினத் தேர்வு, சுயவிவரப் புகைப்படம் (விருப்பம்), முன்பதிவு மற்றும் வரிசை வரலாறு, முடிந்த சேவைகளுக்கான மதிப்புரைகள், கட்டணக் குறிப்பு எண்கள், பணப்பைப் பதிவுகள் மற்றும் அருகிலுள்ள சலூன்களைக் கண்டறியும்போது முன்புற GPS இடம். பணியாளர் வருகை GPS சூப்பர் நிர்வாகி இயக்கும்போது மற்றும் பணி நேரத்தில் மட்டுமே பொருந்தும்.'
      },
      {
        headingEn: '2. Why We Use & Share Data',
        headingTa: '2. தரவு பயன்பாடு மற்றும் பகிர்வு',
        bodyEn:
          'Your data runs queue booking, wait-time estimates, appointment reminders, receipts, fraud prevention, and support. We share minimum necessary data with Supabase (hosting/auth/database), Razorpay (payments in INR), OpenStreetMap (tile rendering), and Expo/OS push services (turn alerts). We never sell personal data to advertisers.',
        bodyTa:
          'வரிசை முன்பதிவு, காத்திருப்பு நேரக் கணிப்பு, அறிவிப்புகள், ரசீதுகள் மற்றும் ஆதரவுக்காக மட்டுமே உங்கள் தரவு பயன்படுத்தப்படுகிறது. Supabase, Razorpay, OpenStreetMap மற்றும் Expo அறிவிப்புச் சேவைகளுடன் குறைந்தபட்ச தேவையான தரவு மட்டுமே பகிரப்படும். விளம்பரதாரர்களுக்குத் தரவு விற்கப்படாது.'
      },
      {
        headingEn: '3. Retention, Download & Account Deletion',
        headingTa: '3. சேமிப்பு, பதிவிறக்கம் மற்றும் கணக்கு நீக்கம்',
        bodyEn:
          'We retain personal data only while your account is active or as required by Indian tax/accounting law. You can export your data from Profile → Settings → Privacy & Legal → Download My Data. You can request deletion under Delete My Account; sign-in access stops immediately while statutory transaction records remain isolated during the recovery window.',
        bodyTa:
          'உங்கள் கணக்கு செயலில் இருக்கும்போது அல்லது இந்திய வரி/கணக்கியல் சட்டங்கள் தேவைப்படும் வரை மட்டுமே தரவு சேமிக்கப்படும். சுயவிவரம் → அமைப்புகள் → தனியுரிமை & சட்டம் என்பதிலிருந்து உங்கள் தரவைப் பதிவிறக்கவும், கணக்கு நீக்கக் கோரவும் முடியும்.'
      },
      {
        headingEn: '4. Minors & Consent Withdrawal',
        headingTa: '4. சிறார் பாதுகாப்பு மற்றும் ஒப்புதல் விலக்கல்',
        bodyEn:
          'Trimmly accounts are intended for users aged 18+. Optional marketing and diagnostics consents are separate, unchecked by default, and can be withdrawn anytime inside Privacy Preferences without affecting essential bookings.',
        bodyTa:
          'Trimmly கணக்குகள் 18 வயதிற்கு மேற்பட்டவர்களுக்கானது. விருப்பச் சந்தைப்படுத்தல் ஒப்புதல்கள் தனித்தனியாகவும், முன்னதாகத் தேர்வு செய்யப்படாமலும் இருக்கும்; எப்போது வேண்டுமானாலும் விலக்கிக் கொள்ளலாம்.'
      }
    ]
  },
  {
    docType: 'terms_conditions',
    version: '1.0.0',
    status: 'draft',
    requiresReconsent: false,
    isLegalReviewed: false,
    effectiveAt: null,
    titleEn: 'Terms & Conditions (Draft — Pending Legal Review)',
    titleTa: 'விதிமுறைகள் மற்றும் நிபந்தனைகள் (வரைவு — சட்ட மதிப்பாய்வு நிலுவையில்)',
    summaryEn:
      'Rules governing Customers, Salon Owners, Staff, queues, bookings, payments, and dispute resolution.',
    summaryTa: 'வாடிக்கையாளர்கள், சலூன் உரிமையாளர்கள், பணியாளர்கள், வரிசைகள் மற்றும் கட்டணங்களுக்கான விதிகள்.',
    sections: [
      {
        headingEn: '1. Role Responsibilities',
        headingTa: '1. பங்குப் பொறுப்புகள்',
        bodyEn:
          'Trimmly connects customers with independent salons. Customers must provide accurate booking details and arrive on time. Salon Owners are responsible for service quality, licensing, truthful pricing, hygiene, and honoring confirmed bookings. Staff must operate queues honestly and never misuse customer details.',
        bodyTa:
          'Trimmly வாடிக்கையாளர்களைச் சுயாதீன சலூன்களுடன் இணைக்கிறது. வாடிக்கையாளர்கள் சரியான தகவல்களுடன் குறித்த நேரத்தில் வர வேண்டும். சலூன் உரிமையாளர்கள் சேவைத் தரம், உரிமம் மற்றும் நேர்மையான விலைக்குப் பொறுப்பு.'
      },
      {
        headingEn: '2. Queues, Wait Times & No-Shows',
        headingTa: '2. வரிசைகள் மற்றும் காத்திருப்பு நேரம்',
        bodyEn:
          'All wait times shown in Trimmly are live estimates based on active chairs and average service durations — not guaranteed appointment times. Repeated unexcused no-shows may trigger temporary booking restrictions.',
        bodyTa:
          'காட்டப்படும் காத்திருப்பு நேரங்கள் மதிப்பீடுகள் மட்டுமே; உறுதியான சேவை நேரங்கள் அல்ல. தொடர்ந்து வராமல் இருப்பதால் தற்காலிக முன்பதிவுக் கட்டுப்பாடுகள் ஏற்படலாம்.'
      },
      {
        headingEn: '3. Authentic Reviews & Suspension',
        headingTa: '3. உண்மையான மதிப்புரைகள் மற்றும் இடைநீக்கம்',
        bodyEn:
          'Reviews are restricted strictly to verified completed bookings (one per booking). Genuine negative reviews are preserved. Fraud, abusive conduct, fake bookings, or unauthorized access attempts may result in account suspension.',
        bodyTa:
          'முடிந்த சேவைகளுக்கு மட்டுமே மதிப்புரை அளிக்க முடியும் (ஒரு முன்பதிவிற்கு ஒன்று). உண்மையான எதிர்மறை மதிப்புரைகள் பாதுகாக்கப்படும். மோசடி அல்லது தவறான நடத்தை கணக்கு இடைநீக்கத்திற்கு வழிவகுக்கும்.'
      }
    ]
  },
  {
    docType: 'cookie_policy',
    version: '1.0.0',
    status: 'draft',
    requiresReconsent: false,
    isLegalReviewed: false,
    effectiveAt: null,
    titleEn: 'Web Storage & Cookie Policy (Draft — Pending Legal Review)',
    titleTa: 'இணைய சேமிப்பு மற்றும் குக்கீ கொள்கை (வரைவு)',
    summaryEn:
      'Honest inventory of localStorage used by Owner and Admin Web Dashboards. Zero ad cookies.',
    summaryTa: 'உரிமையாளர் மற்றும் நிர்வாகி இணையத் தளங்களில் பயன்படுத்தப்படும் localStorage விவரங்கள்.',
    sections: [
      {
        headingEn: '1. Zero Advertising Cookies',
        headingTa: '1. விளம்பர குக்கீகள் இல்லை',
        bodyEn:
          'Trimmly Web Dashboards (Owner & Admin) currently use ZERO third-party advertising cookies or analytics trackers. Only essential browser localStorage keys are used for authentication tokens, portal preferences, and remembering your consent choice.',
        bodyTa:
          'Trimmly இணையத் தளங்கள் மூன்றாம் தரப்பு விளம்பர குக்கீகளைப் பயன்படுத்தவில்லை. உள்நுழைவு டோக்கன் மற்றும் அமைப்புகளுக்காக மட்டுமே அவசியமான localStorage பயன்படுத்தப்படுகிறது.'
      },
      {
        headingEn: '2. Native Mobile Apps',
        headingTa: '2. மொபைல் செயலிகள்',
        bodyEn:
          'Native mobile apps do not display cookie banners. Device-level session storage and optional notification permissions are managed directly inside Profile → Settings.',
        bodyTa: 'மொபைல் செயலிகளில் குக்கீ பேனர் காட்டப்படாது. அனுமதிகளை அமைப்புகள் பகுதியில் நிர்வகிக்கலாம்.'
      }
    ]
  },
  {
    docType: 'cancellation_refund_policy',
    version: '1.0.0',
    status: 'draft',
    requiresReconsent: false,
    isLegalReviewed: false,
    effectiveAt: null,
    titleEn: 'Cancellation & Refund Policy (Draft — Pending Legal Review)',
    titleTa: 'ரத்து மற்றும் பணம் திரும்பப்பெறும் கொள்கை (வரைவு)',
    summaryEn:
      'Refund rules for Pay at Salon, Full Online, Razorpay original-source refunds, convenience fees, and processing timelines.',
    summaryTa: 'சலூனில் பணம் செலுத்துதல், முழு ஆன்லைன் கட்டணம் மற்றும் பணம் திரும்பப் பெறும் விதிகள்.',
    sections: [
      {
        headingEn: '1. Refund Destination Rules (India / RBI Alignment)',
        headingTa: '1. பணம் திரும்பும் வழிமுறைகள்',
        bodyEn:
          'IMPORTANT: Trimmly does NOT force Razorpay/online card/UPI payments into wallet-only credits. Refunds for Razorpay payments return to the ORIGINAL payment source by default (typically 5–7 business days after gateway initiation). Trimmly Cash refunds return to Trimmly Cash. Promotional Trimmly Credits restore to credits per promo rules. Mixed payments refund proportionally to each original source. Any alternative wallet refund for an externally funded payment requires explicit customer opt-in AND legal/provider approval.',
        bodyTa:
          'முக்கியம்: Razorpay ஆன்லைன் கட்டணங்கள் கட்டாயமாகப் பணப்பைக்கு மட்டுமே மாற்றப்படாது; இயல்புநிலையில் அவை அசல் கட்டண வழிமுறைக்கே (5–7 வேலை நாட்கள்) திரும்பும். Trimmly ரொக்கம் பணப்பை ரொக்கத்திற்கே திரும்பும். சலுகை வரவுகள் விதிகளின்படி மீட்டமைக்கப்படும்.'
      },
      {
        headingEn: '2. Cancellation, Salon Fault & Failed Payments',
        headingTa: '2. ரத்து, சலூன் தவறு மற்றும் தோல்வியுற்ற கட்டணங்கள்',
        bodyEn:
          'Full refunds apply to duplicate payments, failed booking confirmations after debit, salon cancellations, salon closures, staff unavailability, and appointment rejections. Customer cancellations follow the salon/platform fee policy shown clearly before checkout. Convenience fees are refundable on salon/platform faults (and per configured policy otherwise).',
        bodyTa:
          'இரட்டைக் கட்டணம், உறுதிப்படுத்தல் தோல்வி, சலூன் ரத்து, சலூன் மூடல் மற்றும் பணியாளர் இல்லாமை ஆகியவற்றிற்கு முழுப் பணம் திரும்பப் பெறலாம். சேவைக் கட்டணங்கள் சலூன்/தளத் தவறின்போது திரும்ப வழங்கப்படும்.'
      }
    ]
  },
  {
    docType: 'wallet_policy',
    version: '1.0.0',
    status: 'draft',
    requiresReconsent: false,
    isLegalReviewed: false,
    effectiveAt: null,
    titleEn: 'Trimmly Wallet Policy (Draft — Pending RBI / Legal Review)',
    titleTa: 'Trimmly பணப்பைக் கொள்கை (வரைவு — RBI சட்ட மதிப்பாய்வு நிலுவையில்)',
    summaryEn:
      'Critical disclosures on Trimmly Cash, Trimmly Credits, Owner Business Wallet, and RBI PPI regulatory status.',
    summaryTa: 'Trimmly ரொக்கம், சலுகை வரவுகள் மற்றும் உரிமையாளர் பணப்பை குறித்த முக்கிய அறிவிப்புகள்.',
    sections: [
      {
        headingEn: '1. Regulatory Notice — Mandatory Legal Sign-Off',
        headingTa: '1. ஒழுங்குமுறை அறிவிப்பு — கட்டாய சட்ட ஒப்புதல்',
        bodyEn:
          'Under the Reserve Bank of India (RBI) Master Directions on Prepaid Payment Instruments (PPIs), an internal wallet ledger does NOT automatically authorize holding real customer funds usable across multiple independent third-party salons. Live-money customer wallet top-ups and automated multi-merchant settlements remain subject to RBI PPI / Payment Aggregator legal review and Razorpay Route/Partner approval before production enablement.',
        bodyTa:
          'இந்திய ரிசர்வ் வங்கி (RBI) PPI வழிகாட்டுதல்களின்படி, பல சுயாதீன சலூன்களில் பயன்படுத்தப்படும் வாடிக்கையாளர் பணத்தைப் பிடித்து வைப்பதற்கு முறையான சட்ட மற்றும் கட்டணச் சேவை ஒப்புதல் கட்டாயம். ஒப்புதல் பெறும் வரை நேரடிப் பணம் செலுத்துதல் முடக்கப்பட்டிருக்கும்.'
      },
      {
        headingEn: '2. Cash vs Promotional Credits',
        headingTa: '2. ரொக்கம் மற்றும் சலுகை வரவுகள்',
        bodyEn:
          'Trimmly Cash tracks eligible deposited or refunded balance; Trimmly Credits track non-transferable promotional rewards. Refunds of Trimmly Cash never convert to expiring promotional credits. No peer-to-peer transfers or unapproved cash withdrawals are permitted.',
        bodyTa:
          'Trimmly ரொக்கம் திரும்பப்பெற்ற அல்லது சேர்க்கப்பட்ட தொகையைக் குறிக்கும்; சலுகை வரவுகள் மாற்ற முடியாத வெகுமதிகள் மட்டுமே. ரொக்கம் ஒருபோதும் காலாவதியாகும் சலுகை வரவாக மாற்றப்படாது.'
      }
    ]
  }
];

export type ComplianceChecklistStatus =
  | 'completed_verified'
  | 'partially_completed'
  | 'critical_issue'
  | 'manual_config'
  | 'legal_review';

export interface ComplianceChecklistTemplateItem {
  itemNumber: number;
  title: string;
  category: 'Legal' | 'Privacy' | 'Accessibility' | 'Trust' | 'India Law';
  defaultStatus: ComplianceChecklistStatus;
  priority: 'P0' | 'P1' | 'P2';
  notes: string;
}

export const COMPLIANCE_CHECKLIST_ITEMS: readonly ComplianceChecklistTemplateItem[] = [
  {
    itemNumber: 1,
    title: 'Privacy Policy (EN/TA)',
    category: 'Legal',
    defaultStatus: 'legal_review',
    priority: 'P0',
    notes: 'Draft template shipped; requires legal review & Super Admin publish.'
  },
  {
    itemNumber: 2,
    title: 'Terms & Conditions (EN/TA)',
    category: 'Legal',
    defaultStatus: 'legal_review',
    priority: 'P0',
    notes: 'Draft template shipped; requires legal review & Super Admin publish.'
  },
  {
    itemNumber: 3,
    title: 'Cookie / Web Storage Policy',
    category: 'Legal',
    defaultStatus: 'completed_verified',
    priority: 'P1',
    notes: 'Honest localStorage inventory documented; zero ad cookies.'
  },
  {
    itemNumber: 4,
    title: 'Web Cookie / Storage Consent',
    category: 'Legal',
    defaultStatus: 'completed_verified',
    priority: 'P1',
    notes: 'Owner & Admin web banner shipped; zero mobile cookie banners.'
  },
  {
    itemNumber: 5,
    title: 'Cancellation & Refund Policy',
    category: 'Legal',
    defaultStatus: 'legal_review',
    priority: 'P0',
    notes: 'Refund-to-source engine implemented; policy draft awaits counsel sign-off.'
  },
  {
    itemNumber: 6,
    title: 'Form Consent & Re-consent',
    category: 'Privacy',
    defaultStatus: 'partially_completed',
    priority: 'P0',
    notes: 'Optional marketing checkbox unbundled & unchecked; backend acceptance table ready.'
  },
  {
    itemNumber: 7,
    title: 'Data Minimization & Staff GPS',
    category: 'Privacy',
    defaultStatus: 'partially_completed',
    priority: 'P1',
    notes: 'Foreground GPS only; verify staff check-out stops tracking on real devices.'
  },
  {
    itemNumber: 8,
    title: 'Analytics, Tracking & Redaction',
    category: 'Privacy',
    defaultStatus: 'completed_verified',
    priority: 'P1',
    notes: 'No third-party trackers; redactSensitiveLogData helper added.'
  },
  {
    itemNumber: 9,
    title: 'Third-Party Service Audit',
    category: 'Privacy',
    defaultStatus: 'partially_completed',
    priority: 'P1',
    notes: 'Supabase, Razorpay, OSM, Expo documented; confirm DPAs & data residency.'
  },
  {
    itemNumber: 10,
    title: 'Accessibility (TalkBack / VoiceOver)',
    category: 'Accessibility',
    defaultStatus: 'partially_completed',
    priority: 'P1',
    notes: 'Labels/roles present; physical TalkBack/VoiceOver & font-scale sweep pending.'
  },
  {
    itemNumber: 11,
    title: 'Image Descriptions & Decorative Flags',
    category: 'Accessibility',
    defaultStatus: 'partially_completed',
    priority: 'P2',
    notes: 'Core logos & icons labeled; audit remaining decorative views on device.'
  },
  {
    itemNumber: 12,
    title: 'Colour Contrast (Light & Dark)',
    category: 'Accessibility',
    defaultStatus: 'partially_completed',
    priority: 'P1',
    notes: 'Brown/gold palette verified in theme tokens; manual device contrast pass pending.'
  },
  {
    itemNumber: 13,
    title: 'Keyboard-Friendly Forms',
    category: 'Accessibility',
    defaultStatus: 'partially_completed',
    priority: 'P1',
    notes: 'KAV & keyboard types present across apps; full tab-order sweep pending.'
  },
  {
    itemNumber: 14,
    title: 'Clear Button & Payment Labels',
    category: 'Accessibility',
    defaultStatus: 'completed_verified',
    priority: 'P0',
    notes: 'Exact payable amounts, Pay at Salon vs Full Online clearly separated.'
  },
  {
    itemNumber: 15,
    title: 'Fake Review Prevention',
    category: 'Trust',
    defaultStatus: 'completed_verified',
    priority: 'P1',
    notes: 'queue_id PK + completed-status RLS + report_shop_review_v2 added.'
  },
  {
    itemNumber: 16,
    title: 'Unsupported Claims Audit',
    category: 'Trust',
    defaultStatus: 'completed_verified',
    priority: 'P1',
    notes: 'No fabricated testimonials/counts; wait times labeled as estimates.'
  },
  {
    itemNumber: 17,
    title: 'Business & Grievance Details',
    category: 'Trust',
    defaultStatus: 'manual_config',
    priority: 'P0',
    notes: 'Configurable placeholders shipped; founder must insert real legal details.'
  },
  {
    itemNumber: 18,
    title: 'Image & Asset Copyright Audit',
    category: 'Trust',
    defaultStatus: 'partially_completed',
    priority: 'P2',
    notes: 'Asset inventory documented; confirm OSM tile tier & trademark filing.'
  },
  {
    itemNumber: 19,
    title: 'Indian Laws (DPDP, IT, E-Comm, RBI PPI)',
    category: 'India Law',
    defaultStatus: 'legal_review',
    priority: 'P0',
    notes: 'CRITICAL: Multi-merchant wallet & settlements require RBI PPI/PA legal opinion.'
  },
  {
    itemNumber: 20,
    title: 'Additional Risks (Deletion, SLA, Minors)',
    category: 'India Law',
    defaultStatus: 'legal_review',
    priority: 'P0',
    notes: '48h/30d SLA, export, deletion & versioning built; legal review pending.'
  }
];
