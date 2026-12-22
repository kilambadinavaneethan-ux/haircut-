/**
 * Centralized Typed Environment Configuration & Safety Guards for Trimly.
 *
 * Single codebase supporting three isolated environments:
 * - development (local dev / Expo Go / debugging)
 * - staging     (Trimly Beta / production-like QA / synthetic data & test payments)
 * - production  (public Google Play release / real salons & payments)
 *
 * Never silently falls back to production. Fails closed on missing or mismatched config.
 */

export type AppEnvironment = 'development' | 'staging' | 'production';
export type PaymentMode = 'disabled' | 'simulator' | 'test' | 'live';
export type TrimlyAppKey = 'customer' | 'staff' | 'owner' | 'admin' | 'owner-web' | 'admin-web' | 'launcher';

export interface TrimlyEnvConfig {
  env: AppEnvironment;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseProjectRef: string | null;
  apiBaseUrl: string;
  paymentMode: PaymentMode;
  productionProjectRef: string | null;
  stagingProjectRef: string | null;
  appVersion: string;
  debugEnabled: boolean;
  devToolsEnabled: boolean;
  testAccountsAllowed: boolean;
  testingCenterAllowed: boolean;
  launcherAllowed: boolean;
  monitoringIntervalMinutes: number;
  environmentBadgeLabel: 'DEV' | 'STAGING' | null;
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

export const KNOWN_STAGING_PROJECT_REF = 'wdmnmkhtavqgfgcnxpdd';
export const KNOWN_PRODUCTION_PROJECT_REF = 'hoalmucoxcnvoplhfdcr';

function isPlaceholderValue(val: string): boolean {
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

export function getEnvironmentBadgeMeta(
  env: AppEnvironment
): { label: 'DEV' | 'STAGING' | null; color: string | null } {
  if (env === 'development') return { label: 'DEV', color: '#D97706' };
  if (env === 'staging') return { label: 'STAGING', color: '#2563EB' };
  return { label: null, color: null };
}

/**
 * Produces an isolated storage namespace per environment AND application so sessions,
 * caches, notification tokens, and preferences never collide across Dev / Staging / Prod.
 */
export function getStorageNamespace(appKey: TrimlyAppKey, env?: AppEnvironment): string {
  const resolved = env ?? getCurrentAppEnvironment();
  const shortEnv =
    resolved === 'development' ? 'dev' : resolved === 'staging' ? 'staging' : 'production';
  return `trimly-${shortEnv}-${appKey}`;
}

export function getAppDisplayName(appKey: Exclude<TrimlyAppKey, 'launcher' | 'owner-web' | 'admin-web'>, env: AppEnvironment): string {
  const base =
    appKey === 'customer'
      ? 'Trimly'
      : appKey === 'owner'
        ? 'Trimly Owner'
        : appKey === 'staff'
          ? 'Trimly Staff'
          : 'Trimly Admin';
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

function resolveRawProcessEnv(): RawEnvInput {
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
 * Never prints secrets and fails closed on cross-environment mismatches.
 */
export function validateEnvironmentConfig(raw: RawEnvInput): EnvValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const explicitRaw = raw.EXPO_PUBLIC_APP_ENV || raw.VITE_APP_ENV || raw.APP_ENV;
  const parsedEnv = normalizeAppEnvironment(explicitRaw);
  const env: AppEnvironment = parsedEnv ?? 'development';

  if (explicitRaw && !parsedEnv) {
    errors.push(
      `Invalid APP_ENV "${explicitRaw}". Allowed values: ${VALID_ENVS.join(', ')}.`
    );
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
    raw.VITE_SUPABASE_ANON_KEY ||
    raw.SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!supabaseUrl) {
    errors.push(
      'Missing Supabase URL (EXPO_PUBLIC_SUPABASE_URL / VITE_SUPABASE_URL / SUPABASE_URL).'
    );
  } else {
    try {
      const parsed = new URL(supabaseUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        errors.push(`Unsupported Supabase URL protocol: ${parsed.protocol}`);
      }
      if (env === 'production' && parsed.protocol !== 'https:') {
        errors.push('Production SUPABASE_URL must use HTTPS.');
      }
    } catch {
      errors.push('Supabase URL is not a valid URL.');
    }
  }

  if (!supabaseAnonKey || isPlaceholderValue(supabaseAnonKey)) {
    errors.push(
      'Missing or placeholder Supabase anon key (EXPO_PUBLIC_SUPABASE_ANON_KEY / VITE_SUPABASE_ANON_KEY / SUPABASE_ANON_KEY).'
    );
  }

  // Guard against accidentally placing a service_role key in public client env vars
  if (supabaseAnonKey && /service_role/i.test(supabaseAnonKey)) {
    errors.push('Refusing service_role key in client-exposed anon key variable.');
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

  // Cross-environment isolation guards (fail closed)
  if (env !== 'production' && productionProjectRef && projectRef === productionProjectRef) {
    errors.push(
      `SAFETY BLOCK: "${env}" environment cannot connect to the production Supabase project (${productionProjectRef}).`
    );
  }
  if (env === 'production' && stagingProjectRef && projectRef === stagingProjectRef) {
    errors.push(
      `SAFETY BLOCK: "production" environment cannot connect to the staging Supabase project (${stagingProjectRef}).`
    );
  }
  if (env === 'production' && projectRef === 'local') {
    errors.push('SAFETY BLOCK: "production" environment cannot use a localhost Supabase URL.');
  }

  const rawPaymentMode = (
    raw.EXPO_PUBLIC_PAYMENT_MODE ||
    raw.VITE_PAYMENT_MODE ||
    (env === 'production' ? 'disabled' : 'simulator')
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
    errors.push(`Invalid PAYMENT_MODE "${rawPaymentMode}". Allowed: disabled, simulator, test, live.`);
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
  if (env === 'production' && paymentMode === 'simulator') {
    errors.push('SAFETY BLOCK: "production" cannot use PAYMENT_MODE=simulator.');
  }
  if (env === 'production' && paymentMode === 'test') {
    errors.push('SAFETY BLOCK: "production" cannot use PAYMENT_MODE=test.');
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
          testingCenterAllowed: env === 'staging' || env === 'development',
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

export function getCurrentAppEnvironment(): AppEnvironment {
  const raw = resolveRawProcessEnv();
  return normalizeAppEnvironment(raw.EXPO_PUBLIC_APP_ENV || raw.VITE_APP_ENV || raw.APP_ENV) ?? 'development';
}

export function getTrimlyEnvValidation(): EnvValidationResult {
  return validateEnvironmentConfig(resolveRawProcessEnv());
}

export function isTestingAllowed(): boolean {
  return getCurrentAppEnvironment() !== 'production';
}

export function isPaymentSimulationAllowed(): boolean {
  const env = getCurrentAppEnvironment();
  return env === 'development' || env === 'staging';
}

export function isProductionEnvironment(): boolean {
  return getCurrentAppEnvironment() === 'production';
}
