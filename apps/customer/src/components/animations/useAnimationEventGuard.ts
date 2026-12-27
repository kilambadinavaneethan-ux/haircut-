import { customerSupabaseStorage } from '../../services/supabaseStorage';
import { ANIMATION_LIMITS } from './animationConfig';

const EVENT_GUARD_KEY_PREFIX = 'trimly-customer-anim-seen-v1';

interface GuardState {
  scopeKey: string;
  epoch: number;
  loaded: boolean;
  seen: string[];
  pending: Set<string>;
}

const state: GuardState = {
  scopeKey: 'default',
  epoch: 0,
  loaded: false,
  seen: [],
  pending: new Set<string>()
};

// Serializes ALL storage reads, merges, writes, and claims atomically
// so concurrent same-key and different-key claims can NEVER overwrite each other.
let opChain: Promise<unknown> = Promise.resolve();

function getStorageKey(scopeKey: string): string {
  return scopeKey === 'default'
    ? EVENT_GUARD_KEY_PREFIX
    : `${EVENT_GUARD_KEY_PREFIX}:${scopeKey}`;
}

function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = opChain.then(fn, fn);
  opChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function ensureLoadedUnsafe(): Promise<string[]> {
  if (state.loaded) return state.seen;
  const key = getStorageKey(state.scopeKey);
  try {
    const raw = await Promise.resolve(customerSupabaseStorage.getItem(key));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const clean = parsed.filter((v): v is string => typeof v === 'string');
        state.seen = Array.from(new Set([...clean, ...state.seen])).slice(
          -ANIMATION_LIMITS.maxEventGuardEntries
        );
      }
    }
  } catch {
    // Storage unavailable: keep atomic in-memory guard active for this session
  } finally {
    state.loaded = true;
  }
  return state.seen;
}

async function persistUnsafe(seen: string[]): Promise<void> {
  const key = getStorageKey(state.scopeKey);
  const payload = JSON.stringify(seen.slice(-ANIMATION_LIMITS.maxEventGuardEntries));
  try {
    await Promise.resolve(customerSupabaseStorage.setItem(key, payload));
  } catch {
    // Non-fatal: in-memory guard still prevents duplicates within this session
  }
}

/**
 * Partitions event deduplication by authenticated customer ID and bumps the epoch
 * so stale in-flight async claims from a previous user/session are rejected.
 */
export function setAnimationEventGuardCustomer(customerId: string | null | undefined): void {
  const nextScope = customerId && customerId.trim() ? customerId.trim() : 'default';
  if (nextScope === state.scopeKey) return;
  state.scopeKey = nextScope;
  state.epoch += 1;
  state.loaded = false;
  state.seen = [];
  state.pending.clear();
}

export function getAnimationEventGuardEpoch(): number {
  return state.epoch;
}

export async function hasSeenAnimationEvent(eventKey: string): Promise<boolean> {
  if (!eventKey) return true;
  return runSerialized(async () => {
    const list = await ensureLoadedUnsafe();
    return list.includes(eventKey) || state.pending.has(eventKey);
  });
}

export async function markAnimationEventSeen(eventKey: string): Promise<void> {
  if (!eventKey) return;
  return runSerialized(async () => {
    const list = await ensureLoadedUnsafe();
    state.pending.delete(eventKey);
    if (list.includes(eventKey)) return;
    const next = [...list, eventKey].slice(-ANIMATION_LIMITS.maxEventGuardEntries);
    state.seen = next;
    await persistUnsafe(next);
  });
}

/**
 * Atomically claims an animation event key once across concurrent calls and restarts.
 * Persists immediately inside the serialized queue so paired overlays (e.g. coin + receipt)
 * never overwrite each other's keys.
 */
export async function claimAnimationEventOnce(
  eventKey: string,
  expectedEpoch?: number
): Promise<boolean> {
  if (!eventKey) return false;
  const capturedEpoch = expectedEpoch ?? state.epoch;
  return runSerialized(async () => {
    if (capturedEpoch !== state.epoch) return false;
    const list = await ensureLoadedUnsafe();
    if (capturedEpoch !== state.epoch) return false;
    if (list.includes(eventKey) || state.pending.has(eventKey)) {
      return false;
    }
    const next = [...list, eventKey].slice(-ANIMATION_LIMITS.maxEventGuardEntries);
    state.seen = next;
    state.pending.add(eventKey);
    await persistUnsafe(next);
    state.pending.delete(eventKey);
    return true;
  });
}

/**
 * Releases a key only if the caller explicitly cancelled before displaying it.
 */
export async function releaseAnimationEventClaim(eventKey: string): Promise<void> {
  if (!eventKey) return;
  return runSerialized(async () => {
    const list = await ensureLoadedUnsafe();
    state.pending.delete(eventKey);
    const filtered = list.filter(k => k !== eventKey);
    if (filtered.length !== list.length) {
      state.seen = filtered;
      await persistUnsafe(filtered);
    }
  });
}

export function resetAnimationEventGuardForTests(): void {
  state.scopeKey = 'default';
  state.epoch += 1;
  state.loaded = false;
  state.seen = [];
  state.pending.clear();
  opChain = Promise.resolve();
}
