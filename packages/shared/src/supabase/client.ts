import { createClient, SupabaseClient, SupportedStorage } from '@supabase/supabase-js';
import { resolveRawProcessEnv, validateEnvironmentConfig } from '../config/environment';
import { Database } from '../types/database';

export type { SupportedStorage };

export interface CreateClientOptions {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  customStorage?: SupportedStorage;
  storageKey?: string;
  persistSession?: boolean;
}

/** Resolve only public client configuration before creating a session. */
function resolveSupabaseConfig(options: CreateClientOptions): {
  url: string;
  anonKey: string;
} {
  const raw = resolveRawProcessEnv();
  const envUrl = raw.EXPO_PUBLIC_SUPABASE_URL || raw.VITE_SUPABASE_URL || raw.SUPABASE_URL;
  const envAnonKey =
    raw.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
    raw.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    raw.VITE_SUPABASE_ANON_KEY ||
    raw.VITE_SUPABASE_PUBLISHABLE_KEY ||
    raw.SUPABASE_ANON_KEY ||
    raw.SUPABASE_PUBLISHABLE_KEY;
  const url = (options.supabaseUrl || envUrl || '').trim();
  const anonKey = (options.supabaseAnonKey || envAnonKey || '').trim();

  if (!url) {
    throw new Error(
      'Missing Supabase URL environment variable. Set EXPO_PUBLIC_SUPABASE_URL (Expo mobile), VITE_SUPABASE_URL (Vite web), or SUPABASE_URL (Node) in your local .env file.'
    );
  }

  if (!anonKey) {
    throw new Error(
      'Missing Supabase anon key environment variable. Set EXPO_PUBLIC_SUPABASE_ANON_KEY (Expo mobile), VITE_SUPABASE_ANON_KEY (Vite web), or SUPABASE_ANON_KEY (Node) in your local .env file.'
    );
  }

  // Enforce cross-environment isolation when explicit env config vars are present.
  if (raw.EXPO_PUBLIC_APP_ENV || raw.VITE_APP_ENV || raw.APP_ENV) {
    const check = validateEnvironmentConfig({
      ...raw,
      EXPO_PUBLIC_SUPABASE_URL: url,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: anonKey
    });
    if (!check.valid) {
      throw new Error(
        `Trimmly Environment Guard Blocked Initialization:\n- ${check.errors.join('\n- ')}`
      );
    }
  }

  return { url, anonKey };
}

let globalClientInstance: SupabaseClient<Database> | null = null;
let defaultStorage: SupportedStorage | undefined;
let defaultStorageKey: string | undefined;

interface WebStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

const webTabIdByNamespace = new Map<string, string>();
const webTabMemoryFallback = new Map<string, string>();

function getWebSessionStorage(): WebStorageLike | null {
  try {
    const candidate = (globalThis as unknown as { sessionStorage?: WebStorageLike }).sessionStorage;
    return candidate && typeof candidate.getItem === 'function' ? candidate : null;
  } catch {
    return null;
  }
}

function getOrCreateWebTabId(namespace: string): string {
  const cached = webTabIdByNamespace.get(namespace);
  if (cached) return cached;

  const tabIdStorageKey = `${namespace}-tab-id`;
  const sessionStore = getWebSessionStorage();
  try {
    const existing = sessionStore?.getItem(tabIdStorageKey);
    if (existing) {
      webTabIdByNamespace.set(namespace, existing);
      return existing;
    }
  } catch {
    // Ignore storage read restrictions
  }

  const randomCrypto = (globalThis as unknown as { crypto?: { randomUUID?: () => string } }).crypto;
  const generated =
    typeof randomCrypto?.randomUUID === 'function'
      ? randomCrypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  try {
    sessionStore?.setItem(tabIdStorageKey, generated);
  } catch {
    // Ignore storage write restrictions
  }

  webTabIdByNamespace.set(namespace, generated);
  return generated;
}

/**
 * Creates a browser-tab-isolated storage adapter backed by sessionStorage (with an
 * in-memory fallback) and a unique per-tab storageKey so opening multiple browser tabs
 * never shares or overwrites auth sessions across tabs via localStorage or BroadcastChannel.
 */
export function createWebTabStorage(namespace: string): {
  storage: SupportedStorage;
  storageKey: string;
} {
  const tabId = getOrCreateWebTabId(namespace);
  const storage: SupportedStorage = {
    async getItem(key: string): Promise<string | null> {
      try {
        const sessionStore = getWebSessionStorage();
        if (sessionStore) {
          return sessionStore.getItem(key);
        }
      } catch {
        // Fallback to per-tab in-memory storage
      }
      return webTabMemoryFallback.get(key) ?? null;
    },
    async setItem(key: string, value: string): Promise<void> {
      try {
        const sessionStore = getWebSessionStorage();
        if (sessionStore) {
          sessionStore.setItem(key, value);
          return;
        }
      } catch {
        // Fallback to per-tab in-memory storage
      }
      webTabMemoryFallback.set(key, value);
    },
    async removeItem(key: string): Promise<void> {
      webTabMemoryFallback.delete(key);
      try {
        const sessionStore = getWebSessionStorage();
        sessionStore?.removeItem(key);
      } catch {
        // Ignore
      }
    }
  };

  return {
    storage,
    storageKey: `${namespace}-auth-${tabId}`
  };
}

/**
 * Configures the singleton Supabase client for a specific app namespace.
 * On web, isolates auth per browser tab using sessionStorage + a per-tab storageKey;
 * on native, uses the supplied persistent storage adapter (if any) and app-scoped storageKey.
 */
export function configureAppSupabaseClient(
  namespace: string,
  nativeStorage?: SupportedStorage
): void {
  const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';
  if (isBrowser) {
    const { storage, storageKey } = createWebTabStorage(namespace);
    configureSupabaseStorage(storage, storageKey);
    return;
  }
  configureSupabaseStorage(nativeStorage, `${namespace}-auth`);
}

/**
 * Registers a persistent storage adapter (and optional auth storage key) for the
 * shared singleton Supabase client. Must be called before the first getSupabaseClient()
 * call (e.g. at app startup). If a singleton client was already created with a
 * different storage adapter or key, it is reset so the next getSupabaseClient() call
 * uses the updated configuration.
 */
export function hasActiveSupabaseClient(): boolean {
  return globalClientInstance !== null;
}

/**
 * Stops auto-refresh on the active singleton client and detaches it without
 * signing out or deleting persisted storage. Used by the root dev launcher when
 * switching between Customer, Staff, Owner, and Admin apps.
 */
export function teardownActiveSupabaseClient(): void {
  if (!globalClientInstance) {
    return;
  }
  const previous = globalClientInstance;
  globalClientInstance = null;
  try {
    previous.auth.stopAutoRefresh();
  } catch {
    // Ignore teardown errors when switching apps
  }
}

export function configureSupabaseStorage(
  storage: SupportedStorage | undefined,
  storageKey?: string
): void {
  const normalizedKey = storageKey?.trim() || undefined;
  if (defaultStorage === storage && defaultStorageKey === normalizedKey) {
    return;
  }
  defaultStorage = storage;
  defaultStorageKey = normalizedKey;
  teardownActiveSupabaseClient();
}

/**
 * Creates or retrieves a singleton typed Supabase client
 */
export function getSupabaseClient(options: CreateClientOptions = {}): SupabaseClient<Database> {
  const { url, anonKey } = resolveSupabaseConfig(options);

  if (globalClientInstance && !options.customStorage && !options.storageKey) {
    return globalClientInstance;
  }

  const storage = options.customStorage ?? defaultStorage;
  const storageKey = options.storageKey?.trim() || defaultStorageKey;

  const client = createClient<Database>(url, anonKey, {
    auth: {
      storage,
      ...(storageKey ? { storageKey } : {}),
      autoRefreshToken: true,
      persistSession: options.persistSession ?? true,
      detectSessionInUrl: typeof window !== 'undefined' && typeof document !== 'undefined'
    },
    realtime: {
      params: {
        eventsPerSecond: 10
      }
    }
  });

  if (!options.customStorage && !options.storageKey) {
    globalClientInstance = client;
  }

  return client;
}

/**
 * Creates an isolated client for provisioning accounts or completing an OAuth exchange
 * without altering or signing out the caller's active session.
 */
export function createIsolatedAuthClient(
  options: CreateClientOptions & { flowType?: 'pkce' } = {}
): SupabaseClient<Database> {
  const { url, anonKey } = resolveSupabaseConfig(options);
  return createClient<Database>(url, anonKey, {
    auth: {
      flowType: options.flowType ?? 'implicit',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });
}

/**
 * Shared typed RPC invoker across all Trimmly apps so newly added SQL functions
 * execute cleanly without duplicating client type assertions.
 */
export async function callSupabaseRpc<TData = unknown>(
  fnName: string,
  args?: Record<string, unknown>
): Promise<{ data: TData | null; error: unknown }> {
  const client = getSupabaseClient() as unknown as {
    rpc: (
      fn: string,
      params?: Record<string, unknown>
    ) => Promise<{ data: TData | null; error: unknown }>;
  };
  return client.rpc(fnName, args);
}
