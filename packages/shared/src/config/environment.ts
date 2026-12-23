/**
 * Centralized Typed Environment Configuration & Safety Guards for Trimly.
 *
 * Single codebase supporting two isolated environments:
 * - development (local dev / Expo Go / debugging against wdmnmkhtavqgfgcnxpdd or local Supabase)
 * - production  (public Google Play release / real salons & payments against hoalmucoxcnvoplhfdcr)
 *
 * Never silently falls back to production. Fails closed on missing, obsolete, or mismatched config.
 */

export type AppEnvironment = 'development' | 'production';
export type PaymentMode = 'disabled' | 'simulator' | 'test' | 'live';
export type TrimlyAppKey = 'customer' | 'staff' | 'owner' | 'admin' | 'owner-web' | 'admin-web' | 'launcher';

export interface TrimlyEnvConfig {
  env: AppEnvironment;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseProjectRef: string | null;
  apiBaseUrl: string;
  paymentMode: PaymentMode;
  productionProjectRef: string;
  appVersion: string;
  debugEnabled: boolean;
  devToolsEnabled: boolean;
  launcherAllowed: boolean;
  monitoringIntervalMinutes: number;
  environmentBadgeLabel: 'DEV' | null;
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
  EXPO_PUBLIC_APP_VERSION?: string;
  VITE_APP_VERSION?: string;
  RAZORPAY_KEY_ID?: string;
  EXPO_PUBLIC_RAZORPAY_KEY_ID?: string;
  VITE_RAZORPAY_KEY_ID?: string;
  NODE_ENV?: string;
}

const VALID_ENVS: readonly AppEnvironment[] = ['development', 'production'];

export const KNOWN_DEV_PROJECT_REF = 'wdmnmkhtavqgfgcnxpdd';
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
  if (value === 'prod' || value === 'production') return 'production';
  // Explicitly reject obsolete staging/stage/beta values (never silently map to production or dev)
  return null;
}

export function getMonitoringIntervalMinutes(env: AppEnvironment): number {
  return env === 'development' ? 30 : 5;
}

export function getEnvironmentBadgeMeta(
  env: AppEnvironment
): { label: 'DEV' | null; color: string | null } {
  if (env === 'development') return { label: 'DEV', color: '#D97706' };
  return { label: null, color: null };
}

/**
 * Produces an isolated storage namespace per environment AND application so sessions,
 * caches, notification tokens, and preferences never collide between Development and Production.
 */
export function getStorageNamespace(appKey: TrimlyAppKey, env?: AppEnvironment): string {
  const resolved = env ?? getCurrentAppEnvironment();
  const shortEnv = resolved === 'development' ? 'dev' : 'production';
  return `trimly-${shortEnv}-${appKey}`;
}

export function getAppDisplayName(
  appKey: Exclude<TrimlyAppKey, 'launcher' | 'owner-web' | 'admin-web'>,
  env: AppEnvironment
): string {
  const base =
    appKey === 'customer'
      ? 'Trimly'
      : appKey === 'owner'
        ? 'Trimly Owner'
        : appKey === 'staff'
          ? 'Trimly Staff'
          : 'Trimly Admin';
  return env === 'development' ? `${base} Dev` : base;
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
  return env === 'development' ? `${prodId}.dev` : prodId;
}

export function getAppScheme(
  appKey: Exclude<TrimlyAppKey, 'launcher' | 'owner-web' | 'admin-web'>,
  env: AppEnvironment
): string {
  const prodScheme = `quickcut-${appKey}`;
  return env === 'development' ? `${prodScheme}-dev` : prodScheme;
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
 * Rejects obsolete staging values loudly and never silently switches to production.
 */
export function validateEnvironmentConfig(raw: RawEnvInput): EnvValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const explicitRaw = raw.EXPO_PUBLIC_APP_ENV || raw.VITE_APP_ENV || raw.APP_ENV;
  const parsedEnv = normalizeAppEnvironment(explicitRaw);
  const env: AppEnvironment = parsedEnv ?? 'development';

  if (explicitRaw && !parsedEnv) {
    errors.push(
      `Invalid or obsolete APP_ENV "${explicitRaw}". Allowed values: ${VALID_ENVS.join(', ')}.`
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

  // Cross-environment isolation guards (fail closed)
  if (env === 'development' && projectRef === productionProjectRef) {
    errors.push(
      `SAFETY BLOCK: "development" cannot connect to the production Supabase project (${productionProjectRef}).`
    );
  }
  if (env === 'production' && projectRef === KNOWN_DEV_PROJECT_REF) {
    errors.push(
      `SAFETY BLOCK: "production" cannot connect to the development Supabase project (${KNOWN_DEV_PROJECT_REF}).`
    );
  }
  if (env === 'production' && projectRef === 'local') {
    errors.push('SAFETY BLOCK: "production" cannot use a localhost Supabase URL.');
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
    errors.push(`Invalid PAYMENT_MODE "${rawPaymentMode}". Allowed: disabled, simulator, test, live.`);
  }

  const razorpayKeyId = (
    raw.EXPO_PUBLIC_RAZORPAY_KEY_ID ||
    raw.VITE_RAZORPAY_KEY_ID ||
    raw.RAZORPAY_KEY_ID ||
    ''
  ).trim();

  if (env === 'development' && paymentMode === 'live') {
    errors.push('SAFETY BLOCK: "development" cannot use PAYMENT_MODE=live.');
  }
  if (env === 'development' && razorpayKeyId.startsWith('rzp_live_')) {
    errors.push('SAFETY BLOCK: "development" cannot include a live Razorpay key (rzp_live_*).');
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
          appVersion: (raw.EXPO_PUBLIC_APP_VERSION || raw.VITE_APP_VERSION || '1.0.0').trim(),
          debugEnabled: env === 'development',
          devToolsEnabled: env === 'development',
          launcherAllowed: env === 'development',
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

export function isProductionEnvironment(): boolean {
  return getCurrentAppEnvironment() === 'production';
}
