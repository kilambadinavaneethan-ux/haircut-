import { BRAND_NAME, PLANNED_URLS } from '../../../packages/shared/src/constants/brand';
import type { LegalBusinessDetails } from '../../../packages/shared/src/utils/compliance';

// Only reviewed, intentionally public fields belong in this build-time configuration.
type Env = Record<string, string | undefined>;
export function publicConfig(e: Env) {
  const stage = e.VITE_APP_ENV || 'development';
  if (!['development', 'staging', 'production'].includes(stage))
    throw Error('Unknown website environment');
  const preview =
    !!e.CF_PAGES &&
    (!e.WEBSITE_PRODUCTION_BRANCH || e.CF_PAGES_BRANCH !== e.WEBSITE_PRODUCTION_BRANCH);
  if (preview && stage === 'production') throw Error('Configure a separate preview environment');
  const url = e.VITE_SUPABASE_URL || '';
  const expected =
    stage === 'production'
      ? 'https://wdmnmkhtavqgfgcnxpdd.supabase.co'
      : stage === 'staging'
        ? 'https://xqkpasezsdcjezwojpbc.supabase.co'
        : 'http://127.0.0.1:54321';
  if (url && url !== expected) throw Error('Website API origin does not match environment');
  const key = e.VITE_SUPABASE_PUBLISHABLE_KEY || '';
  if (key && !/^sb_publishable_[\w-]+$/.test(key))
    throw Error('Only a Supabase publishable key is accepted');
  const enabled = e.VITE_ENABLE_ENQUIRIES === 'true';
  const siteKey = e.VITE_TURNSTILE_SITE_KEY || '';
  if (enabled && (!url || !siteKey || !key))
    throw Error('Enquiries require Turnstile and a configured public privacy policy source');
  const business: Partial<LegalBusinessDetails> = { brandName: BRAND_NAME };
  if (e.VITE_BUSINESS_VERIFIED === 'true') {
    Object.assign(business, {
      legalEntityName: e.VITE_LEGAL_NAME,
      supportEmail: e.VITE_SUPPORT_EMAIL,
      supportPhone: e.VITE_BUSINESS_PHONE,
      businessAddress: e.VITE_REGISTERED_ADDRESS,
      grievanceOfficerName: e.VITE_GRIEVANCE_OFFICER,
      grievanceOfficerEmail: e.VITE_GRIEVANCE_EMAIL,
      grievanceOfficerPhone: e.VITE_GRIEVANCE_PHONE,
      registrationDetails: e.VITE_REGISTRATION
    });
  }
  function storeLink(value: string | undefined, host: string) {
    if (!value) return '';
    const link = new URL(value);
    if (
      link.origin !== 'https://' + host ||
      link.username ||
      link.password ||
      link.pathname === '/'
    )
      throw Error('Invalid store address');
    return link.href;
  }
  // The main Pages deployment and owner.trimmly.in share the production project.
  const productionPages =
    stage === 'production' &&
    e.CF_PAGES === '1' &&
    e.CF_PAGES_BRANCH === 'main' &&
    e.WEBSITE_PRODUCTION_BRANCH === 'main' &&
    url === expected &&
    !!key;
  const showOwnerLogin = e.VITE_OWNER_LOGIN_VERIFIED ?? String(productionPages);
  return {
    stage,
    url,
    key,
    enabled,
    siteKey,
    business,
    indexed: stage === 'production' && !preview && e.VITE_ENABLE_PUBLIC_INDEXING === 'true',
    owner: showOwnerLogin === 'true' && stage === 'production' ? PLANNED_URLS.owner : '',
    android: storeLink(e.VITE_PLAY_STORE_URL, 'play.google.com'),
    ios: storeLink(e.VITE_APP_STORE_URL, 'apps.apple.com')
  };
}
declare global {
  const __SITE__: ReturnType<typeof publicConfig>;
}
