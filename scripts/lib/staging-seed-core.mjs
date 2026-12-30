/**
 * Pure core helpers for Trimmly Staging Synthetic Seeding & Safety Validation.
 * Contains zero network side effects and never prints credentials or secrets.
 */
import crypto from 'node:crypto';

export const KNOWN_PRODUCTION_REF = 'wdmnmkhtavqgfgcnxpdd';
export const KNOWN_STAGING_REF = 'xqkpasezsdcjezwojpbc';
export const STAGING_HOSTNAME = `${KNOWN_STAGING_REF}.supabase.co`;
export const STAGING_EMAIL_DOMAIN = 'staging.trimly.test';
export const DEFAULT_BATCH_ID = 'TRIMLY-STAGE-BATCH-001';
export const BATCH_ID_PATTERN = /^[A-Z0-9_-]{3,64}$/;

export const CANONICAL_ADMIN_SCOPES = [
  'super_admin',
  'operations_admin',
  'finance_admin',
  'support_admin',
  'account_admin',
  'analytics_admin'
];

export const CITIES = [
  { name: 'Erode', district: 'Erode', state: 'Tamil Nadu', lat: 11.341, lng: 77.7172 },
  { name: 'Kodumudi', district: 'Erode', state: 'Tamil Nadu', lat: 11.0785, lng: 77.8825 },
  { name: 'Coimbatore', district: 'Coimbatore', state: 'Tamil Nadu', lat: 11.0168, lng: 76.9558 },
  { name: 'Salem', district: 'Salem', state: 'Tamil Nadu', lat: 11.6643, lng: 78.146 },
  { name: 'Tiruppur', district: 'Tiruppur', state: 'Tamil Nadu', lat: 11.1085, lng: 77.3411 },
  { name: 'Chennai', district: 'Chennai', state: 'Tamil Nadu', lat: 13.0827, lng: 80.2707 },
  { name: 'Madurai', district: 'Madurai', state: 'Tamil Nadu', lat: 9.9252, lng: 78.1198 },
  { name: 'Karur', district: 'Karur', state: 'Tamil Nadu', lat: 10.9601, lng: 78.0766 }
];

export const TARGET_COUNTS = {
  salons: 20,
  customers: 50,
  owners: 20,
  staff: 60,
  admins: 6,
  services: 100,
  appointments: 120,
  queueEntries: 150,
  reviews: 60,
  walletCredits: 50,
  holidays: 20,
  attendanceRecords: 60
};

const MALE_FIRST_NAMES = [
  'Arjun', 'Karthik', 'Surya', 'Vikram', 'Pradeep', 'Manikandan', 'Senthil', 'Ramesh',
  'Dinesh', 'Naveen', 'Balaji', 'Harish', 'Vignesh', 'Sathish', 'Ganesh', 'Ashok',
  'Saravanan', 'Muthu', 'Elango', 'Tamilarasan', 'Deepak', 'Kishore', 'Gokul', 'Siva',
  'Praveen', 'Aravind', 'Sridhar', 'Bharath', 'Mahesh', 'Logesh'
];

const FEMALE_FIRST_NAMES = [
  'Ananya', 'Divya', 'Priya', 'Kavya', 'Meenakshi', 'Nandhini', 'Revathi', 'Keerthana',
  'Aishwarya', 'Pavithra', 'Janani', 'Deepika', 'Sandhya', 'Lakshmi', 'Shruthi', 'Swathi',
  'Gayathri', 'Bhavani', 'Sowmya', 'Harini', 'Vaishnavi', 'Kanimozhi', 'Monika', 'Abirami',
  'Vidhya', 'Sangeetha', 'Lavanya', 'Subashini', 'Kalyani', 'Ramya'
];

const LAST_NAMES = [
  'Subramanian', 'Natarajan', 'Krishnan', 'Murugan', 'Sundaram', 'Raghavan', 'Selvam',
  'Chandran', 'Velusamy', 'Palaniappan', 'Balasubramanian', 'Thangavel', 'Sengottaiyan',
  'Palanisamy', 'Shanmugam', 'Govindaraj', 'Marimuthu', 'Arumugam', 'Nagarajan', 'Venkatesh'
];

const SALON_TEMPLATES = [
  { prefix: 'Kaveri Grooming Studio', type: 'men', street: 'Perundurai Road' },
  { prefix: 'Kongu Classic Barbers', type: 'men', street: 'Brough Road' },
  { prefix: 'Marutham Unisex Salon', type: 'unisex', street: 'Evn Road' },
  { prefix: 'Cauvery Aura Beauty Lounge', type: 'women', street: 'Temple Street' },
  { prefix: 'Vellalar Heritage Cuts', type: 'men', street: 'Karur Main Road' },
  { prefix: 'Kodumudi Silk & Glow Studio', type: 'women', street: 'Station Road' },
  { prefix: 'Noyyal Fade Lounge', type: 'men', street: 'Avinashi Road' },
  { prefix: 'Siruvani Bridal & Hair Studio', type: 'women', street: 'RS Puram DB Road' },
  { prefix: 'Coimbatore Luxe Unisex Spa', type: 'unisex', street: 'Race Course Road' },
  { prefix: 'Shevaroy Style Bar', type: 'men', street: 'Omalur Main Road' },
  { prefix: 'Yercaud Breeze Unisex Salon', type: 'unisex', street: 'Five Roads Junction' },
  { prefix: 'Salem Radiance Beauty Parlour', type: 'women', street: 'Fairlands Avenue' },
  { prefix: 'Bannari Threads Grooming', type: 'men', street: 'Kumaran Road' },
  { prefix: 'Tiruppur Crown Family Salon', type: 'unisex', street: 'PN Road' },
  { prefix: 'Marina Velvet Hair Studio', type: 'unisex', street: 'Anna Nagar 2nd Ave' },
  { prefix: 'Mylapore Royal Grooming', type: 'men', street: 'Luz Church Road' },
  { prefix: 'Vaigai Heritage Cuts & Spa', type: 'unisex', street: 'KK Nagar Main Road' },
  { prefix: 'Meenakshi Bridal Lounge', type: 'women', street: 'Simmakkal Street' },
  { prefix: 'Amaravathi Prime Barbers', type: 'men', street: 'Covai Road' },
  { prefix: 'Karur Velvet Unisex Salon', type: 'unisex', street: 'Jawahar Bazaar' }
];

const SERVICE_CATALOG = {
  men: [
    { name: 'Classic Scissor Haircut', category: 'Men Haircut & Styling', audience: 'men', price: 180, minutes: 25 },
    { name: 'Skin Fade & Line-Up', category: 'Men Haircut & Styling', audience: 'men', price: 260, minutes: 35 },
    { name: 'Beard Trim & Hot Towel Shave', category: 'Beard & Shave', audience: 'men', price: 150, minutes: 20 },
    { name: 'Cooling Oil Head Massage', category: 'Men Hair Care', audience: 'men', price: 220, minutes: 25 },
    { name: 'Charcoal De-Tan Facial', category: 'Men Skin Care', audience: 'men', price: 450, minutes: 40 }
  ],
  women: [
    { name: 'Layer Haircut & Blow Dry', category: 'Women Haircut & Styling', audience: 'women', price: 450, minutes: 45 },
    { name: 'Keratin Hair Spa Treatment', category: 'Women Hair Care', audience: 'women', price: 850, minutes: 60 },
    { name: 'Eyebrow & Upper Lip Threading', category: 'Beauty & Threading', audience: 'women', price: 120, minutes: 15 },
    { name: 'Gold Radiance Facial', category: 'Beauty & Threading', audience: 'women', price: 690, minutes: 50 },
    { name: 'Classic Manicure & Pedicure', category: 'Nail Care', audience: 'women', price: 580, minutes: 50 }
  ],
  unisex: [
    { name: 'Signature Haircut & Wash', category: 'Common & Unisex Services', audience: 'all', price: 280, minutes: 30 },
    { name: 'Executive Beard Styling', category: 'Beard & Shave', audience: 'men', price: 180, minutes: 20 },
    { name: 'Express Glow Cleanup', category: 'Common & Unisex Services', audience: 'all', price: 380, minutes: 30 },
    { name: 'Deep Nourishing Hair Spa', category: 'Common & Unisex Services', audience: 'all', price: 650, minutes: 45 },
    { name: 'Weekend Groom & Glow Combo', category: 'Groom & Men Packages', audience: 'all', price: 790, minutes: 60 }
  ]
};

const HOLIDAY_REASONS = [
  'Monthly Salon Maintenance',
  'Pongal Festival Holiday',
  'Annual Staff Retreat',
  'Deep Cleaning & Sanitization',
  'Local Temple Festival'
];

const REVIEW_COMMENTS = [
  'Very clean salon and courteous staff. Minimal wait time.',
  'Excellent haircut precision and great attention to detail.',
  'Smooth Trimmly queue check-in and on-time service!',
  'Comfortable ambiance and fair pricing for the quality.',
  'Friendly stylist listened carefully to my styling preference.'
];

const STAFF_SKILLS = [
  ['Classic Cuts', 'Skin Fade', 'Beard Styling'],
  ['Hair Spa', 'Layer Cut', 'Blow Dry'],
  ['Bridal Makeup', 'Threading', 'Facials'],
  ['Kids Cut', 'Head Massage', 'Hair Colouring']
];

const STAFF_SPECIALIZATIONS = [
  'Master Stylist',
  'Fade & Beard Specialist',
  'Hair Care & Spa Expert',
  'Bridal & Beauty Artist'
];

const ADMIN_PERSONAS = [
  { alias: 'admin.super', name: 'Kavitha Sundaram', adminScope: 'super_admin' },
  { alias: 'admin.operations', name: 'Senthil Murugan', adminScope: 'operations_admin' },
  { alias: 'admin.finance', name: 'Lakshmi Narayanan', adminScope: 'finance_admin' },
  { alias: 'admin.support', name: 'Praveen Krishnan', adminScope: 'support_admin' },
  { alias: 'admin.account', name: 'Meenakshi Selvam', adminScope: 'account_admin' },
  { alias: 'admin.analytics', name: 'Balaji Venkatraman', adminScope: 'analytics_admin' }
];

const NAMED_CUSTOMER_PERSONAS = [
  { alias: 'customer.male', name: 'Arjun Karthik', gender: 'male', note: 'Standard male customer' },
  { alias: 'customer.female', name: 'Ananya Priya', gender: 'female', note: 'Standard female customer' },
  { alias: 'customer.new', name: 'Naveen Kumar', gender: 'male', note: 'Zero history onboarding persona' },
  { alias: 'customer.wallet', name: 'Divya Bharathi', gender: 'female', note: 'Preloaded sandbox wallet balance' },
  { alias: 'customer.appointments', name: 'Vikram Senthil', gender: 'male', note: 'Upcoming and completed appointments' },
  { alias: 'customer.rewards', name: 'Keerthana Devi', gender: 'female', note: 'Reward credits eligible customer' }
];

/**
 * Deterministic UUID derived from SHA-256 hash so repeated/interrupted runs
 * never create duplicate entities.
 */
export function deterministicUuid(batchId, entityType, key) {
  const hash = crypto
    .createHash('sha256')
    .update(`trimly-staging:${batchId}:${entityType}:${key}`)
    .digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50; // version 5 style
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Decodes a JWT payload WITHOUT logging it. Returns null for non-JWT keys (e.g., sb_secret_*).
 */
export function decodeJwtPayloadSafe(token) {
  if (!token || typeof token !== 'string' || !token.startsWith('eyJ')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

/**
 * Validates target environment, exact Supabase hostname, CLI link, and optional
 * server-side service role key. Throws descriptive errors WITHOUT leaking secrets.
 */
export function validateStagingTarget(options) {
  const {
    appEnv = '',
    supabaseUrl = '',
    linkedCliRef = '',
    batchId = DEFAULT_BATCH_ID,
    requireRemoteWrite = false,
    requireServiceKey = false,
    serviceRoleKey = '',
    allowLocalSeed = false
  } = options;

  const cleanEnv = String(appEnv || '').trim().toLowerCase();
  const cleanUrl = String(supabaseUrl || '').trim();
  const cleanCli = String(linkedCliRef || '').trim();
  const cleanBatch = String(batchId || '').trim();

  if (!BATCH_ID_PATTERN.test(cleanBatch)) {
    throw new Error(`Invalid batch ID "${cleanBatch}". Use 3-64 uppercase chars (A-Z, 0-9, _, -).`);
  }

  if (cleanEnv === 'production') {
    throw new Error(
      `SAFETY BLOCK: seed-staging is strictly forbidden when APP_ENV=production (${KNOWN_PRODUCTION_REF}).`
    );
  }

  if (cleanUrl.includes(KNOWN_PRODUCTION_REF)) {
    throw new Error(
      `SAFETY BLOCK: Target URL points to PRODUCTION (${KNOWN_PRODUCTION_REF}). Aborting immediately.`
    );
  }

  if (requireRemoteWrite && cleanCli === KNOWN_PRODUCTION_REF) {
    throw new Error(
      `SAFETY BLOCK: Supabase CLI is linked to PRODUCTION (${KNOWN_PRODUCTION_REF}). Run: npx supabase link --project-ref ${KNOWN_STAGING_REF}`
    );
  }

  let parsed = null;
  if (cleanUrl) {
    try {
      parsed = new URL(cleanUrl);
    } catch {
      throw new Error(`Invalid Supabase URL format: "${cleanUrl}".`);
    }
  }

  const isExactStagingHost = Boolean(parsed && parsed.hostname === STAGING_HOSTNAME && parsed.protocol === 'https:');
  const isLocalHost = Boolean(
    parsed && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
  );

  if (requireRemoteWrite || requireServiceKey) {
    if (!parsed) {
      throw new Error(`Missing SUPABASE_URL. Expected https://${STAGING_HOSTNAME}`);
    }
    if (!isExactStagingHost && !(allowLocalSeed && isLocalHost)) {
      throw new Error(
        `SAFETY BLOCK: Hostname "${parsed.hostname}" is not authorized. Expected exact staging host "${STAGING_HOSTNAME}".`
      );
    }
  } else if (parsed && !isExactStagingHost && !isLocalHost) {
    throw new Error(
      `SAFETY BLOCK: Unexpected Supabase hostname "${parsed.hostname}". Expected "${STAGING_HOSTNAME}".`
    );
  }

  if (requireServiceKey) {
    const key = String(serviceRoleKey || '').trim();
    if (!key || /ENTER_|PLACEHOLDER/i.test(key)) {
      throw new Error(
        'Missing staging server credential. Pass STAGING_SERVICE_ROLE_KEY in your local PowerShell session (never put it in client .env files).'
      );
    }
    if (/^sb_publishable_/i.test(key)) {
      throw new Error(
        'Invalid credential type: received a publishable client key (sb_publishable_*). Server-side seeding requires STAGING_SERVICE_ROLE_KEY.'
      );
    }
    const jwtPayload = decodeJwtPayloadSafe(key);
    if (jwtPayload) {
      if (jwtPayload.role && jwtPayload.role !== 'service_role') {
        throw new Error(
          `Invalid JWT role "${jwtPayload.role}". Expected "service_role" credential for staging seeding.`
        );
      }
      if (jwtPayload.ref === KNOWN_PRODUCTION_REF) {
        throw new Error(
          `SAFETY BLOCK: Supplied service key belongs to PRODUCTION (${KNOWN_PRODUCTION_REF})! Aborting.`
        );
      }
      if (isExactStagingHost && jwtPayload.ref && jwtPayload.ref !== KNOWN_STAGING_REF) {
        throw new Error(
          `SAFETY BLOCK: Supplied service key ref "${jwtPayload.ref}" does not match STAGING (${KNOWN_STAGING_REF}).`
        );
      }
    } else if (!/^sb_secret_/i.test(key)) {
      throw new Error(
        'Invalid STAGING_SERVICE_ROLE_KEY format. Expected a staging sb_secret_* key or service_role JWT.'
      );
    }
  }

  return {
    env: cleanEnv || 'staging',
    url: cleanUrl || `https://${STAGING_HOSTNAME}`,
    hostname: parsed ? parsed.hostname : STAGING_HOSTNAME,
    isExactStagingHost,
    isLocalHost,
    linkedCliRef: cleanCli || 'none',
    batchId: cleanBatch
  };
}

/**
 * Strictly verifies that an existing Supabase Auth account belongs to the exact
 * expected synthetic staging batch BEFORE allowing any password/metadata update.
 * Never permits overwriting an account based only on matching email address.
 */
export function verifyExistingStagingAccountOwnership({
  existingUser,
  expectedUser,
  manifestUserIds,
  batchId,
  stagingProjectRef = KNOWN_STAGING_REF
}) {
  if (!existingUser || !existingUser.id) {
    return { ok: false, reason: 'Existing auth user record missing ID.' };
  }
  if (stagingProjectRef !== KNOWN_STAGING_REF) {
    return { ok: false, reason: `Staging project ref mismatch (${stagingProjectRef}).` };
  }
  const actualEmail = String(existingUser.email || '').trim().toLowerCase();
  const expectedEmail = String(expectedUser.email || '').trim().toLowerCase();
  if (!actualEmail.endsWith(`@${STAGING_EMAIL_DOMAIN}`)) {
    return {
      ok: false,
      reason: `Refusing to modify non-staging account "${actualEmail}".`
    };
  }
  if (actualEmail !== expectedEmail) {
    return {
      ok: false,
      reason: `Email mismatch for existing user ${existingUser.id}: expected ${expectedEmail}.`
    };
  }
  if (existingUser.id !== expectedUser.id) {
    return {
      ok: false,
      reason: `UUID mismatch for ${actualEmail}: existing=${existingUser.id}, expected deterministic=${expectedUser.id}. Refusing password overwrite.`
    };
  }
  const meta = existingUser.user_metadata || {};
  if (meta.trimly_synthetic !== true || meta.trimly_batch_id !== batchId) {
    return {
      ok: false,
      reason: `Account ${actualEmail} (${existingUser.id}) lacks matching batch metadata (batch=${batchId}). Refusing password overwrite.`
    };
  }
  if (!(manifestUserIds instanceof Set) || !manifestUserIds.has(existingUser.id)) {
    return {
      ok: false,
      reason: `Account ${actualEmail} (${existingUser.id}) is not registered in server-managed manifest for batch ${batchId}. Refusing password overwrite.`
    };
  }
  return { ok: true };
}

/**
 * Classifies Supabase Auth API errors during cleanup strictly.
 * Returns 'not_found' ONLY when the Auth API definitively confirms the user does not exist.
 * All network, permission, timeout, rate-limit, server, and unknown errors return
 * non-deleted outcomes so failed IDs remain preserved in the manifest for retry.
 */
export function classifyAuthDeleteOutcome(err) {
  if (!err) return { kind: 'ok', countsAsDeleted: true, retryable: false, message: '' };

  const status = Number(err.status ?? err.statusCode ?? 0);
  const code = String(err.code || '').toLowerCase();
  const name = String(err.name || '').toLowerCase();
  const msg = String(err.message || err || '').trim();
  const lower = msg.toLowerCase();

  // Check transient / transport / authz failures FIRST so they are never mistaken for 404
  if (
    status === 401 ||
    status === 403 ||
    code === 'unauthorized' ||
    code === 'forbidden' ||
    /invalid api key|unauthorized|forbidden|permission denied|not allowed/i.test(lower)
  ) {
    return { kind: 'permission_error', countsAsDeleted: false, retryable: false, message: msg || 'Permission denied' };
  }
  if (
    status === 429 ||
    code === 'over_request_rate_limit' ||
    /rate limit|too many requests/i.test(lower)
  ) {
    return { kind: 'rate_limited', countsAsDeleted: false, retryable: true, message: msg || 'Rate limited' };
  }
  if (
    status === 408 ||
    status === 504 ||
    name === 'aborterror' ||
    /timeout|timed out|etimedout|deadline exceeded/i.test(lower)
  ) {
    return { kind: 'timeout', countsAsDeleted: false, retryable: true, message: msg || 'Request timed out' };
  }
  if (
    status >= 500 ||
    /internal server error|bad gateway|service unavailable/i.test(lower)
  ) {
    return { kind: 'server_error', countsAsDeleted: false, retryable: true, message: msg || 'Auth server error' };
  }
  if (
    /fetch failed|econnreset|econnrefused|enotfound|network|socket hang up|offline/i.test(lower)
  ) {
    return { kind: 'network_error', countsAsDeleted: false, retryable: true, message: msg || 'Network failure' };
  }
  if (
    status === 404 ||
    code === 'user_not_found' ||
    /\buser not found\b/i.test(lower)
  ) {
    return { kind: 'not_found', countsAsDeleted: true, retryable: false, message: msg || 'User confirmed missing' };
  }
  return { kind: 'unknown_error', countsAsDeleted: false, retryable: true, message: msg || 'Unknown Auth error' };
}

/**
 * Generates an explicit strong password for a synthetic staging test account.
 */
export function generateSyntheticPassword() {
  return `Tr!${crypto.randomBytes(10).toString('base64url')}9a`;
}

/**
 * Returns local YYYY-MM-DD shifted by deltaDays from referenceDate (UTC normalized).
 */
function addDaysIsoDate(baseDate, deltaDays) {
  const d = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate() + deltaDays));
  return d.toISOString().slice(0, 10);
}

/**
 * Formats an ISO UTC timestamp anchored at IST (+05:30) wall time.
 */
function istTimestamp(dateStr, hour, minute = 0) {
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return new Date(`${dateStr}T${hh}:${mm}:00+05:30`).toISOString();
}

/**
 * Builds the complete, deterministic, constraint-safe synthetic dataset for Trimmly staging.
 * Guarantees:
 * - Exact target counts across all 12 entity types
 * - 8 Tamil Nadu cities
 * - 6 canonical admin roles (never defaulting unknown roles to super_admin)
 * - customer.new has zero appointments, queue entries, reviews, or credit grants
 * - zero overlapping appointments per stylist
 * - zero appointments scheduled on a salon's holiday
 * - at most 1 active (waiting/in_service) queue entry per customer
 * - 60 shop_reviews referencing 60 distinct completed queue_id values and 60 distinct (customer_id, shop_id) pairs
 * - 60 checked-out staff_attendance_sessions (zero active-shift conflicts)
 */
export function buildSyntheticStagingDataset(batchId = DEFAULT_BATCH_ID, referenceDate = new Date('2026-12-23T06:00:00Z')) {
  const tag = `[TRIMLY-TEST][BATCH:${batchId}]`;
  const uid = (type, key) => deterministicUuid(batchId, type, key);

  // 1. Admins (6 canonical roles)
  const admins = ADMIN_PERSONAS.map(p => {
    if (!CANONICAL_ADMIN_SCOPES.includes(p.adminScope)) {
      throw new Error(`Invalid admin role scope in seed spec: ${p.adminScope}`);
    }
    return {
      id: uid('user', p.alias),
      email: `${p.alias}@${STAGING_EMAIL_DOMAIN}`,
      full_name: p.name,
      phone: `+91900000${String(1000 + ADMIN_PERSONAS.indexOf(p)).padStart(4, '0')}`,
      role: 'admin',
      admin_scope: p.adminScope,
      gender: ADMIN_PERSONAS.indexOf(p) % 2 === 0 ? 'female' : 'male',
      alias: p.alias
    };
  });

  // 2. Salon Owners (20 owners, 1 primary salon each)
  const owners = Array.from({ length: TARGET_COUNTS.owners }, (_, i) => {
    const alias = i === 0 ? 'owner.primary' : i === 1 ? 'owner.multi' : `owner.${String(i + 1).padStart(2, '0')}`;
    const isFemale = SALON_TEMPLATES[i].type === 'women';
    const first = isFemale ? FEMALE_FIRST_NAMES[i % FEMALE_FIRST_NAMES.length] : MALE_FIRST_NAMES[i % MALE_FIRST_NAMES.length];
    const last = LAST_NAMES[i % LAST_NAMES.length];
    return {
      id: uid('user', alias),
      email: `${alias}@${STAGING_EMAIL_DOMAIN}`,
      full_name: `${first} ${last}`,
      phone: `+91900010${String(1000 + i).padStart(4, '0')}`,
      role: 'owner',
      admin_scope: null,
      gender: isFemale ? 'female' : 'male',
      alias
    };
  });

  // 3. Salons (20 across all 8 TN cities: 3 each for first 4, 2 each for last 4)
  const citySlots = [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7];
  const salons = Array.from({ length: TARGET_COUNTS.salons }, (_, i) => {
    const city = CITIES[citySlots[i]];
    const tmpl = SALON_TEMPLATES[i];
    const jitterLat = ((i % 5) - 2) * 0.0045;
    const jitterLng = (((i + 2) % 5) - 2) * 0.0045;
    const weeklyHoliday = i % 7 === 0 ? [1] : i % 5 === 0 ? [2] : [];
    return {
      id: uid('shop', `salon-${String(i + 1).padStart(2, '0')}`),
      owner_id: owners[i].id,
      name: `[TRIMLY-TEST] ${tmpl.prefix} - ${city.name}`,
      address: `${12 + i * 3}, ${tmpl.street}, ${city.name}, ${city.state}`,
      city: city.name,
      district: city.district,
      phone: `+91424220${String(1000 + i).padStart(4, '0')}`,
      latitude: Number((city.lat + jitterLat).toFixed(6)),
      longitude: Number((city.lng + jitterLng).toFixed(6)),
      timezone: 'Asia/Kolkata',
      status: 'approved',
      salon_type: tmpl.type,
      salon_type_confirmed: true,
      salon_description: `${tag} Synthetic ${tmpl.type} salon in ${city.name} for staging QA.`,
      opening_time: tmpl.type === 'women' ? '10:00:00' : '09:00:00',
      closing_time: '21:00:00',
      weekly_holidays: weeklyHoliday,
      supports_live_queue: true,
      supports_appointments: true,
      supports_walkins: true,
      number_of_chairs: 3,
      number_of_stylists: 3,
      private_room_available: tmpl.type !== 'men',
      accepts_cash: true,
      accepts_upi: true,
      advance_booking_days: 14,
      slot_interval_minutes: 30,
      min_prep_minutes: 15,
      cancellation_window_minutes: 60,
      arrival_grace_minutes: 15,
      emergency_closed: false
    };
  });

  // 4. Holidays (20 — 1 upcoming per salon, >= +10 days out)
  const holidays = salons.map((salon, i) => ({
    id: uid('holiday', `salon-${String(i + 1).padStart(2, '0')}`),
    shop_id: salon.id,
    holiday_date: addDaysIsoDate(referenceDate, 10 + (i % 4)),
    reason: `${HOLIDAY_REASONS[i % HOLIDAY_REASONS.length]} ${tag}`
  }));
  const holidayMap = new Map(holidays.map(h => [h.shop_id, h.holiday_date]));

  // 5. Staff (60 — 3 per salon; staff.former has ended membership & inactive barber)
  const staff = [];
  const barbers = [];
  const shopStaff = [];
  const employmentHistory = [];
  for (let i = 0; i < TARGET_COUNTS.staff; i++) {
    const shopIdx = Math.floor(i / 3);
    const localSlot = i % 3;
    const salon = salons[shopIdx];
    const isFormer = i === 1;
    const alias = i === 0 ? 'staff.active' : i === 1 ? 'staff.former' : `staff.${String(i + 1).padStart(2, '0')}`;
    const isFemale = salon.salon_type === 'women' || (salon.salon_type === 'unisex' && localSlot === 1);
    const first = isFemale ? FEMALE_FIRST_NAMES[(i + 5) % FEMALE_FIRST_NAMES.length] : MALE_FIRST_NAMES[(i + 3) % MALE_FIRST_NAMES.length];
    const last = LAST_NAMES[(i + 7) % LAST_NAMES.length];
    const fullName = `${first} ${last}`;
    const userId = uid('user', alias);
    const barberId = uid('barber', alias);
    const professionalCode = `TR-ST-${900001 + i}`;
    const profId = uid('professional_profile', alias);

    staff.push({
      id: userId,
      email: `${alias}@${STAGING_EMAIL_DOMAIN}`,
      full_name: fullName,
      phone: `+91900020${String(1000 + i).padStart(4, '0')}`,
      role: 'staff',
      admin_scope: null,
      gender: isFemale ? 'female' : 'male',
      alias,
      shop_id: salon.id,
      is_former: isFormer,
      professional_id: profId,
      professional_code: professionalCode,
      headline: STAFF_SPECIALIZATIONS[i % STAFF_SPECIALIZATIONS.length],
      skills: STAFF_SKILLS[i % STAFF_SKILLS.length]
    });

    barbers.push({
      id: barberId,
      shop_id: salon.id,
      user_id: userId,
      name: fullName,
      display_name: fullName,
      gender: isFemale ? 'female' : 'male',
      specialization: STAFF_SPECIALIZATIONS[i % STAFF_SPECIALIZATIONS.length],
      years_experience: 2 + (i % 9),
      bio: `${tag} Staging stylist profile (${STAFF_SPECIALIZATIONS[i % STAFF_SPECIALIZATIONS.length]}).`,
      shift_start: salon.opening_time,
      shift_end: salon.closing_time,
      is_active: !isFormer
    });

    // Only active staff hold live shop_staff membership; staff.former keeps ended history
    if (!isFormer) {
      shopStaff.push({
        id: uid('shop_staff', alias),
        shop_id: salon.id,
        user_id: userId,
        role: localSlot === 0 ? 'senior_stylist' : 'barber'
      });
    }

    employmentHistory.push({
      id: uid('employment_history', alias),
      professional_id: profId,
      user_id: userId,
      shop_id: salon.id,
      barber_id: barberId,
      role: localSlot === 0 ? 'senior_stylist' : 'barber',
      joined_at: new Date(referenceDate.getTime() - (120 + i * 2) * 86400000).toISOString(),
      left_at: isFormer ? new Date(referenceDate.getTime() - 14 * 86400000).toISOString() : null,
      status: isFormer ? 'ended' : 'active',
      verification_source: 'shop_staff',
      verified_completed_services: isFormer ? 18 : 10 + (i % 25),
      unique_customers_served: isFormer ? 12 : 8 + (i % 15),
      repeat_customer_ratio: Number((30 + (i % 45)).toFixed(2)),
      rating_during_employment: Number((4.1 + (i % 9) * 0.1).toFixed(2))
    });
  }

  // 6. Customers (50 — index 2 is customer.new with zero history)
  const customers = Array.from({ length: TARGET_COUNTS.customers }, (_, i) => {
    if (i < NAMED_CUSTOMER_PERSONAS.length) {
      const p = NAMED_CUSTOMER_PERSONAS[i];
      return {
        id: uid('user', p.alias),
        email: `${p.alias}@${STAGING_EMAIL_DOMAIN}`,
        full_name: p.name,
        phone: `+91900030${String(1000 + i).padStart(4, '0')}`,
        role: 'customer',
        admin_scope: null,
        gender: p.gender,
        alias: p.alias,
        is_new_persona: p.alias === 'customer.new'
      };
    }
    const alias = `customer.${String(i + 1).padStart(2, '0')}`;
    const isFemale = i % 2 === 1;
    const first = isFemale ? FEMALE_FIRST_NAMES[i % FEMALE_FIRST_NAMES.length] : MALE_FIRST_NAMES[i % MALE_FIRST_NAMES.length];
    const last = LAST_NAMES[(i + 3) % LAST_NAMES.length];
    return {
      id: uid('user', alias),
      email: `${alias}@${STAGING_EMAIL_DOMAIN}`,
      full_name: `${first} ${last}`,
      phone: `+91900030${String(1000 + i).padStart(4, '0')}`,
      role: 'customer',
      admin_scope: null,
      gender: isFemale ? 'female' : 'male',
      alias,
      is_new_persona: false
    };
  });

  const activeCustomers = customers.filter(c => !c.is_new_persona);

  // 7. Services (100 — 5 per salon)
  const services = [];
  const salonServices = salons.map(() => []);
  salons.forEach((salon, shopIdx) => {
    const defs = SERVICE_CATALOG[salon.salon_type] || SERVICE_CATALOG.unisex;
    defs.forEach((def, svcIdx) => {
      const svc = {
        id: uid('service', `s${shopIdx + 1}-svc${svcIdx + 1}`),
        shop_id: salon.id,
        name: def.name,
        category: def.category,
        service_audience: def.audience,
        service_description: `${tag} ${def.name} at ${salon.name}.`,
        price: def.price,
        avg_minutes: def.minutes,
        discount_paise: 0,
        is_active: true,
        supports_live_queue: true,
        supports_appointments: true,
        is_package: svcIdx === 4 && salon.salon_type === 'unisex',
        display_order: (svcIdx + 1) * 10
      };
      services.push(svc);
      salonServices[shopIdx].push(svc);
    });
  });

  // Helper: skip weekly holidays & explicit salon holiday date
  function safeWorkingDate(salon, startOffsetDays, stepDir) {
    let offset = startOffsetDays;
    const hDate = holidayMap.get(salon.id);
    for (let guard = 0; guard < 15; guard++) {
      const d = addDaysIsoDate(referenceDate, offset);
      const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
      if (d !== hDate && !salon.weekly_holidays.includes(dow)) {
        return d;
      }
      offset += stepDir;
    }
    return addDaysIsoDate(referenceDate, startOffsetDays);
  }

  // 8. Appointments (120 — 6 per salon, 2 per stylist with distinct non-overlapping slots)
  const appointments = [];
  const apptStatuses = ['completed', 'completed', 'confirmed', 'checked_in', 'cancelled', 'no_show'];
  const barberHours = [10, 11, 13, 14, 16, 17];
  salons.forEach((salon, shopIdx) => {
    const shopBarbers = barbers.slice(shopIdx * 3, shopIdx * 3 + 3);
    for (let k = 0; k < 6; k++) {
      const barber = shopBarbers[k % 3];
      const svc = salonServices[shopIdx][k % 5];
      const status = apptStatuses[k];
      const dayOffset = status === 'completed' || status === 'cancelled' || status === 'no_show'
        ? -(2 + shopIdx % 8 + Math.floor(k / 3) * 3)
        : 1 + (shopIdx % 5) + Math.floor(k / 3) * 2;
      const dateStr = safeWorkingDate(salon, dayOffset, dayOffset < 0 ? -1 : 1);
      const startHour = barberHours[k];
      const startIso = istTimestamp(dateStr, startHour, 0);
      const endIso = new Date(new Date(startIso).getTime() + svc.avg_minutes * 60000).toISOString();
      const customer = activeCustomers[(shopIdx * 6 + k) % activeCustomers.length];

      appointments.push({
        id: uid('appointment', `s${shopIdx + 1}-a${k + 1}`),
        customer_id: customer.id,
        shop_id: salon.id,
        selected_stylist_id: barber.id,
        preferred_stylist_gender: barber.gender === 'female' ? 'female' : 'male',
        appointment_date: dateStr,
        appointment_start: startIso,
        appointment_end: endIso,
        total_duration_minutes: svc.avg_minutes,
        total_service_amount_paise: Math.round(svc.price * 100),
        convenience_fee_paise: 0,
        appointment_status: status,
        payment_status: 'not_required',
        customer_notes: `${tag} Scheduled ${svc.name} appointment`
      });
    }
  });

  // 9. Queue Entries (150: 100 completed, 20 cancelled, 10 no_show, 12 waiting, 8 in_service)
  // At most 1 active (waiting/in_service) ticket per customer.
  const queueEntries = [];
  const shopQueueCounters = new Map();
  const activeUsedCustomers = new Set();

  for (let q = 0; q < TARGET_COUNTS.queueEntries; q++) {
    const shopIdx = q % TARGET_COUNTS.salons;
    const salon = salons[shopIdx];
    const shopBarbers = barbers.slice(shopIdx * 3, shopIdx * 3 + 3);
    const barber = shopBarbers[Math.floor(q / TARGET_COUNTS.salons) % 3];
    const svc = salonServices[shopIdx][q % 5];

    let status;
    if (q < 100) status = 'completed';
    else if (q < 120) status = 'cancelled';
    else if (q < 130) status = 'no_show';
    else if (q < 142) status = 'waiting';
    else status = 'in_service';

    const isActive = status === 'waiting' || status === 'in_service';
    let customer;
    if (isActive) {
      // Distinct active customer per active ticket (uq_active_customer_queue)
      customer = activeCustomers.find(c => !activeUsedCustomers.has(c.id));
      activeUsedCustomers.add(customer.id);
    } else {
      // Spread completed visits across all 49 active customers x 20 salons for 60+ distinct (customer, shop) pairs
      const custIdx = (q * 7 + Math.floor(q / 20) * 3) % activeCustomers.length;
      customer = activeCustomers[custIdx];
    }

    const qDate = isActive
      ? addDaysIsoDate(referenceDate, 0)
      : addDaysIsoDate(referenceDate, -(1 + (q % 28)));
    const qKey = `${salon.id}:${qDate}`;
    const qNum = (shopQueueCounters.get(qKey) || 0) + 1;
    shopQueueCounters.set(qKey, qNum);

    const createdIso = istTimestamp(qDate, 10 + (qNum % 8), (qNum * 7) % 50);
    const createdMs = new Date(createdIso).getTime();

    queueEntries.push({
      id: uid('queue_entry', `q-${String(q + 1).padStart(3, '0')}`),
      shop_id: salon.id,
      customer_id: customer.id,
      barber_id: barber.id,
      service_id: svc.id,
      queue_number: qNum,
      queue_date: qDate,
      status,
      checked_in_at: status === 'completed' || status === 'in_service' ? new Date(createdMs + 300000).toISOString() : null,
      called_at: status === 'completed' || status === 'in_service' ? new Date(createdMs + 420000).toISOString() : null,
      completed_at: status === 'completed' ? new Date(createdMs + (svc.avg_minutes + 10) * 60000).toISOString() : null,
      is_walkin: false,
      is_billable: false,
      platform_fee_inr: 0,
      total_price_paise: Math.round(svc.price * 100),
      total_duration_minutes: svc.avg_minutes,
      booking_type: 'live_queue',
      customer_notes: `${tag} Queue visit #${q + 1}`,
      created_at: createdIso,
      updated_at: createdIso
    });
  }

  // 10. Reviews (60 — distinct queue_id from completed visits AND distinct (customer_id, shop_id))
  const reviews = [];
  const usedCustShopPairs = new Set();
  for (const qe of queueEntries) {
    if (reviews.length >= TARGET_COUNTS.reviews) break;
    if (qe.status !== 'completed') continue;
    const pairKey = `${qe.customer_id}:${qe.shop_id}`;
    if (usedCustShopPairs.has(pairKey)) continue;
    usedCustShopPairs.add(pairKey);
    const idx = reviews.length;
    reviews.push({
      id: uid('shop_review', `r-${String(idx + 1).padStart(2, '0')}`),
      queue_id: qe.id,
      shop_id: qe.shop_id,
      customer_id: qe.customer_id,
      rating: idx % 7 === 0 ? 3 : idx % 3 === 0 ? 4 : 5,
      comment: `${REVIEW_COMMENTS[idx % REVIEW_COMMENTS.length]} ${tag}`,
      is_verified_visit: true,
      fraud_risk: 'low',
      created_at: new Date(new Date(qe.completed_at).getTime() + 1800000).toISOString()
    });
  }

  if (reviews.length !== TARGET_COUNTS.reviews) {
    throw new Error(`Expected ${TARGET_COUNTS.reviews} unique completed reviews, generated ${reviews.length}`);
  }

  // 11. Wallet Credit Records (50 grants across 49 active customers; customer.wallet & customer.rewards get bonus, customer.new stays at 0)
  const walletCreditRecipients = [...activeCustomers];
  const rewardsCustomer = customers.find(c => c.alias === 'customer.rewards');
  walletCreditRecipients.push(rewardsCustomer); // 49 + 1 = 50 grants total

  const walletBalances = new Map();
  const walletGrants = walletCreditRecipients.map((cust, i) => {
    const isRewardBonus = i === walletCreditRecipients.length - 1;
    const sourceType = cust.alias === 'customer.rewards' || isRewardBonus ? 'promo' : i % 4 === 0 ? 'goodwill' : 'promo';
    const amountPaise = cust.alias === 'customer.wallet' ? 25000 : isRewardBonus ? 10000 : 2500 + (i % 5) * 1000;
    const walletId = uid('customer_wallet', cust.alias);
    const prevBal = walletBalances.get(cust.id) || 0;
    walletBalances.set(cust.id, prevBal + amountPaise);
    return {
      id: uid('wallet_credit_grant', `g-${String(i + 1).padStart(2, '0')}`),
      wallet_id: walletId,
      customer_id: cust.id,
      source_type: sourceType,
      source_ref_id: `${batchId}:grant:${String(i + 1).padStart(2, '0')}`,
      initial_paise: amountPaise,
      remaining_paise: amountPaise,
      expires_at: new Date(referenceDate.getTime() + 45 * 86400000).toISOString(),
      balance_before_paise: prevBal,
      balance_after_paise: prevBal + amountPaise
    };
  });

  const customerWallets = activeCustomers.map(cust => ({
    id: uid('customer_wallet', cust.alias),
    customer_id: cust.id,
    environment: 'sandbox',
    cash_paise: cust.alias === 'customer.wallet' ? 50000 : 0,
    credits_paise: walletBalances.get(cust.id) || 0,
    gift_card_paise: 0,
    frozen_paise: 0,
    status: 'active'
  }));

  const walletLedgerEntries = walletGrants.map((g, i) => ({
    id: uid('wallet_ledger', `l-${String(i + 1).padStart(2, '0')}`),
    wallet_id: g.wallet_id,
    customer_id: g.customer_id,
    entry_type: 'promo_credit',
    direction: 'credit',
    status: 'completed',
    amount_paise: g.initial_paise,
    cash_component_paise: 0,
    credits_component_paise: g.initial_paise,
    gift_card_component_paise: 0,
    balance_before_paise: g.balance_before_paise,
    balance_after_paise: g.balance_after_paise,
    idempotency_key: `${batchId}:credit:${String(i + 1).padStart(2, '0')}`,
    description: `Staging test reward credit ${tag}`,
    metadata: { batch_id: batchId, synthetic: true }
  }));

  // 12. Attendance Records (60 — 1 completed checked-out session per staff member)
  const attendanceRecords = staff.map((s, i) => {
    const dayStr = addDaysIsoDate(referenceDate, -(1 + (i % 7)));
    const checkInIso = istTimestamp(dayStr, 9, 5 + (i % 15));
    const checkOutIso = istTimestamp(dayStr, 18, 10 + (i % 20));
    return {
      id: uid('attendance', s.alias),
      shop_id: s.shop_id,
      user_id: s.id,
      professional_id: s.professional_id,
      barber_id: barbers[i].id,
      attendance_date: dayStr,
      status: 'checked_out',
      check_in_at: checkInIso,
      check_out_at: checkOutIso,
      total_break_minutes: 30,
      total_work_minutes: 515,
      late_arrival_minutes: i % 5 === 0 ? 10 : 0,
      early_departure_minutes: 0,
      overtime_minutes: 0,
      verification_method: i % 3 === 0 ? 'qr' : 'gps',
      verification_status: 'verified',
      last_distance_m: 12 + (i % 35),
      last_verified_at: checkInIso
    };
  });

  const allUsers = [...admins, ...owners, ...staff, ...customers];

  return {
    batchId,
    tag,
    counts: {
      totalAuthAccounts: allUsers.length,
      admins: admins.length,
      owners: owners.length,
      staff: staff.length,
      customers: customers.length,
      salons: salons.length,
      services: services.length,
      appointments: appointments.length,
      queueEntries: queueEntries.length,
      reviews: reviews.length,
      walletCredits: walletGrants.length,
      holidays: holidays.length,
      attendanceRecords: attendanceRecords.length
    },
    admins,
    owners,
    staff,
    customers,
    allUsers,
    salons,
    barbers,
    shopStaff,
    employmentHistory,
    services,
    holidays,
    appointments,
    queueEntries,
    reviews,
    customerWallets,
    walletGrants,
    walletLedgerEntries,
    attendanceRecords
  };
}

/**
 * Verifies internal dataset invariants before touching any database.
 */
export function verifyDatasetInvariants(ds) {
  const issues = [];
  if (ds.salons.length !== TARGET_COUNTS.salons) issues.push(`Expected 20 salons, got ${ds.salons.length}`);
  if (ds.customers.length !== TARGET_COUNTS.customers) issues.push(`Expected 50 customers, got ${ds.customers.length}`);
  if (ds.owners.length !== TARGET_COUNTS.owners) issues.push(`Expected 20 owners, got ${ds.owners.length}`);
  if (ds.staff.length !== TARGET_COUNTS.staff) issues.push(`Expected 60 staff, got ${ds.staff.length}`);
  if (ds.admins.length !== TARGET_COUNTS.admins) issues.push(`Expected 6 admins, got ${ds.admins.length}`);
  if (ds.services.length !== TARGET_COUNTS.services) issues.push(`Expected 100 services, got ${ds.services.length}`);
  if (ds.appointments.length !== TARGET_COUNTS.appointments) issues.push(`Expected 120 appointments, got ${ds.appointments.length}`);
  if (ds.queueEntries.length !== TARGET_COUNTS.queueEntries) issues.push(`Expected 150 queue entries, got ${ds.queueEntries.length}`);
  if (ds.reviews.length !== TARGET_COUNTS.reviews) issues.push(`Expected 60 reviews, got ${ds.reviews.length}`);
  if (ds.walletGrants.length !== TARGET_COUNTS.walletCredits) issues.push(`Expected 50 wallet grants, got ${ds.walletGrants.length}`);
  if (ds.holidays.length !== TARGET_COUNTS.holidays) issues.push(`Expected 20 holidays, got ${ds.holidays.length}`);
  if (ds.attendanceRecords.length !== TARGET_COUNTS.attendanceRecords) issues.push(`Expected 60 attendance records, got ${ds.attendanceRecords.length}`);

  // All 6 distinct canonical admin roles present
  const scopes = new Set(ds.admins.map(a => a.admin_scope));
  for (const s of CANONICAL_ADMIN_SCOPES) {
    if (!scopes.has(s)) issues.push(`Missing admin role scope: ${s}`);
  }

  // All 8 Tamil Nadu cities covered
  const cities = new Set(ds.salons.map(s => s.city));
  for (const c of CITIES) {
    if (!cities.has(c.name)) issues.push(`Missing city: ${c.name}`);
  }

  // Every email strictly under @staging.trimly.test
  for (const u of ds.allUsers) {
    if (!u.email.endsWith(`@${STAGING_EMAIL_DOMAIN}`)) {
      issues.push(`Non-staging email detected: ${u.email}`);
    }
  }

  // customer.new has zero history
  const newCust = ds.customers.find(c => c.alias === 'customer.new');
  if (newCust) {
    if (ds.appointments.some(a => a.customer_id === newCust.id)) issues.push('customer.new must have zero appointments');
    if (ds.queueEntries.some(q => q.customer_id === newCust.id)) issues.push('customer.new must have zero queue entries');
    if (ds.reviews.some(r => r.customer_id === newCust.id)) issues.push('customer.new must have zero reviews');
    if (ds.walletGrants.some(g => g.customer_id === newCust.id)) issues.push('customer.new must have zero wallet grants');
  }

  // Distinct active queue entries per customer
  const activeQueueCusts = new Set();
  for (const q of ds.queueEntries) {
    if (q.status === 'waiting' || q.status === 'in_service') {
      if (activeQueueCusts.has(q.customer_id)) {
        issues.push(`Duplicate active queue entry for customer ${q.customer_id}`);
      }
      activeQueueCusts.add(q.customer_id);
    }
  }

  // Distinct queue_id & (customer_id, shop_id) for reviews
  const revQueues = new Set();
  const revPairs = new Set();
  for (const r of ds.reviews) {
    if (revQueues.has(r.queue_id)) issues.push(`Duplicate review queue_id ${r.queue_id}`);
    revQueues.add(r.queue_id);
    const pk = `${r.customer_id}:${r.shop_id}`;
    if (revPairs.has(pk)) issues.push(`Duplicate review (customer, shop) pair ${pk}`);
    revPairs.add(pk);
  }

  // Zero overlapping appointments per stylist & zero holiday bookings
  const holidayByShop = new Map(ds.holidays.map(h => [h.shop_id, h.holiday_date]));
  const apptsByStylist = new Map();
  for (const a of ds.appointments) {
    if (holidayByShop.get(a.shop_id) === a.appointment_date) {
      issues.push(`Appointment ${a.id} falls on salon holiday ${a.appointment_date}`);
    }
    if (!['pending_payment', 'confirmed', 'checked_in', 'in_service'].includes(a.appointment_status)) continue;
    const list = apptsByStylist.get(a.selected_stylist_id) || [];
    const s = new Date(a.appointment_start).getTime();
    const e = new Date(a.appointment_end).getTime();
    for (const prev of list) {
      if (s < prev.e && e > prev.s) {
        issues.push(`Overlapping appointments for stylist ${a.selected_stylist_id}`);
      }
    }
    list.push({ s, e });
    apptsByStylist.set(a.selected_stylist_id, list);
  }

  return { ok: issues.length === 0, issues };
}
