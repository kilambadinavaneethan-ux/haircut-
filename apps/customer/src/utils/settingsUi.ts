import appManifest from '../../app.json';
import type { DistanceUnit, NearbyRadiusOption } from '../services/customerSettingsService';

export type SettingsRouteKey =
  'main' | 'privacy' | 'legal' | 'notifications' | 'preferences' | 'support' | 'about' | 'account';

export interface CustomerAppVersionInfo {
  name: string;
  version: string;
  versionCode: number;
  label: string;
}

export const SETTINGS_ROUTE_TITLES: Record<SettingsRouteKey, string> = {
  main: 'Profile',
  privacy: 'Privacy',
  legal: 'Privacy & Legal',
  notifications: 'Notifications',
  preferences: 'App Preferences',
  support: 'Help & Support',
  about: 'About Trimmly',
  account: 'Account Management'
};

const SETTINGS_ROUTE_TITLES_TA: Record<SettingsRouteKey, string> = {
  main: 'சுயவிவரம்',
  privacy: 'தனியுரிமை',
  legal: 'தனியுரிமை & சட்டம்',
  notifications: 'அறிவிப்புகள்',
  preferences: 'பயன்பாட்டு விருப்பங்கள்',
  support: 'உதவி & ஆதரவு',
  about: 'டிரிம்லி பற்றி',
  account: 'கணக்கு மேலாண்மை'
};

export function getSettingsRouteTitle(
  route: SettingsRouteKey,
  language: 'en' | 'ta' = 'en'
): string {
  return language === 'ta' ? SETTINGS_ROUTE_TITLES_TA[route] : SETTINGS_ROUTE_TITLES[route];
}

export function resolveSettingsBackAction(
  currentRoute: SettingsRouteKey
): { action: 'navigate_subpage'; nextRoute: 'main' } | { action: 'exit_settings' } {
  if (currentRoute !== 'main') {
    return { action: 'navigate_subpage', nextRoute: 'main' };
  }
  return { action: 'exit_settings' };
}

export function getCustomerAppVersionInfo(): CustomerAppVersionInfo {
  const version = appManifest?.expo?.version || '1.0.0';
  const versionCode = appManifest?.expo?.android?.versionCode ?? 1;
  const name = appManifest?.expo?.name || 'Trimmly';
  return {
    name,
    version,
    versionCode,
    label: `v${version} (Build ${versionCode})`
  };
}

export function formatRadiusOptionLabel(radiusKm: NearbyRadiusOption, unit: DistanceUnit): string {
  if (unit === 'mi') {
    const miles = (radiusKm * 0.621371).toFixed(1).replace(/\.0$/, '');
    return `${miles} mi`;
  }
  return `${radiusKm} km`;
}
