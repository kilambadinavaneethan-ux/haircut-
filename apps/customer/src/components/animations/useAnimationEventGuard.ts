import { customerSupabaseStorage } from '../../services/supabaseStorage';
import { ANIMATION_LIMITS } from './animationConfig';

const EVENT_GUARD_KEY = 'trimly-customer-anim-seen-v1';

let memorySeen: string[] | null = null;
let loadPromise: Promise<string[]> | null = null;

async function ensureLoaded(): Promise<string[]> {
  if (memorySeen) return memorySeen;
  if (!loadPromise) {
    loadPromise = Promise.resolve()
      .then(() => customerSupabaseStorage.getItem(EVENT_GUARD_KEY))
      .then(raw => {
        if (!raw) return [] as string[];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
      })
      .catch(() => [] as string[])
      .then(list => {
        const sliced = list.slice(-ANIMATION_LIMITS.maxEventGuardEntries);
        memorySeen = sliced;
        return sliced;
      });
  }
  return await loadPromise;
}

/**
 * Persistent deduplication guard so animations never replay on refresh,
 * navigation, or app restart for the same server event ID.
 */
export async function hasSeenAnimationEvent(eventKey: string): Promise<boolean> {
  if (!eventKey) return true;
  const list = await ensureLoaded();
  return list.includes(eventKey);
}

export async function markAnimationEventSeen(eventKey: string): Promise<void> {
  if (!eventKey) return;
  const list = await ensureLoaded();
  if (list.includes(eventKey)) return;
  const next = [...list, eventKey].slice(-ANIMATION_LIMITS.maxEventGuardEntries);
  memorySeen = next;
  try {
    await customerSupabaseStorage.setItem(EVENT_GUARD_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal: in-memory guard still protects the current session
  }
}

export async function claimAnimationEventOnce(eventKey: string): Promise<boolean> {
  if (!eventKey) return false;
  const list = await ensureLoaded();
  if (list.includes(eventKey)) return false;
  await markAnimationEventSeen(eventKey);
  return true;
}

export function resetAnimationEventGuardForTests(): void {
  memorySeen = [];
  loadPromise = null;
}
