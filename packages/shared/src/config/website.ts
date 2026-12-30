import { BRAND_WEBSITE, PLANNED_URLS } from '../constants/brand';
import { KNOWN_STAGING_PROJECT_REF, type TrimlyEnvConfig } from './environment';

// Public routes checked separately from planned subdomains and legal documents.
export const WEBSITE_LINKS = {
  home: BRAND_WEBSITE,
  about: PLANNED_URLS.about,
  help: BRAND_WEBSITE + '/help',
  contact: PLANNED_URLS.contact
} as const;

// Both deployed dashboards currently use the staging API. Recheck before promotion.
export function stagingDashboardUrl(
  role: 'owner' | 'admin',
  config?: Pick<TrimlyEnvConfig, 'env' | 'supabaseProjectRef'> | null
) {
  if (
    !config ||
    config.env === 'production' ||
    config.supabaseProjectRef !== KNOWN_STAGING_PROJECT_REF
  )
    return null;
  return PLANNED_URLS[role];
}
