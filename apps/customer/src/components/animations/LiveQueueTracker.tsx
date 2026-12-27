import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import type { QueueEntryWithDetails } from '@quickcut/shared';
import {
  getNotificationPermissionStatus,
  isWithinSilentHours,
  requestNotificationPermissions
} from '../../services/notifications';
import { resolveLiveQueueNotificationState } from './animationConfig';

const LIVE_QUEUE_NOTIF_ID = 'trimly-live-queue-active';
const LIVE_QUEUE_CHANNEL_ID = 'trimly-live-queue';

interface ExpoNotifsApi {
  scheduleNotificationAsync?: (req: Record<string, unknown>) => Promise<string>;
  dismissNotificationAsync?: (identifier: string) => Promise<void>;
  setNotificationChannelAsync?: (id: string, ch: Record<string, unknown>) => Promise<void>;
  AndroidImportance?: { DEFAULT?: number; LOW?: number };
}

function getNotificationsModule(): ExpoNotifsApi | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications') as ExpoNotifsApi;
  } catch {
    return null;
  }
}

export async function dismissLiveQueueNotification(): Promise<void> {
  const api = getNotificationsModule();
  if (!api?.dismissNotificationAsync) return;
  try {
    await api.dismissNotificationAsync(LIVE_QUEUE_NOTIF_ID);
  } catch {
    // Gracefully ignore when unsupported
  }
}

/**
 * Syncs an ongoing-style local Android queue notification using server-confirmed
 * queue data.
 *
 * Fixes:
 * - Cold-start inactive cleanup: always dismisses any stale notification once on mount.
 * - Cancellation race: monotonic runId checked after EVERY await so an immediate
 *   cancel/logout never lets a late permission lookup schedule a stale alert.
 * - Permission recovery: writes lastSignatureRef ONLY after scheduling succeeds,
 *   and skips repeated permission prompts after denial while still re-checking status.
 * - Installed expo-notifications 58.1.12 channel routing: passes channelId in `trigger`.
 * - Honest wait copy: never invents "0 ahead" / "You're next!" / "15 min" when unknown.
 */
export function useLiveQueueNotificationTracker(params: {
  entry: QueueEntryWithDetails | null;
  peopleAhead: number;
  estimatedMinutes: number;
  enabled: boolean;
  isAuthenticated: boolean;
  silentHoursEnabled?: boolean;
}) {
  const lastSignatureRef = useRef<string | null>(null);
  const runIdRef = useRef(0);
  const dismissedForInactiveRef = useRef(false);
  const promptAttemptedRef = useRef(false);
  const { entry, peopleAhead, estimatedMinutes, enabled, isAuthenticated, silentHoursEnabled } =
    params;

  useEffect(() => {
    const runId = ++runIdRef.current;

    const isActiveStatus =
      Boolean(entry) &&
      (entry?.status === 'waiting' || entry?.status === 'called' || entry?.status === 'in_service');

    if (!isAuthenticated || !enabled || !isActiveStatus || !entry) {
      lastSignatureRef.current = null;
      if (!dismissedForInactiveRef.current) {
        dismissedForInactiveRef.current = true;
        void dismissLiveQueueNotification();
      }
      return;
    }

    dismissedForInactiveRef.current = false;

    if (silentHoursEnabled && isWithinSilentHours()) {
      return;
    }

    const hasServerEstimate = Number.isFinite(peopleAhead) && peopleAhead >= 0;
    const hasServerMinutes = Number.isFinite(estimatedMinutes) && estimatedMinutes >= 0;
    const shopName = entry.shop?.name || 'Trimly Salon';

    const state =
      entry.status === 'waiting' && (!hasServerEstimate || !hasServerMinutes)
        ? {
            headline: "You're in the queue.",
            body: `Token #${entry.queue_number} • ${shopName} • Syncing wait time...`,
            progressPct: 15
          }
        : resolveLiveQueueNotificationState({
            status: entry.status,
            queueNumber: entry.queue_number,
            shopName,
            peopleAhead: Math.max(0, peopleAhead),
            estimatedMinutes: Math.max(0, estimatedMinutes)
          });

    const sig = `${entry.id}|${entry.status}|${state.headline}|${hasServerEstimate ? Math.round(peopleAhead) : 'u'}|${hasServerMinutes ? Math.round(estimatedMinutes) : 'u'}`;
    if (lastSignatureRef.current === sig) return;

    void (async () => {
      const api = getNotificationsModule();
      if (!api?.scheduleNotificationAsync) return;

      let perm = await getNotificationPermissionStatus();
      if (runId !== runIdRef.current) return;

      if (perm === 'denied' && !promptAttemptedRef.current) {
        promptAttemptedRef.current = true;
        const granted = await requestNotificationPermissions();
        if (runId !== runIdRef.current) return;
        if (!granted) return;
        perm = 'granted';
      }
      if (perm !== 'granted') return;

      // Reset prompt flag once granted so future revocation can be detected cleanly
      promptAttemptedRef.current = false;

      if (Platform.OS === 'android' && api.setNotificationChannelAsync) {
        try {
          await api.setNotificationChannelAsync(LIVE_QUEUE_CHANNEL_ID, {
            name: 'Trimly Live Queue Status',
            importance: api.AndroidImportance?.DEFAULT ?? 3,
            lockscreenVisibility: 1,
            enableVibrate: false,
            sound: null
          });
        } catch {
          // Safe fallback inside Expo Go Android
        }
        if (runId !== runIdRef.current) return;
      }

      if (runId !== runIdRef.current) return;

      try {
        await api.scheduleNotificationAsync({
          identifier: LIVE_QUEUE_NOTIF_ID,
          content: {
            title: `Trimly • ${shopName} — ${state.headline}`,
            body: state.body,
            sticky: Platform.OS === 'android',
            autoDismiss: false,
            data: {
              screen: 'live_queue',
              queueEntryId: entry.id,
              progressPct: state.progressPct
            }
          },
          // expo-notifications 58.1.12 requires channelId inside Android trigger
          trigger: Platform.OS === 'android' ? { channelId: LIVE_QUEUE_CHANNEL_ID } : null
        });
        if (runId === runIdRef.current) {
          lastSignatureRef.current = sig;
        } else {
          // Superseded during schedule call — clean up immediately
          await dismissLiveQueueNotification();
        }
      } catch {
        // Leave lastSignatureRef unchanged so retry can occur on next update
      }
    })();
  }, [enabled, entry, estimatedMinutes, isAuthenticated, peopleAhead, silentHoursEnabled]);
}

/**
 * Headless helper component for mounting inside RootNavigator.
 */
export function LiveQueueTracker(props: {
  entry: QueueEntryWithDetails | null;
  peopleAhead: number;
  estimatedMinutes: number;
  enabled: boolean;
  isAuthenticated: boolean;
  silentHoursEnabled?: boolean;
}) {
  useLiveQueueNotificationTracker(props);
  return null;
}
