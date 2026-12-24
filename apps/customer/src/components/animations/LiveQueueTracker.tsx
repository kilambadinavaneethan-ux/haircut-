import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import type { QueueEntryWithDetails } from '@quickcut/shared';
import {
  getNotificationPermissionStatus,
  requestNotificationPermissions
} from '../../services/notifications';
import { resolveLiveQueueNotificationState } from './animationConfig';

const LIVE_QUEUE_NOTIF_ID = 'trimly-live-queue-active';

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
 * queue data. Updates ONLY when server status/estimate changes (never polls DB
 * every second), avoids duplicate notifications by reusing a single identifier,
 * and auto-dismisses on completed/cancelled/no_show/logout.
 *
 * Expo Go note: Android ongoing sticky channels work fully inside Expo dev/prod builds;
 * in Expo Go this gracefully falls back to standard local alerts and in-app UI.
 */
export function useLiveQueueNotificationTracker(params: {
  entry: QueueEntryWithDetails | null;
  peopleAhead: number;
  estimatedMinutes: number;
  enabled: boolean;
  isAuthenticated: boolean;
}) {
  const lastSignatureRef = useRef<string | null>(null);
  const { entry, peopleAhead, estimatedMinutes, enabled, isAuthenticated } = params;

  useEffect(() => {
    const isActiveStatus =
      Boolean(entry) &&
      (entry?.status === 'waiting' || entry?.status === 'called' || entry?.status === 'in_service');

    if (!isAuthenticated || !enabled || !isActiveStatus || !entry) {
      if (lastSignatureRef.current !== null) {
        lastSignatureRef.current = null;
        void dismissLiveQueueNotification();
      }
      return;
    }

    const shopName = entry.shop?.name || 'Trimly Salon';
    const state = resolveLiveQueueNotificationState({
      status: entry.status,
      queueNumber: entry.queue_number,
      shopName,
      peopleAhead,
      estimatedMinutes
    });

    const sig = `${entry.id}|${entry.status}|${state.headline}|${Math.max(0, peopleAhead)}|${Math.max(0, estimatedMinutes)}`;
    if (lastSignatureRef.current === sig) return;
    lastSignatureRef.current = sig;

    void (async () => {
      const api = getNotificationsModule();
      if (!api?.scheduleNotificationAsync) return;

      let perm = await getNotificationPermissionStatus();
      if (perm === 'denied') {
        const granted = await requestNotificationPermissions();
        if (!granted) return;
        perm = 'granted';
      }
      if (perm !== 'granted') return;

      if (Platform.OS === 'android' && api.setNotificationChannelAsync) {
        try {
          await api.setNotificationChannelAsync('trimly-live-queue', {
            name: 'Trimly Live Queue Status',
            importance: api.AndroidImportance?.DEFAULT ?? 3,
            lockscreenVisibility: 1,
            enableVibrate: false,
            sound: null
          });
        } catch {
          // Safe fallback inside Expo Go Android
        }
      }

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
            },
            ...(Platform.OS === 'android' ? { channelId: 'trimly-live-queue' } : {})
          },
          trigger: null
        });
      } catch {
        // Never disrupt queue UX if notification scheduling is blocked by OS
      }
    })();
  }, [enabled, entry, estimatedMinutes, isAuthenticated, peopleAhead]);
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
}) {
  useLiveQueueNotificationTracker(props);
  return null;
}
