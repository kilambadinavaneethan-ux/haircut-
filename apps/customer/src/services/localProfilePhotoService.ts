import { Directory, File, Paths } from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import {
  buildVersionedAvatarFilename,
  getCustomerProfilePhotoRelativeDir,
  getGoogleCacheRelativePath,
  getLocalProfilePhotoStorageKey,
  PROFILE_PHOTO_JPEG_QUALITY,
  PROFILE_PHOTO_MAX_DIMENSION,
  type ProfilePhotoSourceType,
  resolveCustomerProfilePhotoPriority
} from '@quickcut/shared';
import { customerSupabaseStorage } from './supabaseStorage';

interface StoredLocalPhotoMetadata {
  relativePath: string;
  updatedAt: string;
}

export type LocalPhotoPickResult =
  | { status: 'saved'; uri: string }
  | { status: 'cancelled' }
  | { status: 'permission_denied'; permission: 'camera' | 'gallery' };

export interface ResolvedProfilePhotoState {
  uri: string | null;
  source: ProfilePhotoSourceType;
  hasCustomPhoto: boolean;
  hasGooglePhoto: boolean;
}

async function readMetadata(userId: string): Promise<StoredLocalPhotoMetadata | null> {
  const key = getLocalProfilePhotoStorageKey(userId);
  const raw = await Promise.resolve(customerSupabaseStorage.getItem(key)).catch(() => null);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredLocalPhotoMetadata>;
    if (typeof parsed.relativePath === 'string' && parsed.relativePath.length > 0) {
      return {
        relativePath: parsed.relativePath,
        updatedAt:
          typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString()
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function writeMetadata(userId: string, meta: StoredLocalPhotoMetadata | null): Promise<void> {
  const key = getLocalProfilePhotoStorageKey(userId);
  if (!meta) {
    await Promise.resolve(customerSupabaseStorage.removeItem(key)).catch(() => undefined);
    return;
  }
  await Promise.resolve(customerSupabaseStorage.setItem(key, JSON.stringify(meta)));
}

function getCustomerPhotoDirectory(userId: string): Directory {
  const relativeDir = getCustomerProfilePhotoRelativeDir(userId);
  const segments = relativeDir.split('/');
  return new Directory(Paths.document, ...segments);
}

function getGoogleCacheFile(userId: string): File {
  const segments = getGoogleCacheRelativePath(userId).split('/').filter(Boolean);
  return new File(Paths.document, ...segments);
}

export const LocalProfilePhotoService = {
  async loadProfilePhoto(userId?: string | null): Promise<string | null> {
    if (!userId || Platform.OS === 'web') return null;
    try {
      const meta = await readMetadata(userId);
      if (!meta) return null;

      const segments = meta.relativePath.split('/').filter(Boolean);
      const file = new File(Paths.document, ...segments);
      if (!file.exists || (typeof file.size === 'number' && file.size <= 0)) {
        await writeMetadata(userId, null);
        return null;
      }
      return file.uri;
    } catch {
      return null;
    }
  },

  async loadGoogleCachedPhoto(userId?: string | null): Promise<string | null> {
    if (!userId || Platform.OS === 'web') return null;
    try {
      const cacheFile = getGoogleCacheFile(userId);
      if (cacheFile.exists && cacheFile.size > 0) {
        return cacheFile.uri;
      }
      return null;
    } catch {
      return null;
    }
  },

  async syncGoogleProfilePhoto(
    userId?: string | null,
    googleAvatarUrl?: string | null
  ): Promise<string | null> {
    if (!userId || !googleAvatarUrl || Platform.OS === 'web') return null;
    try {
      const userDir = getCustomerPhotoDirectory(userId);
      userDir.create({ intermediates: true, idempotent: true });
      const cacheFile = getGoogleCacheFile(userId);
      const downloaded = await File.downloadFileAsync(googleAvatarUrl, cacheFile, {
        idempotent: true
      });
      if (downloaded.exists && downloaded.size > 0) {
        return downloaded.uri;
      }
      return null;
    } catch {
      return this.loadGoogleCachedPhoto(userId);
    }
  },

  async resolveActiveProfilePhoto(
    userId?: string | null,
    googleAvatarUrl?: string | null
  ): Promise<ResolvedProfilePhotoState> {
    if (!userId) {
      return { uri: null, source: 'initials', hasCustomPhoto: false, hasGooglePhoto: false };
    }

    const [customLocalUri, existingGoogleCachedUri] = await Promise.all([
      this.loadProfilePhoto(userId),
      this.loadGoogleCachedPhoto(userId)
    ]);

    const googleCachedUri =
      existingGoogleCachedUri ||
      (googleAvatarUrl ? await this.syncGoogleProfilePhoto(userId, googleAvatarUrl) : null);

    const resolved = resolveCustomerProfilePhotoPriority({
      customLocalUri,
      googleCachedUri,
      googleRemoteUri: googleAvatarUrl
    });

    return {
      uri: resolved.uri,
      source: resolved.source,
      hasCustomPhoto: Boolean(customLocalUri),
      hasGooglePhoto: Boolean(googleCachedUri || googleAvatarUrl)
    };
  },

  async pickAndSaveProfilePhoto(
    userId: string,
    source: 'camera' | 'gallery'
  ): Promise<LocalPhotoPickResult> {
    if (Platform.OS === 'web') {
      throw new Error('Local device photo storage is supported on Android and iOS mobile apps.');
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

    const pickerOptions: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
      exif: false
    };

    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(pickerOptions)
        : await ImagePicker.launchImageLibraryAsync(pickerOptions);

    if (result.canceled || !result.assets?.[0]?.uri) {
      return { status: 'cancelled' };
    }

    const asset = result.assets[0];

    const manipulated = await manipulateAsync(
      asset.uri,
      [{ resize: { width: PROFILE_PHOTO_MAX_DIMENSION, height: PROFILE_PHOTO_MAX_DIMENSION } }],
      {
        compress: PROFILE_PHOTO_JPEG_QUALITY,
        format: SaveFormat.JPEG
      }
    );

    const userDir = getCustomerPhotoDirectory(userId);
    userDir.create({ intermediates: true, idempotent: true });

    const filename = buildVersionedAvatarFilename();
    const destFile = new File(userDir, filename);
    const sourceFile = new File(manipulated.uri);

    if (!sourceFile.exists) {
      throw new Error('Processed photo could not be read from temporary storage.');
    }

    try {
      sourceFile.copy(destFile);
    } catch {
      const bytes = await sourceFile.bytes();
      destFile.create({ overwrite: true });
      destFile.write(bytes);
    }

    let verifiedFile = new File(userDir, filename);
    if (!verifiedFile.exists || (typeof verifiedFile.size === 'number' && verifiedFile.size <= 0)) {
      const bytes = await sourceFile.bytes();
      destFile.create({ overwrite: true });
      destFile.write(bytes);
      verifiedFile = new File(userDir, filename);
    }

    if (!verifiedFile.exists) {
      throw new Error('Failed to save profile photo to private device storage.');
    }

    const previousMeta = await readMetadata(userId);
    const relativePath = `${getCustomerProfilePhotoRelativeDir(userId)}/${filename}`;
    await writeMetadata(userId, {
      relativePath,
      updatedAt: new Date().toISOString()
    });

    if (previousMeta && previousMeta.relativePath !== relativePath) {
      try {
        const oldSegments = previousMeta.relativePath.split('/').filter(Boolean);
        const oldFile = new File(Paths.document, ...oldSegments);
        if (oldFile.exists) {
          oldFile.delete();
        }
      } catch {
        // Ignore non-fatal cleanup failure
      }
    }

    try {
      if (sourceFile.exists) sourceFile.delete();
    } catch {
      // Ignore cache cleanup failure
    }

    return { status: 'saved', uri: verifiedFile.uri };
  },

  async removeProfilePhoto(userId: string): Promise<void> {
    if (!userId) return;
    const meta = await readMetadata(userId);
    await writeMetadata(userId, null);

    if (Platform.OS === 'web') return;
    try {
      if (meta?.relativePath) {
        const segments = meta.relativePath.split('/').filter(Boolean);
        const file = new File(Paths.document, ...segments);
        if (file.exists) file.delete();
      }
      const userDir = getCustomerPhotoDirectory(userId);
      if (userDir.exists) {
        for (const item of userDir.list()) {
          if (item instanceof File && item.name.startsWith('avatar-')) {
            item.delete();
          }
        }
      }
    } catch {
      // Ignore non-fatal file deletion errors
    }
  },

  async purgeAccountPhotos(userId: string): Promise<void> {
    if (!userId) return;
    await writeMetadata(userId, null);
    if (Platform.OS === 'web') return;
    try {
      const userDir = getCustomerPhotoDirectory(userId);
      if (userDir.exists) {
        userDir.delete();
      }
    } catch {
      // Ignore non-fatal directory cleanup errors
    }
  }
};
