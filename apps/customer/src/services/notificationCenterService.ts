import { getAppEnvironment, getSupabaseClient } from '@quickcut/shared';
import type { CustomerNotificationRow } from '../utils/notificationCenter';

export const NOTIFICATIONS_PAGE_SIZE = 20;

interface CachedNotificationsState {
  items: CustomerNotificationRow[];
  unreadCount: number;
  hasMore: boolean;
  cachedAt: number;
}

const cacheByKey = new Map<string, CachedNotificationsState>();

function cacheKey(userId: string): string {
  let env = 'default';
  try {
    env = String(getAppEnvironment());
  } catch {
    env = 'default';
  }
  return `${env}::${userId}`;
}

export function getCachedNotifications(userId: string): CachedNotificationsState | null {
  if (!userId) return null;
  return cacheByKey.get(cacheKey(userId)) ?? null;
}

export function setCachedNotifications(
  userId: string,
  state: Omit<CachedNotificationsState, 'cachedAt'>
): void {
  if (!userId) return;
  cacheByKey.set(cacheKey(userId), { ...state, cachedAt: Date.now() });
}

export function clearNotificationCache(userId?: string): void {
  if (!userId) {
    cacheByKey.clear();
    return;
  }
  cacheByKey.delete(cacheKey(userId));
}

export async function fetchCustomerNotificationsPage(
  userId: string,
  options: { offset?: number; limit?: number } = {}
): Promise<CustomerNotificationRow[]> {
  const offset = Math.max(0, options.offset ?? 0);
  const limit = Math.max(1, options.limit ?? NOTIFICATIONS_PAGE_SIZE);
  const { data, error } = await getSupabaseClient()
    .from('notifications')
    .select('id, user_id, title, message, type, read, metadata, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;
  return (data ?? []) as unknown as CustomerNotificationRow[];
}

export async function fetchUnreadNotificationCount(userId: string): Promise<number> {
  const { count, error } = await getSupabaseClient()
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('read', false);

  if (error) throw error;
  return typeof count === 'number' ? count : 0;
}

export async function setNotificationsReadState(
  userId: string,
  ids: readonly string[],
  read: boolean
): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await getSupabaseClient()
    .from('notifications')
    .update({ read } as never)
    .eq('user_id', userId)
    .in('id', [...ids]);
  if (error) throw error;
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('notifications')
    .update({ read: true } as never)
    .eq('user_id', userId)
    .eq('read', false);
  if (error) throw error;
}

/**
 * Deletes ONLY notification records owned by this user.
 * Never deletes bookings, appointments, payment orders, or wallet ledger entries.
 */
export async function deleteCustomerNotifications(
  userId: string,
  ids: readonly string[]
): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await getSupabaseClient()
    .from('notifications')
    .delete()
    .eq('user_id', userId)
    .in('id', [...ids]);
  if (error) throw error;
}

export async function clearAllCustomerNotifications(userId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('notifications')
    .delete()
    .eq('user_id', userId);
  if (error) throw error;
}

export interface NotificationRealtimeCallbacks {
  onInsert?: (row: CustomerNotificationRow) => void;
  onUpdate?: (row: CustomerNotificationRow) => void;
  onDelete?: (deletedId: string) => void;
}

export function subscribeToCustomerNotifications(
  userId: string,
  callbacks: NotificationRealtimeCallbacks
): () => void {
  const supabase = getSupabaseClient();
  const channel = supabase
    .channel(`customer-notifications:${userId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${userId}`
      },
      payload => {
        if (payload.new) {
          callbacks.onInsert?.(payload.new as CustomerNotificationRow);
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${userId}`
      },
      payload => {
        if (payload.new) {
          callbacks.onUpdate?.(payload.new as CustomerNotificationRow);
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'DELETE',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${userId}`
      },
      payload => {
        const oldRow = payload.old as { id?: string } | null;
        if (oldRow?.id) callbacks.onDelete?.(oldRow.id);
      }
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
