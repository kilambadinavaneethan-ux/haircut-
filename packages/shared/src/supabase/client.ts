import { createClient, SupabaseClient, SupportedStorage } from '@supabase/supabase-js';
import { Database } from '../types/database';

export type { SupportedStorage };

export interface CreateClientOptions {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  customStorage?: SupportedStorage;
  persistSession?: boolean;
}

/**
 * Resolves Supabase URL and anon key using static property lookups so Expo Metro
 * (EXPO_PUBLIC_*) and Vite (`define` on process.env.VITE_*) inline them at bundle time.
 * Fails loudly when required environment variables are missing.
 */
function resolveSupabaseConfig(options: CreateClientOptions): {
  url: string;
  anonKey: string;
} {
  const envUrl =
    typeof process !== 'undefined' && process.env
      ? process.env.EXPO_PUBLIC_SUPABASE_URL ||
        process.env.VITE_SUPABASE_URL ||
        process.env.SUPABASE_URL
      : undefined;

  const envAnonKey =
    typeof process !== 'undefined' && process.env
      ? process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
        process.env.VITE_SUPABASE_ANON_KEY ||
        process.env.SUPABASE_ANON_KEY
      : undefined;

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

  return { url, anonKey };
}

let globalClientInstance: SupabaseClient<Database> | null = null;
let defaultStorage: SupportedStorage | undefined;

/**
 * Registers a persistent storage adapter for the shared singleton Supabase client.
 * Must be called before the first getSupabaseClient() call (e.g. at mobile app startup).
 * If a singleton client was already created without storage, it is reset so the next
 * getSupabaseClient() call uses the configured persistent storage.
 */
export function configureSupabaseStorage(storage: SupportedStorage): void {
  if (defaultStorage === storage) {
    return;
  }
  defaultStorage = storage;
  if (globalClientInstance) {
    globalClientInstance = null;
  }
}

/**
 * Creates or retrieves a singleton typed Supabase client
 */
export function getSupabaseClient(options: CreateClientOptions = {}): SupabaseClient<Database> {
  const { url, anonKey } = resolveSupabaseConfig(options);

  if (globalClientInstance && !options.customStorage) {
    return globalClientInstance;
  }

  const storage = options.customStorage ?? defaultStorage;

  const client = createClient<Database>(url, anonKey, {
    auth: {
      storage,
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

  if (!options.customStorage) {
    globalClientInstance = client;
  }

  return client;
}

/**
 * Creates an isolated client specifically for provisioning new accounts
 * without altering or signing out the caller's active session.
 */
export function createIsolatedAuthClient(
  options: CreateClientOptions = {}
): SupabaseClient<Database> {
  const { url, anonKey } = resolveSupabaseConfig(options);
  return createClient<Database>(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });
}
