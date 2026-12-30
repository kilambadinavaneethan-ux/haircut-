export const BRAND_NAME = 'Trimmly';
export const BRAND_NAME_UPPER = 'TRIMMLY';
export const BRAND_TAGLINE = 'Your style. Your time.';
export const BRAND_DOMAIN = 'trimmly.in';
export const BRAND_WEBSITE = `https://${BRAND_DOMAIN}`;

export const CUSTOMER_APP_NAME = BRAND_NAME;
export const STAFF_APP_NAME = `${BRAND_NAME} Staff`;
export const OWNER_APP_NAME = `${BRAND_NAME} Owner`;
export const ADMIN_APP_NAME = `${BRAND_NAME} Admin`;
export const APP_NAMES = {
  customer: CUSTOMER_APP_NAME,
  staff: STAFF_APP_NAME,
  owner: OWNER_APP_NAME,
  admin: ADMIN_APP_NAME
} as const;

export const WALLET_NAME = `${BRAND_NAME} Wallet`;
export const CASH_NAME = `${BRAND_NAME} Cash`;
export const CREDITS_NAME = `${BRAND_NAME} Credits`;
export const REWARDS_NAME = `${BRAND_NAME} Rewards`;
export const BUSINESS_WALLET_NAME = `${BRAND_NAME} Business Wallet`;

// Existing delivery route. Switch only after the new mailbox is verified.
export const ACTIVE_SUPPORT_EMAIL = 'support@quickcut.com';

// Planning only. Keep these out of live navigation, auth callbacks, QR and mail delivery.
export const PLANNED_URLS = {
  website: BRAND_WEBSITE,
  customer: `https://app.${BRAND_DOMAIN}`,
  owner: `https://owner.${BRAND_DOMAIN}`,
  admin: `https://admin.${BRAND_DOMAIN}`,
  booking: `https://book.${BRAND_DOMAIN}`,
  queue: `https://join.${BRAND_DOMAIN}`,
  help: `https://help.${BRAND_DOMAIN}`,
  partner: `https://partner.${BRAND_DOMAIN}`,
  staging: `https://beta.${BRAND_DOMAIN}`,
  privacy: `${BRAND_WEBSITE}/privacy-policy`,
  terms: `${BRAND_WEBSITE}/terms`,
  refund: `${BRAND_WEBSITE}/refund-policy`,
  cancellation: `${BRAND_WEBSITE}/cancellation-policy`,
  wallet: `${BRAND_WEBSITE}/wallet-policy`,
  cookies: `${BRAND_WEBSITE}/cookie-policy`,
  contact: `${BRAND_WEBSITE}/contact`,
  about: `${BRAND_WEBSITE}/about`,
  deleteAccount: `${BRAND_WEBSITE}/delete-account`
} as const;

export const PLANNED_EMAILS = {
  support: `support@${BRAND_DOMAIN}`,
  hello: `hello@${BRAND_DOMAIN}`,
  partners: `partners@${BRAND_DOMAIN}`,
  payments: `payments@${BRAND_DOMAIN}`,
  privacy: `privacy@${BRAND_DOMAIN}`,
  grievance: `grievance@${BRAND_DOMAIN}`,
  noreply: `noreply@${BRAND_DOMAIN}`
} as const;

export const BRAND = {
  name: BRAND_NAME,
  tamilName: 'டிரிம்லி',
  shortName: 'T',
  tagline: BRAND_TAGLINE,
  tamilTagline: 'உங்கள் ஸ்டைல். உங்கள் நேரம்.',
  customerApp: CUSTOMER_APP_NAME,
  customerAppTamil: 'டிரிம்லி',
  ownerApp: OWNER_APP_NAME,
  ownerAppTamil: 'டிரிம்லி உரிமையாளர்',
  staffApp: STAFF_APP_NAME,
  staffAppTamil: 'டிரிம்லி ஸ்டாஃப்',
  adminApp: ADMIN_APP_NAME,
  adminAppTamil: 'டிரிம்லி அட்மின்'
} as const;
