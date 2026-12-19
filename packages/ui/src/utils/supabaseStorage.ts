import { AppState, Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import {
  configureAppSupabaseClient,
  createWebTabStorage,
  getSupabaseClient,
  hasActiveSupabaseClient,
  type SupportedStorage
} from '@quickcut/shared';

const AUTH_STORAGE_DIR = 'quickcut-auth';
const storageByNamespace = new Map<string, SupportedStorage>();
let appStateListenerRegistered = false;

function toSafeFileName(key: string): string {
  return `${encodeURIComponent(key).replace(/[^a-zA-Z0-9._-]/g, '_')}.json`;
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

function ensureAppStateAuthRefresh(): void {
  if (appStateListenerRegistered || Platform.OS === 'web') return;
  appStateListenerRegistered = true;

  const syncRefresh = (state: string) => {
    try {
      if (!hasActiveSupabaseClient()) {
        return;
      }
      const auth = getSupabaseClient().auth;
      if (state === 'active') {
        auth.startAutoRefresh();
      } else {
        auth.stopAutoRefresh();
      }
    } catch {
      // Ignore if Supabase env is not configured yet
    }
  };

  if (AppState.currentState === 'active') {
    syncRefresh('active');
  }

  AppState.addEventListener('change', syncRefresh);
}

/**
 * Creates a persistent storage adapter for an Expo app namespace.
 * On native, stores auth tokens inside `Paths.document/quickcut-auth` via `expo-file-system`;
 * on web, isolates sessions per browser tab using `createWebTabStorage`.
 */
export function createExpoSupabaseStorage(namespace: string): SupportedStorage {
  const existing = storageByNamespace.get(namespace);
  if (existing) return existing;

  const memoryFallback = new Map<string, string>();
  const keyQueues = new Map<string, Promise<unknown>>();
  let cachedWebStorage: SupportedStorage | null = null;

  const getWebStorage = (): SupportedStorage => {
    if (!cachedWebStorage) {
      cachedWebStorage = createWebTabStorage(namespace).storage;
    }
    return cachedWebStorage;
  };

  const enqueueKeyOp = <T>(key: string, task: () => Promise<T>): Promise<T> => {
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
  };

  const adapter: SupportedStorage = {
    async getItem(key: string): Promise<string | null> {
      if (Platform.OS === 'web') {
        return getWebStorage().getItem(key);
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
        await getWebStorage().setItem(key, value);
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
        await getWebStorage().removeItem(key);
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

  storageByNamespace.set(namespace, adapter);
  return adapter;
}

/**
 * Configures the shared Supabase singleton for the given app namespace with persistent native storage
 * and automatic token refresh lifecycle handling.
 */
export function configurePersistentAppSupabaseClient(namespace: string): SupportedStorage {
  const storage = createExpoSupabaseStorage(namespace);
  configureAppSupabaseClient(namespace, storage);
  ensureAppStateAuthRefresh();
  return storage;
}
