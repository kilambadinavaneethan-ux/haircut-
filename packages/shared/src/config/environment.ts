import { APP_NAMES } from '../constants/brand';
/**
 * Centralized Typed Environment Configuration & Safety Guards for Trimmly.
 *
 * FINAL SUPABASE PROJECT MAPPING:
 * - PRODUCTION  = wdmnmkhtavqgfgcnxpdd (existing database with real/existing data — PROTECTED)
 * - STAGING     = xqkpasezsdcjezwojpbc (new dedicated testing & pre-release database)
 * - DEVELOPMENT = local Supabase (127.0.0.1:54321) OR explicit staging (xqkpasezsdcjezwojpbc)
 *
 * Development and Staging must NEVER connect to Production.
 * Never silently falls back to Production. Fails closed on missing/conflicting/invalid config.
 */

export type AppEnvironment = 'development' | 'staging' | 'production';
export type PaymentMode = 'disabled' | 'simulator' | 'test' | 'live';
export type TrimlyAppKey =
  'customer' | 'staff' | 'owner' | 'admin' | 'owner-web' | 'admin-web' | 'launcher';

export interface TrimlyEnvConfig {
  env: AppEnvironment;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseProjectRef: string | null;
  apiBaseUrl: string;
  paymentMode: PaymentMode;
  productionProjectRef: string;
  stagingProjectRef: string;
  appVersion: string;
  debugEnabled: boolean;
  devToolsEnabled: boolean;
  testAccountsAllowed: boolean;
  testingCenterAllowed: boolean;
  launcherAllowed: boolean;
  monitoringIntervalMinutes: number;
  environmentBadgeLabel: 'DEV' | 'BETA' | null;
  environmentBadgeColor: string | null;
}

export interface EnvValidationResult {
  valid: boolean;
  env: AppEnvironment;
  errors: string[];
  warnings: string[];
  config: TrimlyEnvConfig | null;
}

export interface RawEnvInput {
  APP_ENV?: string;
  EXPO_PUBLIC_APP_ENV?: string;
  VITE_APP_ENV?: string;
  EXPO_PUBLIC_SUPABASE_URL?: string;
  VITE_SUPABASE_URL?: string;
  SUPABASE_URL?: string;
  EXPO_PUBLIC_SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  EXPO_PUBLIC_API_BASE_URL?: string;
  VITE_API_BASE_URL?: string;
  EXPO_PUBLIC_PAYMENT_MODE?: string;
  VITE_PAYMENT_MODE?: string;
  EXPO_PUBLIC_PRODUCTION_PROJECT_REF?: string;
  VITE_PRODUCTION_PROJECT_REF?: string;
  PRODUCTION_PROJECT_REF?: string;
  EXPO_PUBLIC_STAGING_PROJECT_REF?: string;
  VITE_STAGING_PROJECT_REF?: string;
  STAGING_PROJECT_REF?: string;
  EXPO_PUBLIC_APP_VERSION?: string;
  VITE_APP_VERSION?: string;
  RAZORPAY_KEY_ID?: string;
  EXPO_PUBLIC_RAZORPAY_KEY_ID?: string;
  VITE_RAZORPAY_KEY_ID?: string;
  NODE_ENV?: string;
}

const VALID_ENVS: readonly AppEnvironment[] = ['development', 'staging', 'production'];

/**
 * Authoritative final Supabase project assignments.
 * DO NOT REVERSE THESE ASSIGNMENTS.
 */
export const KNOWN_PRODUCTION_PROJECT_REF = 'wdmnmkhtavqgfgcnxpdd';
export const KNOWN_STAGING_PROJECT_REF = 'xqkpasezsdcjezwojpbc';

export function isPlaceholderValue(val: string): boolean {
  return /^(enter_|replace-with-|your-)/i.test(val.trim());
}

export function extractSupabaseProjectRef(url: string): string | null {
  const trimmed = (url || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '10.0.2.2') {
      return 'local';
    }
    const match = host.match(/^([a-z0-9-]+)\.supabase\.co$/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function normalizeAppEnvironment(raw?: string | null): AppEnvironment | null {
  const value = (raw || '').trim().toLowerCase();
  if (!value) return null;
  if (value === 'dev' || value === 'local' || value === 'development') return 'development';
  if (value === 'stage' || value === 'staging' || value === 'beta') return 'staging';
  if (value === 'prod' || value === 'production') return 'production';
  return null;
}

export function getMonitoringIntervalMinutes(env: AppEnvironment): number {
  if (env === 'development') return 30;
  if (env === 'staging') return 15;
  return 5;
}

export function getEnvironmentBadgeMeta(env: AppEnvironment): {
  label: 'DEV' | 'BETA' | null;
  color: string | null;
} {
  if (env === 'development') return { label: 'DEV', color: '#D97706' };
  if (env === 'staging') return { label: 'BETA', color: '#2563EB' };
  return { label: null, color: null };
}

/**
 * Produces an isolated storage namespace per environment AND application so sessions,
 * caches, notification tokens, and preferences never collide across Dev / Staging / Prod.
 */
export function getStorageNamespace(appKey: TrimlyAppKey, env?: AppEnvironment): string {
  const resolved = env ?? getAppEnvironment();
  if (resolved === 'production') {
    return `trimly-production-${appKey}`;
  }
  const shortEnv = resolved === 'development' ? 'dev' : 'staging';
  // Include the active staging project prefix so old staging sessions never collide with a new staging project.
  const refTag = resolved === 'staging' ? `-${KNOWN_STAGING_PROJECT_REF.slice(0, 6)}` : '';
  return `trimly-${shortEnv}${refTag}-${appKey}`;
}

export function getAppDisplayName(
  appKey: Exclude<TrimlyAppKey, 'launcher' | 'owner-web' | 'admin-web'>,
  env: AppEnvironment
): string {
  const base = APP_NAMES[appKey];
  if (env === 'development') return `${base} Dev`;
  if (env === 'staging') return `${base} Beta`;
  return base;
}

export function getAndroidPackageId(
  appKey: Exclude<TrimlyAppKey, 'launcher' | 'owner-web' | 'admin-web'>,
  env: AppEnvironment
): string {
  const prodId =
    appKey === 'customer'
      ? 'com.quickcut.customer'
      : appKey === 'owner'
        ? 'com.quickcut.owner'
        : appKey === 'staff'
          ? 'com.quickcut.staff'
          : 'com.quickcut.admin';
  if (env === 'development') return `${prodId}.dev`;
  if (env === 'staging') return `${prodId}.staging`;
  return prodId;
}

export function getAppScheme(
  appKey: Exclude<TrimlyAppKey, 'launcher' | 'owner-web' | 'admin-web'>,
  env: AppEnvironment
): string {
  const prodScheme = `quickcut-${appKey}`;
  if (env === 'development') return `${prodScheme}-dev`;
  if (env === 'staging') return `${prodScheme}-staging`;
  return prodScheme;
}

// Vite supplies this allowlisted object at build time. Expo and Node retain their static lookups.
declare const __TRIMMLY_DASHBOARD_ENV__: RawEnvInput | undefined;
export function resolveRawProcessEnv(): RawEnvInput {
  if (typeof __TRIMMLY_DASHBOARD_ENV__ !== 'undefined') return __TRIMMLY_DASHBOARD_ENV__;
  if (typeof process === 'undefined' || !process.env) return {};
  return {
    APP_ENV: process.env.APP_ENV,
    EXPO_PUBLIC_APP_ENV: process.env.EXPO_PUBLIC_APP_ENV,
    VITE_APP_ENV: process.env.VITE_APP_ENV,
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    SUPABASE_URL: process.env.SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    VITE_SUPABASE_PUBLISHABLE_KEY: process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
    EXPO_PUBLIC_API_BASE_URL: process.env.EXPO_PUBLIC_API_BASE_URL,
    VITE_API_BASE_URL: process.env.VITE_API_BASE_URL,
    EXPO_PUBLIC_PAYMENT_MODE: process.env.EXPO_PUBLIC_PAYMENT_MODE,
    VITE_PAYMENT_MODE: process.env.VITE_PAYMENT_MODE,
    EXPO_PUBLIC_PRODUCTION_PROJECT_REF: process.env.EXPO_PUBLIC_PRODUCTION_PROJECT_REF,
    VITE_PRODUCTION_PROJECT_REF: process.env.VITE_PRODUCTION_PROJECT_REF,
    PRODUCTION_PROJECT_REF: process.env.PRODUCTION_PROJECT_REF,
    EXPO_PUBLIC_STAGING_PROJECT_REF: process.env.EXPO_PUBLIC_STAGING_PROJECT_REF,
    VITE_STAGING_PROJECT_REF: process.env.VITE_STAGING_PROJECT_REF,
    STAGING_PROJECT_REF: process.env.STAGING_PROJECT_REF,
    EXPO_PUBLIC_APP_VERSION: process.env.EXPO_PUBLIC_APP_VERSION,
    VITE_APP_VERSION: process.env.VITE_APP_VERSION,
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    EXPO_PUBLIC_RAZORPAY_KEY_ID: process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID,
    VITE_RAZORPAY_KEY_ID: process.env.VITE_RAZORPAY_KEY_ID,
    NODE_ENV: process.env.NODE_ENV
  };
}

/**
 * Pure validator usable at startup, in CLI build guards, and in unit tests.
 * Never prints secrets and fails closed on cross-environment mismatches,
 * conflicting variables, placeholders, or client-exposed secret keys.
 */
export function validateEnvironmentConfig(raw: RawEnvInput): EnvValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Detect conflicting APP_ENV declarations across APP_ENV / EXPO_PUBLIC_APP_ENV / VITE_APP_ENV
  const declaredEnvValues = [raw.APP_ENV, raw.EXPO_PUBLIC_APP_ENV, raw.VITE_APP_ENV]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map(v => v.trim());

  const normalizedDeclared = declaredEnvValues.map(v => normalizeAppEnvironment(v));
  const distinctValidEnvs = new Set(
    normalizedDeclared.filter((v): v is AppEnvironment => v !== null)
  );

  if (distinctValidEnvs.size > 1) {
    errors.push(
      `Conflicting environment variables detected (${[...distinctValidEnvs].join(' vs ')}). Ensure APP_ENV, EXPO_PUBLIC_APP_ENV, and VITE_APP_ENV match.`
    );
  }

  const explicitRaw = raw.EXPO_PUBLIC_APP_ENV || raw.VITE_APP_ENV || raw.APP_ENV;
  const parsedEnv = normalizeAppEnvironment(explicitRaw);
  const env: AppEnvironment = parsedEnv ?? 'development';

  if (explicitRaw && !parsedEnv) {
    errors.push(`Invalid APP_ENV "${explicitRaw}". Allowed values: ${VALID_ENVS.join(', ')}.`);
  }
  if (!explicitRaw) {
    warnings.push(
      'APP_ENV is not explicitly set. Defaulting to "development" for safety (never defaults to production).'
    );
  }

  const supabaseUrl = (
    raw.EXPO_PUBLIC_SUPABASE_URL ||
    raw.VITE_SUPABASE_URL ||
    raw.SUPABASE_URL ||
    ''
  ).trim();
  const supabaseAnonKey = (
    raw.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
    raw.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    raw.VITE_SUPABASE_ANON_KEY ||
    raw.VITE_SUPABASE_PUBLISHABLE_KEY ||
    raw.SUPABASE_ANON_KEY ||
    raw.SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  if (!supabaseUrl) {
    errors.push(
      'Missing Supabase URL (EXPO_PUBLIC_SUPABASE_URL / VITE_SUPABASE_URL / SUPABASE_URL).'
    );
  } else if (isPlaceholderValue(supabaseUrl)) {
    errors.push('Placeholder Supabase URL detected. Configure the real project URL.');
  } else {
    try {
      const parsed = new URL(supabaseUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        errors.push(`Unsupported Supabase URL protocol: ${parsed.protocol}`);
      }
      if (env === 'production' && parsed.protocol !== 'https:') {
        errors.push('Production SUPABASE_URL must use HTTPS.');
      }
      if (env === 'staging' && parsed.protocol !== 'https:') {
        errors.push('Staging SUPABASE_URL must use HTTPS.');
      }
    } catch {
      errors.push('Supabase URL is not a valid URL.');
    }
  }

  if (!supabaseAnonKey || isPlaceholderValue(supabaseAnonKey)) {
    errors.push(
      'Missing or placeholder Supabase anon/publishable key (EXPO_PUBLIC_SUPABASE_ANON_KEY / VITE_SUPABASE_ANON_KEY / SUPABASE_ANON_KEY).'
    );
  }

  // Block service_role or secret keys from client-exposed env vars
  if (
    supabaseAnonKey &&
    (/service_role/i.test(supabaseAnonKey) || /^sb_secret_/i.test(supabaseAnonKey))
  ) {
    errors.push(
      'SAFETY BLOCK: Secret or service_role key detected in client-exposed anon/publishable key variable.'
    );
  }
  if (
    supabaseAnonKey &&
    !isPlaceholderValue(supabaseAnonKey) &&
    !supabaseAnonKey.startsWith('sb_publishable_') &&
    !supabaseAnonKey.startsWith('eyJ') &&
    supabaseAnonKey.length < 16
  ) {
    errors.push(
      'Supabase client key format looks invalid (expected sb_publishable_* or legacy anon JWT).'
    );
  }

  const projectRef = extractSupabaseProjectRef(supabaseUrl);
  const productionProjectRef = (
    raw.EXPO_PUBLIC_PRODUCTION_PROJECT_REF ||
    raw.VITE_PRODUCTION_PROJECT_REF ||
    raw.PRODUCTION_PROJECT_REF ||
    KNOWN_PRODUCTION_PROJECT_REF
  ).trim();
  const stagingProjectRef = (
    raw.EXPO_PUBLIC_STAGING_PROJECT_REF ||
    raw.VITE_STAGING_PROJECT_REF ||
    raw.STAGING_PROJECT_REF ||
    KNOWN_STAGING_PROJECT_REF
  ).trim();

  // Enforce authoritative project ref assignments (prevents swapping via env overrides)
  if (productionProjectRef !== KNOWN_PRODUCTION_PROJECT_REF) {
    errors.push(
      `SAFETY BLOCK: PRODUCTION_PROJECT_REF must be "${KNOWN_PRODUCTION_PROJECT_REF}" (got "${productionProjectRef}").`
    );
  }
  if (stagingProjectRef !== KNOWN_STAGING_PROJECT_REF) {
    if (env === 'production') {
      warnings.push(
        `STAGING_PROJECT_REF metadata is outdated ("${stagingProjectRef}"); update to "${KNOWN_STAGING_PROJECT_REF}" when convenient.`
      );
    } else {
      errors.push(
        `SAFETY BLOCK: STAGING_PROJECT_REF must be "${KNOWN_STAGING_PROJECT_REF}" (got "${stagingProjectRef}").`
      );
    }
  }

  // Strict hostname-vs-environment validation (fail closed)
  if (env === 'production') {
    if (projectRef === 'local') {
      errors.push('SAFETY BLOCK: "production" cannot use a localhost Supabase URL.');
    } else if (projectRef === KNOWN_STAGING_PROJECT_REF) {
      errors.push(
        `SAFETY BLOCK: "production" cannot connect to the staging Supabase project (${KNOWN_STAGING_PROJECT_REF}).`
      );
    } else if (projectRef && projectRef !== KNOWN_PRODUCTION_PROJECT_REF) {
      errors.push(
        `SAFETY BLOCK: "production" accepts only Supabase project "${KNOWN_PRODUCTION_PROJECT_REF}" (got "${projectRef}").`
      );
    }
  } else if (env === 'staging') {
    if (projectRef === 'local') {
      errors.push('SAFETY BLOCK: "staging" cannot use a localhost Supabase URL.');
    } else if (projectRef === KNOWN_PRODUCTION_PROJECT_REF) {
      errors.push(
        `SAFETY BLOCK: "staging" cannot connect to the production Supabase project (${KNOWN_PRODUCTION_PROJECT_REF}).`
      );
    } else if (projectRef && projectRef !== KNOWN_STAGING_PROJECT_REF) {
      errors.push(
        `SAFETY BLOCK: "staging" accepts only Supabase project "${KNOWN_STAGING_PROJECT_REF}" (got "${projectRef}").`
      );
    }
  } else {
    // development: local or explicit staging ONLY — NEVER production
    if (projectRef === KNOWN_PRODUCTION_PROJECT_REF) {
      errors.push(
        `SAFETY BLOCK: "development" cannot connect to the production Supabase project (${KNOWN_PRODUCTION_PROJECT_REF}).`
      );
    } else if (projectRef && projectRef !== 'local' && projectRef !== KNOWN_STAGING_PROJECT_REF) {
      errors.push(
        `SAFETY BLOCK: "development" must use local Supabase or staging (${KNOWN_STAGING_PROJECT_REF}), got "${projectRef}".`
      );
    }
  }

  const rawPaymentMode = (
    raw.EXPO_PUBLIC_PAYMENT_MODE ||
    raw.VITE_PAYMENT_MODE ||
    (env === 'production' ? 'disabled' : 'test')
  )
    .trim()
    .toLowerCase();

  let paymentMode: PaymentMode = 'disabled';
  if (
    rawPaymentMode === 'disabled' ||
    rawPaymentMode === 'simulator' ||
    rawPaymentMode === 'test' ||
    rawPaymentMode === 'live'
  ) {
    paymentMode = rawPaymentMode;
  } else {
    errors.push(
      `Invalid PAYMENT_MODE "${rawPaymentMode}". Allowed: disabled, simulator, test, live.`
    );
  }

  const razorpayKeyId = (
    raw.EXPO_PUBLIC_RAZORPAY_KEY_ID ||
    raw.VITE_RAZORPAY_KEY_ID ||
    raw.RAZORPAY_KEY_ID ||
    ''
  ).trim();

  if (env !== 'production' && paymentMode === 'live') {
    errors.push(`SAFETY BLOCK: "${env}" cannot use PAYMENT_MODE=live.`);
  }
  if (env !== 'production' && razorpayKeyId.startsWith('rzp_live_')) {
    errors.push(`SAFETY BLOCK: "${env}" cannot include a live Razorpay key (rzp_live_*).`);
  }
  if (env === 'production' && (paymentMode === 'simulator' || paymentMode === 'test')) {
    errors.push(`SAFETY BLOCK: "production" cannot use PAYMENT_MODE=${paymentMode}.`);
  }
  if (env === 'production' && razorpayKeyId.startsWith('rzp_test_')) {
    errors.push('SAFETY BLOCK: "production" cannot include a test Razorpay key (rzp_test_*).');
  }
  if (env === 'production' && paymentMode === 'live' && !razorpayKeyId.startsWith('rzp_live_')) {
    warnings.push(
      'Production live payments requested without a live Razorpay key ID. Keep payment collection disabled until secrets are configured.'
    );
  }

  const badge = getEnvironmentBadgeMeta(env);
  const apiBaseUrl = (
    raw.EXPO_PUBLIC_API_BASE_URL ||
    raw.VITE_API_BASE_URL ||
    (supabaseUrl ? `${supabaseUrl.replace(/\/$/, '')}/functions/v1` : '')
  ).trim();

  const config: TrimlyEnvConfig | null =
    errors.length === 0
      ? {
          env,
          supabaseUrl,
          supabaseAnonKey,
          supabaseProjectRef: projectRef,
          apiBaseUrl,
          paymentMode,
          productionProjectRef,
          stagingProjectRef,
          appVersion: (raw.EXPO_PUBLIC_APP_VERSION || raw.VITE_APP_VERSION || '1.0.0').trim(),
          debugEnabled: env === 'development',
          devToolsEnabled: env === 'development',
          testAccountsAllowed: env !== 'production',
          testingCenterAllowed: env === 'staging',
          launcherAllowed: env !== 'production',
          monitoringIntervalMinutes: getMonitoringIntervalMinutes(env),
          environmentBadgeLabel: badge.label,
          environmentBadgeColor: badge.color
        }
      : null;

  return {
    valid: errors.length === 0,
    env,
    errors,
    warnings,
    config
  };
}

export function getAppEnvironment(): AppEnvironment {
  const raw = resolveRawProcessEnv();
  return (
    normalizeAppEnvironment(raw.EXPO_PUBLIC_APP_ENV || raw.VITE_APP_ENV || raw.APP_ENV) ??
    'development'
  );
}

/** Backwards-compatible alias for getAppEnvironment(). */
export function getCurrentAppEnvironment(): AppEnvironment {
  return getAppEnvironment();
}

export function getSupabaseProjectRef(urlOverride?: string): string | null {
  const raw = resolveRawProcessEnv();
  const url =
    urlOverride || raw.EXPO_PUBLIC_SUPABASE_URL || raw.VITE_SUPABASE_URL || raw.SUPABASE_URL || '';
  return extractSupabaseProjectRef(url);
}

export function getTrimlyEnvValidation(): EnvValidationResult {
  return validateEnvironmentConfig(resolveRawProcessEnv());
}

export function isProduction(): boolean {
  return getAppEnvironment() === 'production';
}

/** Backwards-compatible alias for isProduction(). */
export function isProductionEnvironment(): boolean {
  return isProduction();
}

export function isStaging(): boolean {
  return getAppEnvironment() === 'staging';
}

export function isDevelopment(): boolean {
  return getAppEnvironment() === 'development';
}

export function isTestingAllowed(): boolean {
  return getAppEnvironment() === 'staging';
}

export function assertNonProductionForTesting(
  env: AppEnvironment = getAppEnvironment(),
  actionName = 'testing operation'
): void {
  if (env === 'production') {
    throw new Error(`SAFETY BLOCK: "${actionName}" is strictly forbidden in production.`);
  }
}
