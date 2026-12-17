export const SALON_LOGO_MAX_ORIGINAL_BYTES = 5 * 1024 * 1024;
export const SALON_LOGO_MAX_UPLOAD_BYTES = 10_000;
export const SALON_LOGO_MAX_DIMENSION = 256;
export const SALON_LOGO_RESOLUTION_SEQUENCE = [256, 224, 192, 160, 128, 96] as const;
export const SALON_LOGO_QUALITY_SEQUENCE = [0.8, 0.65, 0.5, 0.35, 0.25] as const;
export const SALON_LOGO_ALLOWED_MIME_TYPES = [
  'image/webp',
  'image/jpeg',
  'image/png'
] as const;

export type SalonLogoStatus = 'none' | 'pending' | 'approved' | 'rejected';

export const SALON_LOGO_REJECTION_REASONS = [
  'Inappropriate content',
  'Unclear image',
  'Incorrect business logo',
  'Misleading information',
  'Copyright complaint',
  'Other'
] as const;

export const SALON_LOGO_COLORS = {
  background: '#381B15',
  gold: '#C9A968'
} as const;

export function extractSalonInitials(salonName?: string | null): string {
  const raw = (salonName || '').trim();
  if (!raw) return 'T';

  // Split by whitespace and strip leading/trailing punctuation while keeping Unicode (Tamil/Latin) letters
  const words = raw
    .split(/\s+/)
    .map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(w => w.length > 0 && /[\p{L}\p{N}]/u.test(w));

  if (words.length === 0) return 'T';
  if (words.length === 1) {
    const chars = Array.from(words[0]);
    return chars.slice(0, 2).join('').toUpperCase();
  }

  const first = Array.from(words[0])[0] ?? '';
  const second = Array.from(words[1])[0] ?? '';
  return `${first}${second}`.toUpperCase();
}

export function getApprovedSalonLogoUrl(shop: {
  logo_url?: string | null;
  logo_path?: string | null;
  logo_status?: SalonLogoStatus | string | null;
} | null | undefined): string | null {
  if (!shop) return null;
  // Customers & Staff must NEVER see pending or rejected logos (unless an existing approved logo_path remains active during replacement)
  if (shop.logo_status === 'none' || shop.logo_status === 'rejected') {
    return shop.logo_path ? (shop.logo_url ?? null) : null;
  }
  if (shop.logo_status === 'pending' && !shop.logo_path) {
    return null;
  }
  return shop.logo_url || null;
}

export function buildSalonLogoStoragePath(
  shopId: string,
  ext: 'webp' | 'jpg' | 'png' = 'webp',
  versionMs: number = Date.now()
): string {
  const cleanShopId = (shopId || '').trim();
  if (!cleanShopId) throw new Error('Salon ID is required.');
  return `${cleanShopId}/${Math.floor(versionMs)}.${ext}`;
}

export function validateOriginalLogoSelection(params: {
  fileSize?: number | null;
  mimeType?: string | null;
}): { valid: true } | { valid: false; reason: string } {
  if (typeof params.fileSize === 'number' && params.fileSize > SALON_LOGO_MAX_ORIGINAL_BYTES) {
    return {
      valid: false,
      reason: 'Selected image exceeds the 5 MB maximum limit. Please choose a smaller image.'
    };
  }
  if (params.mimeType) {
    const lower = params.mimeType.toLowerCase();
    const supported =
      lower.startsWith('image/webp') ||
      lower.startsWith('image/jpeg') ||
      lower.startsWith('image/jpg') ||
      lower.startsWith('image/png') ||
      lower === 'image';
    if (!supported) {
      return {
        valid: false,
        reason: 'Unsupported image format. Please select a WebP, JPEG, or PNG image.'
      };
    }
  }
  return { valid: true };
}

export function validateCompressedSalonLogo(params: {
  sizeBytes: number;
  width: number;
  height: number;
  mimeType: string;
}): { valid: true } | { valid: false; reason: string } {
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0 || params.sizeBytes > SALON_LOGO_MAX_UPLOAD_BYTES) {
    return {
      valid: false,
      reason: 'Unable to optimize this logo. Please choose a simpler image.'
    };
  }
  if (
    params.width <= 0 ||
    params.height <= 0 ||
    params.width > SALON_LOGO_MAX_DIMENSION ||
    params.height > SALON_LOGO_MAX_DIMENSION
  ) {
    return {
      valid: false,
      reason: `Logo dimensions must be at most ${SALON_LOGO_MAX_DIMENSION}x${SALON_LOGO_MAX_DIMENSION} pixels.`
    };
  }
  if (!SALON_LOGO_ALLOWED_MIME_TYPES.includes(params.mimeType as (typeof SALON_LOGO_ALLOWED_MIME_TYPES)[number])) {
    return {
      valid: false,
      reason: 'Unsupported compressed logo format.'
    };
  }
  return { valid: true };
}
