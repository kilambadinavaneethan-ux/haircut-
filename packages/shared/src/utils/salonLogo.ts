// ============================================================================
// Centralized Salon Media Configuration (Logo <= 10 KB + Cover <= 50 KB)
// Combined active storage per salon: max 60,000 bytes (60 KB).
// ============================================================================

export type SalonImageType = 'logo' | 'cover';
export type SalonLogoStatus = 'none' | 'pending' | 'approved' | 'rejected';
export type SalonImageStatus = SalonLogoStatus;

export const SALON_LOGO_MAX_ORIGINAL_BYTES = 10 * 1024 * 1024; // 10 MB
export const SALON_LOGO_MAX_UPLOAD_BYTES = 10_000;
export const SALON_LOGO_MAX_DIMENSION = 256;
export const SALON_LOGO_RESOLUTION_SEQUENCE = [256, 224, 192, 160, 128, 96] as const;
export const SALON_LOGO_QUALITY_SEQUENCE = [0.85, 0.75, 0.65, 0.55, 0.45, 0.35] as const;

export const SALON_COVER_MAX_ORIGINAL_BYTES = 15 * 1024 * 1024; // 15 MB
export const SALON_COVER_MAX_UPLOAD_BYTES = 50_000;
export const SALON_COVER_MAX_WIDTH = 960;
export const SALON_COVER_MAX_HEIGHT = 540;
export const SALON_COVER_RESOLUTION_SEQUENCE: ReadonlyArray<{ width: number; height: number }> = [
  { width: 960, height: 540 },
  { width: 896, height: 504 },
  { width: 800, height: 450 },
  { width: 704, height: 396 },
  { width: 640, height: 360 },
  { width: 576, height: 324 },
  { width: 512, height: 288 },
  { width: 480, height: 270 }
] as const;
export const SALON_COVER_QUALITY_SEQUENCE = [
  0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5, 0.45, 0.4
] as const;

export const SALON_COMBINED_MAX_ACTIVE_BYTES =
  SALON_LOGO_MAX_UPLOAD_BYTES + SALON_COVER_MAX_UPLOAD_BYTES; // 60,000 bytes

export const SALON_LOGO_ALLOWED_MIME_TYPES = [
  'image/webp',
  'image/jpeg',
  'image/png'
] as const;

export const SALON_INPUT_MIME_TYPES = [
  'image/webp',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/heic',
  'image/heif'
] as const;

export const SALON_IMAGE_BUCKETS = {
  logo: 'salon-logos',
  cover: 'salon-covers'
} as const;

export const SALON_LOGO_REJECTION_REASONS = [
  'Inappropriate content',
  'Unclear image',
  'Incorrect business logo',
  'Misleading information',
  'Copyright complaint',
  'Other'
] as const;

export const SALON_COVER_REJECTION_REASONS = [
  'Incorrect salon photograph',
  'Unrelated image',
  'Low-quality photograph',
  'Blurred photograph',
  'Misleading photograph',
  'Inappropriate content',
  'Customer privacy concerns',
  'Unauthorized advertisement',
  'Copyright complaint',
  'Other'
] as const;

export const SALON_LOGO_COLORS = {
  background: '#381B15',
  gold: '#C9A968'
} as const;

export interface SalonImageSettings {
  id: number;
  logo_upload_enabled: boolean;
  cover_photo_upload_enabled: boolean;
  require_logo_approval: boolean;
  require_cover_photo_approval: boolean;
  max_logo_size_bytes: number;
  max_cover_size_bytes: number;
  max_original_logo_bytes: number;
  max_original_cover_bytes: number;
  max_pending_per_type: number;
  upload_cooldown_seconds: number;
  auto_cleanup_enabled: boolean;
  allow_replacement: boolean;
  storage_alert_thresholds: number[];
  updated_at?: string | null;
}

export interface SalonImageStorageStats {
  total_salons: number;
  salons_with_logo: number;
  salons_without_logo: number;
  salons_with_cover: number;
  salons_without_cover: number;
  pending_logos: number;
  pending_covers: number;
  total_logo_bytes: number;
  total_cover_bytes: number;
  pending_logo_bytes: number;
  pending_cover_bytes: number;
  total_managed_bytes: number;
  avg_logo_bytes: number;
  avg_cover_bytes: number;
  cleanup_history: Array<{
    id: string;
    bucket_name: string;
    files_removed: number;
    bytes_reclaimed: number;
    status: string;
    created_at: string;
  }>;
}

export const DEFAULT_SALON_IMAGE_SETTINGS: SalonImageSettings = {
  id: 1,
  logo_upload_enabled: true,
  cover_photo_upload_enabled: true,
  require_logo_approval: true,
  require_cover_photo_approval: true,
  max_logo_size_bytes: SALON_LOGO_MAX_UPLOAD_BYTES,
  max_cover_size_bytes: SALON_COVER_MAX_UPLOAD_BYTES,
  max_original_logo_bytes: SALON_LOGO_MAX_ORIGINAL_BYTES,
  max_original_cover_bytes: SALON_COVER_MAX_ORIGINAL_BYTES,
  max_pending_per_type: 1,
  upload_cooldown_seconds: 30,
  auto_cleanup_enabled: true,
  allow_replacement: true,
  storage_alert_thresholds: [50, 75, 90, 95]
};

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

export function getApprovedSalonLogoUrl(
  shop:
    | {
        logo_url?: string | null;
        logo_path?: string | null;
        logo_status?: SalonLogoStatus | string | null;
      }
    | null
    | undefined
): string | null {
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

export function getApprovedSalonCoverUrl(
  shop:
    | {
        cover_photo_url?: string | null;
        cover_photo_path?: string | null;
        cover_photo_status?: SalonImageStatus | string | null;
      }
    | null
    | undefined
): string | null {
  if (!shop) return null;
  if (shop.cover_photo_status === 'none' || shop.cover_photo_status === 'rejected') {
    return shop.cover_photo_path ? (shop.cover_photo_url ?? null) : null;
  }
  if (shop.cover_photo_status === 'pending' && !shop.cover_photo_path) {
    return null;
  }
  return shop.cover_photo_url || null;
}

export type SalonMediaFallbackMode = 'both' | 'logo_only' | 'cover_only' | 'none';

export function resolveSalonMediaDisplay(
  shop:
    | {
        logo_url?: string | null;
        logo_path?: string | null;
        logo_status?: SalonImageStatus | string | null;
        cover_photo_url?: string | null;
        cover_photo_path?: string | null;
        cover_photo_status?: SalonImageStatus | string | null;
      }
    | null
    | undefined,
  options?: { logoFailed?: boolean; coverFailed?: boolean }
): {
  mode: SalonMediaFallbackMode;
  logoUrl: string | null;
  coverUrl: string | null;
  showOverlappingLogo: boolean;
} {
  const logoUrl = options?.logoFailed ? null : getApprovedSalonLogoUrl(shop);
  const coverUrl = options?.coverFailed ? null : getApprovedSalonCoverUrl(shop);

  if (logoUrl && coverUrl) {
    return { mode: 'both', logoUrl, coverUrl, showOverlappingLogo: true };
  }
  if (logoUrl && !coverUrl) {
    // Case 2: Only logo is approved -> center logo in cover area; avoid displaying it twice!
    return { mode: 'logo_only', logoUrl, coverUrl: null, showOverlappingLogo: false };
  }
  if (!logoUrl && coverUrl) {
    // Case 3: Only cover photo is approved -> show cover photo + overlapping initials fallback
    return { mode: 'cover_only', logoUrl: null, coverUrl, showOverlappingLogo: true };
  }
  return { mode: 'none', logoUrl: null, coverUrl: null, showOverlappingLogo: false };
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

export function buildSalonCoverStoragePath(
  shopId: string,
  ext: 'webp' | 'jpg' | 'png' = 'webp',
  versionMs: number = Date.now()
): string {
  return buildSalonLogoStoragePath(shopId, ext, versionMs);
}

export function formatImageBytes(bytes?: number | null): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateOriginalSalonImageSelection(params: {
  imageType: SalonImageType;
  fileSize?: number | null;
  mimeType?: string | null;
  maxOriginalBytes?: number;
}): { valid: true } | { valid: false; reason: string } {
  const maxBytes =
    params.maxOriginalBytes ??
    (params.imageType === 'logo' ? SALON_LOGO_MAX_ORIGINAL_BYTES : SALON_COVER_MAX_ORIGINAL_BYTES);
  const maxMb = Math.round(maxBytes / (1024 * 1024));

  if (typeof params.fileSize === 'number' && params.fileSize > maxBytes) {
    return {
      valid: false,
      reason: `Selected image exceeds the ${maxMb} MB maximum limit. Please choose a smaller image.`
    };
  }
  if (params.mimeType) {
    const lower = params.mimeType.toLowerCase();
    const supported =
      lower.startsWith('image/webp') ||
      lower.startsWith('image/jpeg') ||
      lower.startsWith('image/jpg') ||
      lower.startsWith('image/png') ||
      lower.startsWith('image/heic') ||
      lower.startsWith('image/heif') ||
      lower === 'image';
    if (!supported) {
      return {
        valid: false,
        reason: 'Unsupported image format. Please select a WebP, JPEG, PNG, HEIC, or HEIF image.'
      };
    }
  }
  return { valid: true };
}

export function validateOriginalLogoSelection(params: {
  fileSize?: number | null;
  mimeType?: string | null;
}): { valid: true } | { valid: false; reason: string } {
  return validateOriginalSalonImageSelection({ imageType: 'logo', ...params });
}

export function validateCompressedSalonLogo(params: {
  sizeBytes: number;
  width: number;
  height: number;
  mimeType: string;
}): { valid: true } | { valid: false; reason: string } {
  if (
    !Number.isFinite(params.sizeBytes) ||
    params.sizeBytes <= 0 ||
    params.sizeBytes > SALON_LOGO_MAX_UPLOAD_BYTES
  ) {
    return {
      valid: false,
      reason: 'Unable to optimize this image. Please choose another clear photograph.'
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
  if (
    !SALON_LOGO_ALLOWED_MIME_TYPES.includes(
      params.mimeType as (typeof SALON_LOGO_ALLOWED_MIME_TYPES)[number]
    )
  ) {
    return {
      valid: false,
      reason: 'Unsupported compressed logo format.'
    };
  }
  return { valid: true };
}

export function validateCompressedSalonCover(params: {
  sizeBytes: number;
  width: number;
  height: number;
  mimeType: string;
}): { valid: true } | { valid: false; reason: string } {
  if (
    !Number.isFinite(params.sizeBytes) ||
    params.sizeBytes <= 0 ||
    params.sizeBytes > SALON_COVER_MAX_UPLOAD_BYTES
  ) {
    return {
      valid: false,
      reason: 'Unable to optimize this image. Please choose another clear photograph.'
    };
  }
  if (
    params.width <= 0 ||
    params.height <= 0 ||
    params.width > SALON_COVER_MAX_WIDTH ||
    params.height > SALON_COVER_MAX_HEIGHT
  ) {
    return {
      valid: false,
      reason: `Shop cover dimensions must be at most ${SALON_COVER_MAX_WIDTH}x${SALON_COVER_MAX_HEIGHT} pixels.`
    };
  }
  if (
    !SALON_LOGO_ALLOWED_MIME_TYPES.includes(
      params.mimeType as (typeof SALON_LOGO_ALLOWED_MIME_TYPES)[number]
    )
  ) {
    return {
      valid: false,
      reason: 'Unsupported compressed cover photo format.'
    };
  }
  return { valid: true };
}
