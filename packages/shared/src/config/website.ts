import { BRAND_WEBSITE, PLANNED_URLS } from '../constants/brand';
import { KNOWN_PRODUCTION_PROJECT_REF, type TrimlyEnvConfig } from './environment';

// Verified public website routes.
export const WEBSITE_LINKS = {
  home: BRAND_WEBSITE,
  about: PLANNED_URLS.about,
  help: BRAND_WEBSITE + '/help',
  contact: PLANNED_URLS.contact,
  terms: PLANNED_URLS.terms,
  privacy: PLANNED_URLS.privacy
} as const;

// Only open the live dashboards from a matching production app.
export function productionDashboardUrl(
  role: 'owner' | 'admin',
  config?: Pick<TrimlyEnvConfig, 'env' | 'supabaseProjectRef'> | null
) {
  if (
    !config ||
    config.env !== 'production' ||
    config.supabaseProjectRef !== KNOWN_PRODUCTION_PROJECT_REF
  )
    return null;
  return PLANNED_URLS[role];
}
