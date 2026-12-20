import { File } from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import {
  getSupabaseClient,
  SALON_COVER_MAX_UPLOAD_BYTES,
  SALON_COVER_QUALITY_SEQUENCE,
  SALON_COVER_RESOLUTION_SEQUENCE,
  SALON_LOGO_MAX_UPLOAD_BYTES,
  SALON_LOGO_QUALITY_SEQUENCE,
  SALON_LOGO_RESOLUTION_SEQUENCE,
  type SalonImageType,
  validateCompressedSalonCover,
  validateCompressedSalonLogo,
  validateOriginalSalonImageSelection
} from '@quickcut/shared';

export interface OptimizedSalonImagePayload {
  imageType: SalonImageType;
  uri: string;
  base64: string;
  originalSizeBytes: number | null;
  sizeBytes: number;
  width: number;
  height: number;
  mimeType: 'image/webp' | 'image/jpeg';
}

// Backward-compatible alias
export type OptimizedSalonLogoPayload = OptimizedSalonImagePayload;

export type SalonImagePickResult =
  | { status: 'ready'; image: OptimizedSalonImagePayload; logo: OptimizedSalonImagePayload }
  | { status: 'cancelled' }
  | { status: 'permission_denied'; permission: 'camera' | 'gallery' };

export type SalonLogoPickResult = SalonImagePickResult;
export type SalonLogoProgressCallback = (step: string) => void;

export function safeDeleteTempFile(uri?: string | null): void {
  if (!uri || Platform.OS === 'web') return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // Ignore temporary file cleanup errors
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function readFileBytesAndSize(uri: string): Promise<{ bytes: Uint8Array; sizeBytes: number }> {
  const file = new File(uri);
  const bytes = await file.bytes();
  return { bytes, sizeBytes: bytes.length };
}

/**
 * Compresses any cropped source image to a Salon Logo (<= 10,000 B, <= 256x256, WebP preferred).
 * Always re-encodes from sourceUri to avoid generational degradation.
 */
export async function compressImageToSalonLogo(
  sourceUri: string,
  originalSizeBytes: number | null = null,
  onProgress?: SalonLogoProgressCallback
): Promise<OptimizedSalonImagePayload> {
  onProgress?.('Optimizing image...');

  const formatsToTry: Array<{ format: SaveFormat; mimeType: 'image/webp' | 'image/jpeg' }> = [
    { format: SaveFormat.WEBP, mimeType: 'image/webp' },
    { format: SaveFormat.JPEG, mimeType: 'image/jpeg' }
  ];

  for (const { format, mimeType } of formatsToTry) {
    for (const dim of SALON_LOGO_RESOLUTION_SEQUENCE) {
      for (const quality of SALON_LOGO_QUALITY_SEQUENCE) {
        let tempUri: string | null = null;
        try {
          const result = await manipulateAsync(
            sourceUri,
            [{ resize: { width: dim, height: dim } }],
            { compress: quality, format }
          );
          tempUri = result.uri;

          const { bytes, sizeBytes } = await readFileBytesAndSize(result.uri);
          if (sizeBytes > 0 && sizeBytes <= SALON_LOGO_MAX_UPLOAD_BYTES) {
            onProgress?.('Checking image quality...');
            const check = validateCompressedSalonLogo({
              sizeBytes,
              width: result.width || dim,
              height: result.height || dim,
              mimeType
            });
            if (check.valid) {
              return {
                imageType: 'logo',
                uri: result.uri,
                base64: uint8ToBase64(bytes),
                originalSizeBytes,
                sizeBytes,
                width: result.width || dim,
                height: result.height || dim,
                mimeType
              };
            }
          }
          safeDeleteTempFile(tempUri);
        } catch {
          safeDeleteTempFile(tempUri);
          // If WebP encoding is unavailable on this device/build, break inner loops to try JPEG fallback
          if (format === SaveFormat.WEBP) break;
        }
      }
    }
  }

  throw new Error('Unable to optimize this image. Please choose another clear photograph.');
}

/**
 * Compresses any 16:9 cropped source image to a Shop Cover Photo (<= 50,000 B, <= 960x540, WebP preferred).
 * Uses bounded adaptive search directly from sourceUri.
 */
export async function compressImageToSalonCover(
  sourceUri: string,
  originalSizeBytes: number | null = null,
  onProgress?: SalonLogoProgressCallback
): Promise<OptimizedSalonImagePayload> {
  onProgress?.('Optimizing image...');

  const formatsToTry: Array<{ format: SaveFormat; mimeType: 'image/webp' | 'image/jpeg' }> = [
    { format: SaveFormat.WEBP, mimeType: 'image/webp' },
    { format: SaveFormat.JPEG, mimeType: 'image/jpeg' }
  ];

  for (const { format, mimeType } of formatsToTry) {
    for (const res of SALON_COVER_RESOLUTION_SEQUENCE) {
      for (const quality of SALON_COVER_QUALITY_SEQUENCE) {
        let tempUri: string | null = null;
        try {
          const result = await manipulateAsync(
            sourceUri,
            [{ resize: { width: res.width, height: res.height } }],
            { compress: quality, format }
          );
          tempUri = result.uri;

          const { bytes, sizeBytes } = await readFileBytesAndSize(result.uri);
          if (sizeBytes > 0 && sizeBytes <= SALON_COVER_MAX_UPLOAD_BYTES) {
            onProgress?.('Checking image quality...');
            const check = validateCompressedSalonCover({
              sizeBytes,
              width: result.width || res.width,
              height: result.height || res.height,
              mimeType
            });
            if (check.valid) {
              return {
                imageType: 'cover',
                uri: result.uri,
                base64: uint8ToBase64(bytes),
                originalSizeBytes,
                sizeBytes,
                width: result.width || res.width,
                height: result.height || res.height,
                mimeType
              };
            }
          }
          safeDeleteTempFile(tempUri);
        } catch {
          safeDeleteTempFile(tempUri);
          if (format === SaveFormat.WEBP) break;
        }
      }
    }
  }

  throw new Error('Unable to optimize this image. Please choose another clear photograph.');
}

export async function pickAndOptimizeSalonImage(
  imageType: SalonImageType,
  source: 'camera' | 'gallery',
  onProgress?: SalonLogoProgressCallback
): Promise<SalonImagePickResult> {
  if (Platform.OS === 'web') {
    throw new Error('Camera and gallery image compression is available on the mobile app.');
  }

  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      return { status: 'permission_denied', permission: 'camera' };
    }
  } else {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      return { status: 'permission_denied', permission: 'gallery' };
    }
  }

  const aspect: [number, number] = imageType === 'logo' ? [1, 1] : [16, 9];
  const res =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect,
          quality: 1,
          exif: false
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect,
          quality: 1,
          exif: false
        });

  if (res.canceled || !res.assets?.[0]?.uri) {
    return { status: 'cancelled' };
  }

  const asset = res.assets[0];
  onProgress?.('Preparing image...');

  const valid = validateOriginalSalonImageSelection({
    imageType,
    fileSize: asset.fileSize,
    mimeType: asset.mimeType
  });
  if (!valid.valid) {
    throw new Error(valid.reason);
  }

  onProgress?.('Cropping image...');
  const optimized =
    imageType === 'logo'
      ? await compressImageToSalonLogo(asset.uri, asset.fileSize ?? null, onProgress)
      : await compressImageToSalonCover(asset.uri, asset.fileSize ?? null, onProgress);

  return { status: 'ready', image: optimized, logo: optimized };
}

export async function pickAndOptimizeSalonLogo(
  source: 'camera' | 'gallery',
  onProgress?: SalonLogoProgressCallback
): Promise<SalonLogoPickResult> {
  return pickAndOptimizeSalonImage('logo', source, onProgress);
}

export async function uploadOptimizedSalonImage(
  shopId: string,
  payload: OptimizedSalonImagePayload,
  onProgress?: SalonLogoProgressCallback
): Promise<{ pending_path: string; size_bytes: number; width: number; height: number }> {
  onProgress?.('Uploading image...');
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.functions.invoke('salon-logo', {
      body: {
        action: 'upload_pending',
        image_type: payload.imageType,
        shop_id: shopId,
        base64: payload.base64
      }
    });

    if (error || (data && typeof data === 'object' && 'error' in data)) {
      const msg =
        data && typeof data === 'object' && 'error' in data
          ? String((data as { error: unknown }).error)
          : error?.message || 'Unable to upload salon image.';
      throw new Error(msg);
    }

    onProgress?.('Submitted for approval.');
    return data as { pending_path: string; size_bytes: number; width: number; height: number };
  } finally {
    safeDeleteTempFile(payload.uri);
  }
}

export async function uploadOptimizedSalonLogo(
  shopId: string,
  payload: OptimizedSalonLogoPayload,
  onProgress?: SalonLogoProgressCallback
): Promise<{ pending_logo_path: string; size_bytes: number; width: number; height: number }> {
  const res = await uploadOptimizedSalonImage(shopId, { ...payload, imageType: 'logo' }, onProgress);
  return {
    pending_logo_path: res.pending_path,
    size_bytes: res.size_bytes,
    width: res.width,
    height: res.height
  };
}

export async function removeSalonImage(shopId: string, imageType: SalonImageType): Promise<void> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('salon-logo', {
    body: {
      action: 'remove',
      image_type: imageType,
      shop_id: shopId
    }
  });
  if (error || (data && typeof data === 'object' && 'error' in data)) {
    const msg =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : error?.message || 'Unable to remove salon image.';
    throw new Error(msg);
  }
}

export async function removeSalonLogo(shopId: string): Promise<void> {
  return removeSalonImage(shopId, 'logo');
}

export async function fetchOwnerImagePreviewUrl(
  shopId: string,
  imageType: SalonImageType,
  path: string
): Promise<string | null> {
  if (!shopId || !path) return null;
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('salon-logo', {
    body: {
      action: 'owner_preview_url',
      image_type: imageType,
      shop_id: shopId,
      path
    }
  });
  if (error || !data || typeof data !== 'object') return null;
  return (data as { url?: string | null }).url ?? null;
}
