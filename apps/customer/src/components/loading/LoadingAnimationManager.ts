/**
 * Persistent shuffled rotation manager for Trimmly Customer App loaders.
 * - Uses per-context shuffled pools so every compatible animation plays once per cycle.
 * - Never immediately repeats the previous animation across cycle boundaries.
 * - Persists state locally using existing customerSupabaseStorage (zero network / Supabase calls).
 */
import {
  LOADING_ANIMATION_POOLS,
  type LoadingAnimationId,
  type LoadingContextKey,
  resolvePoolForContext,
  type RotationPoolKey
} from './LoadingAnimationRegistry';

export interface PoolRotationState {
  remaining: LoadingAnimationId[];
  last: LoadingAnimationId | null;
}

export interface LoadingRotationStore {
  version: 1;
  pools: Partial<Record<RotationPoolKey, PoolRotationState>>;
  lastGlobal: LoadingAnimationId | null;
}

export const LOADING_ROTATION_STORAGE_KEY = 'trimly_customer_loader_rotation_v1';

export function createEmptyRotationStore(): LoadingRotationStore {
  return {
    version: 1,
    pools: {},
    lastGlobal: null
  };
}

function shuffleArray<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Pure deterministic helper (used by both runtime manager and unit tests).
 * Picks the next animation from a pool without immediate repetition.
 */
export function pickNextAnimationFromPool(
  store: LoadingRotationStore,
  poolKey: RotationPoolKey,
  rng: () => number = Math.random
): { picked: LoadingAnimationId; nextStore: LoadingRotationStore } {
  const fullPool = LOADING_ANIMATION_POOLS[poolKey];
  const validSet = new Set<LoadingAnimationId>(fullPool);
  const current = store.pools[poolKey];
  const lastInPool = current?.last && validSet.has(current.last) ? current.last : null;
  let remaining = (current?.remaining ?? []).filter(id => validSet.has(id));

  if (remaining.length === 0) {
    remaining = shuffleArray(fullPool, rng);
    // Guarantee the first item of the new cycle does not immediately repeat the previous pick
    if (remaining.length > 1 && lastInPool && remaining[0] === lastInPool) {
      const swapIdx = 1 + Math.floor(rng() * (remaining.length - 1));
      [remaining[0], remaining[swapIdx]] = [remaining[swapIdx], remaining[0]];
    }
  }

  // Also avoid immediate repeat against lastGlobal if an alternative exists right away
  let pickIdx = 0;
  if (
    remaining.length > 1 &&
    store.lastGlobal &&
    remaining[0] === store.lastGlobal
  ) {
    const altIdx = remaining.findIndex(id => id !== store.lastGlobal);
    if (altIdx > 0) {
      pickIdx = altIdx;
    }
  }

  const picked = remaining[pickIdx];
  const nextRemaining = remaining.filter((_, i) => i !== pickIdx);

  return {
    picked,
    nextStore: {
      version: 1,
      lastGlobal: picked,
      pools: {
        ...store.pools,
        [poolKey]: {
          remaining: nextRemaining,
          last: picked
        }
      }
    }
  };
}

export function deserializeRotationStore(raw: string | null): LoadingRotationStore {
  if (!raw) return createEmptyRotationStore();
  try {
    const parsed = JSON.parse(raw) as Partial<LoadingRotationStore>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
      return createEmptyRotationStore();
    }
    return {
      version: 1,
      pools: parsed.pools && typeof parsed.pools === 'object' ? parsed.pools : {},
      lastGlobal: typeof parsed.lastGlobal === 'string' ? (parsed.lastGlobal as LoadingAnimationId) : null
    };
  } catch {
    return createEmptyRotationStore();
  }
}

type StorageAdapter = {
  getItem: (key: string) => Promise<string | null> | string | null;
  setItem: (key: string, value: string) => Promise<void> | void;
};

let memoryStore: LoadingRotationStore = createEmptyRotationStore();
let hydrated = false;
let hydratePromise: Promise<void> | null = null;
let storageRef: StorageAdapter | null = null;

function getStorageLazy(): StorageAdapter | null {
  if (storageRef) return storageRef;
  try {
    // Dynamic require keeps pure Node test imports free of Expo/RN runtime dependencies
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../../services/supabaseStorage') as {
      customerSupabaseStorage?: StorageAdapter;
    };
    if (mod?.customerSupabaseStorage) {
      storageRef = mod.customerSupabaseStorage;
      return storageRef;
    }
  } catch {
    // Fallback to in-memory only (e.g., unit test environment)
  }
  return null;
}

export async function hydrateLoadingRotationStore(): Promise<void> {
  if (hydrated) return;
  if (hydratePromise) return hydratePromise;
  const storage = getStorageLazy();
  if (!storage) {
    hydrated = true;
    return;
  }
  hydratePromise = (async () => {
    try {
      const raw = await Promise.resolve(storage.getItem(LOADING_ROTATION_STORAGE_KEY));
      const loaded = deserializeRotationStore(raw);
      // Preserve any picks already made before hydration finished
      if (memoryStore.lastGlobal === null) {
        memoryStore = loaded;
      }
    } catch {
      // Keep in-memory store
    } finally {
      hydrated = true;
      hydratePromise = null;
    }
  })();
  return hydratePromise;
}

function persistRotationStore(): void {
  const storage = getStorageLazy();
  if (!storage) return;
  try {
    const payload = JSON.stringify(memoryStore);
    void Promise.resolve(storage.setItem(LOADING_ROTATION_STORAGE_KEY, payload)).catch(
      () => undefined
    );
  } catch {
    // Never interrupt loading UI on storage errors
  }
}

/**
 * Selects the next animation synchronously for a new loading event.
 * Never throws, never hits the network, and persists asynchronously offline.
 */
export function selectNextLoadingAnimation(
  context: LoadingContextKey = 'general',
  hasRealProgress = false
): LoadingAnimationId {
  if (!hydrated) {
    void hydrateLoadingRotationStore();
  }
  const poolKey = resolvePoolForContext(context, hasRealProgress);
  const { picked, nextStore } = pickNextAnimationFromPool(memoryStore, poolKey);
  memoryStore = nextStore;
  persistRotationStore();
  return picked;
}

export function resetLoadingRotationMemoryForTests(): void {
  memoryStore = createEmptyRotationStore();
  hydrated = false;
  hydratePromise = null;
}
