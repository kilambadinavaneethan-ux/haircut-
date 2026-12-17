import { File } from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import {
  getSupabaseClient,
  SALON_LOGO_MAX_UPLOAD_BYTES,
  SALON_LOGO_QUALITY_SEQUENCE,
  SALON_LOGO_RESOLUTION_SEQUENCE,
  validateCompressedSalonLogo,
  validateOriginalLogoSelection
} from '@quickcut/shared';

export interface OptimizedSalonLogoPayload {
  uri: string;
  base64: string;
  sizeBytes: number;
  width: number;
  height: number;
  mimeType: 'image/webp' | 'image/jpeg';
}

export type SalonLogoPickResult =
  | { status: 'ready'; logo: OptimizedSalonLogoPayload }
  | { status: 'cancelled' }
  | { status: 'permission_denied'; permission: 'camera' | 'gallery' };

export type SalonLogoProgressCallback = (step: string) => void;

function safeDeleteTempFile(uri?: string | null): void {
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

export async function compressImageToSalonLogo(
  sourceUri: string,
  onProgress?: SalonLogoProgressCallback
): Promise<OptimizedSalonLogoPayload> {
  onProgress?.('Optimizing logo...');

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
            const check = validateCompressedSalonLogo({
              sizeBytes,
              width: result.width || dim,
              height: result.height || dim,
              mimeType
            });
            if (check.valid) {
              return {
                uri: result.uri,
                base64: uint8ToBase64(bytes),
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
          // If WebP encoding is unsupported on this device/build, break inner loops to try JPEG fallback
          if (format === SaveFormat.WEBP) break;
        }
      }
    }
  }

  throw new Error('Unable to optimize this logo. Please choose a simpler image.');
}

export async function pickAndOptimizeSalonLogo(
  source: 'camera' | 'gallery',
  onProgress?: SalonLogoProgressCallback
): Promise<SalonLogoPickResult> {
  if (Platform.OS === 'web') {
    throw new Error('Camera and gallery logo compression is available on the mobile app.');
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

  const res =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 1,
          exif: false
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 1,
          exif: false
        });

  if (res.canceled || !res.assets?.[0]?.uri) {
    return { status: 'cancelled' };
  }

  const asset = res.assets[0];
  onProgress?.('Preparing logo...');

  const valid = validateOriginalLogoSelection({
    fileSize: asset.fileSize,
    mimeType: asset.mimeType
  });
  if (!valid.valid) {
    throw new Error(valid.reason);
  }

  const optimized = await compressImageToSalonLogo(asset.uri, onProgress);
  return { status: 'ready', logo: optimized };
}

export async function uploadOptimizedSalonLogo(
  shopId: string,
  payload: OptimizedSalonLogoPayload,
  onProgress?: SalonLogoProgressCallback
): Promise<{ pending_logo_path: string; size_bytes: number; width: number; height: number }> {
  onProgress?.('Uploading logo...');
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.functions.invoke('salon-logo', {
      body: {
        action: 'upload_pending',
        shop_id: shopId,
        base64: payload.base64
      }
    });

    if (error || (data && typeof data === 'object' && 'error' in data)) {
      const msg =
        data && typeof data === 'object' && 'error' in data
          ? String((data as { error: unknown }).error)
          : error?.message || 'Unable to upload salon logo.';
      throw new Error(msg);
    }

    onProgress?.('Submitted for approval.');
    return data as { pending_logo_path: string; size_bytes: number; width: number; height: number };
  } finally {
    safeDeleteTempFile(payload.uri);
  }
}

export async function removeSalonLogo(shopId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.functions.invoke('salon-logo', {
    body: {
      action: 'remove',
      shop_id: shopId
    }
  });
  if (error || (data && typeof data === 'object' && 'error' in data)) {
    const msg =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : error?.message || 'Unable to remove salon logo.';
    throw new Error(msg);
  }
}
