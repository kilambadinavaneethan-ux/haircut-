import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { configureSupabaseStorage, SupportedStorage } from '@quickcut/shared';

const AUTH_STORAGE_DIR = 'quickcut-auth';
const memoryFallback = new Map<string, string>();
const keyQueues = new Map<string, Promise<unknown>>();

function toSafeFileName(key: string): string {
  return `${encodeURIComponent(key).replace(/[^a-zA-Z0-9._-]/g, '_')}.json`;
}

function enqueueKeyOp<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = keyQueues.get(key) ?? Promise.resolve();
  const next = previous.then(task, task);
  const cleanup = next.then(
    () => {
      if (keyQueues.get(key) === cleanup) {
        keyQueues.delete(key);
      }
    },
    () => {
      if (keyQueues.get(key) === cleanup) {
        keyQueues.delete(key);
      }
    }
  );
  keyQueues.set(key, cleanup);
  return next;
}

function getAuthDirectory(): Directory | null {
  try {
    const dir = new Directory(Paths.document, AUTH_STORAGE_DIR);
    if (!dir.exists) {
      dir.create({ intermediates: true, idempotent: true });
    }
    return dir;
  } catch (err) {
    console.warn('[QuickCut AuthStorage] Could not access document directory:', err);
    return null;
  }
}

export const customerSupabaseStorage: SupportedStorage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      try {
        if (typeof globalThis.localStorage !== 'undefined') {
          return globalThis.localStorage.getItem(key);
        }
      } catch {
        // Fallback to memory if web storage is restricted
      }
      return memoryFallback.get(key) ?? null;
    }

    return enqueueKeyOp(key, async () => {
      try {
        const dir = getAuthDirectory();
        if (!dir) return memoryFallback.get(key) ?? null;

        const file = new File(dir, toSafeFileName(key));
        if (!file.exists) {
          return null;
        }
        return await file.text();
      } catch (err) {
        console.warn('[QuickCut AuthStorage] Failed reading auth session:', err);
        return memoryFallback.get(key) ?? null;
      }
    });
  },

  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        if (typeof globalThis.localStorage !== 'undefined') {
          globalThis.localStorage.setItem(key, value);
          return;
        }
      } catch {
        // Fallback to memory if web storage is restricted
      }
      memoryFallback.set(key, value);
      return;
    }

    await enqueueKeyOp(key, async () => {
      try {
        const dir = getAuthDirectory();
        if (!dir) {
          memoryFallback.set(key, value);
          return;
        }
        const file = new File(dir, toSafeFileName(key));
        await file.write(value);
      } catch (err) {
        console.warn('[QuickCut AuthStorage] Failed persisting auth session:', err);
        memoryFallback.set(key, value);
      }
    });
  },

  async removeItem(key: string): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        if (typeof globalThis.localStorage !== 'undefined') {
          globalThis.localStorage.removeItem(key);
        }
      } catch {
        // Ignore
      }
      memoryFallback.delete(key);
      return;
    }

    await enqueueKeyOp(key, async () => {
      memoryFallback.delete(key);
      try {
        const dir = getAuthDirectory();
        if (!dir) return;

        const file = new File(dir, toSafeFileName(key));
        if (file.exists) {
          file.delete();
        }
      } catch (err) {
        console.warn('[QuickCut AuthStorage] Failed removing auth session:', err);
      }
    });
  }
};

let storageConfigured = false;

export function ensureCustomerSupabaseStorage(): void {
  if (storageConfigured) return;
  configureSupabaseStorage(customerSupabaseStorage);
  storageConfigured = true;
}
