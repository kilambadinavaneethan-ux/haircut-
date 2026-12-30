export const PROFILE_PHOTO_MAX_DIMENSION = 512;
export const PROFILE_PHOTO_JPEG_QUALITY = 0.8;

const UUID_OR_SAFE_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;

export function sanitizeUserIdForPhotoStorage(userId: string): string {
  const trimmed = (userId || '').trim();
  if (!trimmed || trimmed.includes('@') || !UUID_OR_SAFE_ID_RE.test(trimmed)) {
    throw new Error('A valid authenticated user ID is required for local profile photo storage.');
  }
  return trimmed;
}

export function getCustomerProfilePhotoRelativeDir(userId: string): string {
  const safeId = sanitizeUserIdForPhotoStorage(userId);
  return `profile-photos/customer/${safeId}`;
}

export function buildVersionedAvatarFilename(versionMs: number = Date.now()): string {
  const safeVersion =
    Number.isFinite(versionMs) && versionMs > 0 ? Math.floor(versionMs) : Date.now();
  return `avatar-${safeVersion}.jpg`;
}

export function getLocalProfilePhotoStorageKey(userId: string): string {
  const safeId = sanitizeUserIdForPhotoStorage(userId);
  return `trimly_local_profile_photo_${safeId}`;
}

export function extractTrimlyInitials(name?: string | null): string {
  const cleaned = (name || '')
    .trim()
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return 'T';
  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

export function isLocalOnlyProfilePhotoUri(uri?: string | null): boolean {
  if (!uri) return false;
  return uri.startsWith('file://') || uri.includes('profile-photos/');
}

export type ProfilePhotoSourceType = 'custom' | 'google' | 'initials';

export function getGoogleCacheRelativePath(userId: string): string {
  const safeId = sanitizeUserIdForPhotoStorage(userId);
  return `profile-photos/customer/${safeId}/google-cache.jpg`;
}

export function extractGoogleAvatarFromAuthUser(
  user:
    | {
        app_metadata?: Record<string, unknown> | null;
        user_metadata?: Record<string, unknown> | null;
        identities?: Array<{ provider?: string | null }> | null;
      }
    | null
    | undefined
): { isGoogleAccount: boolean; googleAvatarUrl: string | null } {
  if (!user) return { isGoogleAccount: false, googleAvatarUrl: null };
  const isGoogleProvider =
    user.app_metadata?.provider === 'google' ||
    (Array.isArray(user.identities) && user.identities.some(i => i?.provider === 'google'));

  if (!isGoogleProvider) {
    return { isGoogleAccount: false, googleAvatarUrl: null };
  }

  const rawUrl =
    (typeof user.user_metadata?.avatar_url === 'string' && user.user_metadata.avatar_url) ||
    (typeof user.user_metadata?.picture === 'string' && user.user_metadata.picture) ||
    null;

  const cleanUrl = rawUrl && rawUrl.startsWith('https://') ? rawUrl : null;
  return { isGoogleAccount: true, googleAvatarUrl: cleanUrl };
}

export function resolveCustomerProfilePhotoPriority(params: {
  customLocalUri?: string | null;
  googleCachedUri?: string | null;
  googleRemoteUri?: string | null;
}): { uri: string | null; source: ProfilePhotoSourceType } {
  if (params.customLocalUri) {
    return { uri: params.customLocalUri, source: 'custom' };
  }
  const googleUri = params.googleCachedUri || params.googleRemoteUri || null;
  if (googleUri) {
    return { uri: googleUri, source: 'google' };
  }
  return { uri: null, source: 'initials' };
}
