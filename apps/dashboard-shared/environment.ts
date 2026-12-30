import { loadEnv } from 'vite';
import { validateEnvironmentConfig } from '../../packages/shared/src/config/environment';

// Only explicitly public fields may cross from the build process into a dashboard.
export function dashboardDefines(mode: string) {
  const env = loadEnv(mode, process.cwd(), ['VITE_', 'APP_ENV']);
  checkReleaseBranch(env.VITE_APP_ENV, process.env);
  return publicDashboardConfig(mode, env, process.env.CF_PAGES === '1');
}

export function checkReleaseBranch(
  stage: string | undefined,
  build: Record<string, string | undefined>
) {
  if (build.CF_PAGES !== '1' || stage !== 'production') return;
  if (
    !build.DASHBOARD_PRODUCTION_BRANCH ||
    build.CF_PAGES_BRANCH !== build.DASHBOARD_PRODUCTION_BRANCH
  ) {
    throw new Error('Production dashboards require the configured production branch.');
  }
}

export function publicDashboardConfig(
  mode: string,
  env: Record<string, string>,
  pagesBuild: boolean
) {
  if (pagesBuild && !env.VITE_APP_ENV)
    throw new Error('Set VITE_APP_ENV explicitly for each Pages environment.');
  const appEnv =
    env.VITE_APP_ENV ||
    env.APP_ENV ||
    (mode === 'production' ? 'production' : mode === 'staging' ? 'staging' : 'development');
  const config = {
    VITE_APP_ENV: appEnv,
    VITE_SUPABASE_URL: env.VITE_SUPABASE_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY: env.VITE_SUPABASE_PUBLISHABLE_KEY,
    VITE_SUPABASE_ANON_KEY: env.VITE_SUPABASE_ANON_KEY,
    VITE_PAYMENT_MODE: env.VITE_PAYMENT_MODE,
    VITE_API_BASE_URL: env.VITE_API_BASE_URL,
    VITE_PRODUCTION_PROJECT_REF: env.VITE_PRODUCTION_PROJECT_REF,
    VITE_STAGING_PROJECT_REF: env.VITE_STAGING_PROJECT_REF
  };
  for (const key of [config.VITE_SUPABASE_PUBLISHABLE_KEY, config.VITE_SUPABASE_ANON_KEY]) {
    if (!key) continue;
    if (/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) continue;
    try {
      const payload = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8'));
      if (key.startsWith('eyJ') && payload.role === 'anon') continue;
    } catch {
      // Do not print credentials, including malformed ones.
    }
    throw new Error('Dashboard builds require a Supabase publishable key or legacy anon JWT.');
  }
  // Local compilation without credentials remains possible, but never deploy an unconfigured Pages build.
  if (
    pagesBuild ||
    config.VITE_SUPABASE_URL ||
    config.VITE_SUPABASE_PUBLISHABLE_KEY ||
    config.VITE_SUPABASE_ANON_KEY
  ) {
    const check = validateEnvironmentConfig({ ...config, APP_ENV: env.APP_ENV });
    if (!check.valid || !check.config?.supabaseProjectRef) {
      throw new Error(
        'Invalid dashboard environment. Check the public Supabase key, project, URL and payment mode.'
      );
    }
  }
  return { __TRIMMLY_DASHBOARD_ENV__: JSON.stringify(config) };
}
