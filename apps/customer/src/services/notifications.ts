import { Platform, Vibration } from 'react-native';
import { trimlyAlert } from '@quickcut/ui';
import { getSupabaseClient, COLORS } from '@quickcut/shared';

interface NotificationPermissionResponse {
  status?: string;
  granted?: boolean;
}

interface NotificationsModule {
  getExpoPushTokenAsync: (options: { projectId: string }) => Promise<{ data: string }>;
  addPushTokenListener: (callback: () => void) => { remove: () => void };
  addNotificationResponseReceivedListener: (
    callback: (response?: {
      notification?: { request?: { content?: { data?: { screen?: unknown } } } };
    }) => void
  ) => { remove: () => void };
  setNotificationHandler: (handler: {
    handleNotification: () => Promise<{
      shouldPlaySound: boolean;
      shouldSetBadge: boolean;
      shouldShowBanner: boolean;
      shouldShowList: boolean;
    }>;
  }) => void;
  getPermissionsAsync: () => Promise<NotificationPermissionResponse>;
  requestPermissionsAsync: () => Promise<NotificationPermissionResponse>;
  setNotificationChannelAsync: (
    id: string,
    channel: {
      name: string;
      importance: number;
      vibrationPattern: number[];
      lightColor: string;
    }
  ) => Promise<void>;
  scheduleNotificationAsync: (request: {
    content: {
      title: string;
      body: string;
      sound: boolean;
      data: { queueNumber: number; shopName: string };
    };
    trigger: null;
  }) => Promise<void>;
  AndroidImportance: { MAX: number };
}

interface ExpoConstantsModule {
  executionEnvironment?: string;
  appOwnership?: string | null;
  expoConfig?: { extra?: { eas?: { projectId?: string } } } | null;
  easConfig?: { projectId?: string } | null;
}

export function isRunningInExpoGoRuntime(): boolean {
  try {
    const expoPkg = require('expo') as { isRunningInExpoGo?: () => boolean };
    if (typeof expoPkg?.isRunningInExpoGo === 'function') {
      return expoPkg.isRunningInExpoGo();
    }
  } catch {
    // Fallback to expo-constants inspection below.
  }
  try {
    const constantsMod = require('expo-constants') as
      | { default?: ExpoConstantsModule }
      | ExpoConstantsModule;
    const constants =
      (constantsMod as { default?: ExpoConstantsModule })?.default ??
      (constantsMod as ExpoConstantsModule);
    return (
      constants?.executionEnvironment === 'storeClient' || constants?.appOwnership === 'expo'
    );
  } catch {
    return false;
  }
}

function resolveEasProjectId(): string | undefined {
  const envProjectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID?.trim();
  if (envProjectId) return envProjectId;
  try {
    const constantsMod = require('expo-constants') as
      | { default?: ExpoConstantsModule }
      | ExpoConstantsModule;
    const constants =
      (constantsMod as { default?: ExpoConstantsModule })?.default ??
      (constantsMod as ExpoConstantsModule);
    return (
      constants?.easConfig?.projectId?.trim() ||
      constants?.expoConfig?.extra?.eas?.projectId?.trim() ||
      undefined
    );
  } catch {
    return undefined;
  }
}

let Notifications: NotificationsModule | null = null;
let isNotificationsSupported = false;

if (Platform.OS !== 'web') {
  try {
    // Dynamic require avoids web warnings and prevents startup crashes if native notification
    // modules are absent; local notifications still function in Expo Go and dev/prod builds.
    Notifications = require('expo-notifications') as NotificationsModule;
    if (Notifications && typeof Notifications.setNotificationHandler === 'function') {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldPlaySound: true,
          shouldSetBadge: false,
          shouldShowBanner: true,
          shouldShowList: true
        })
      });
      isNotificationsSupported = true;
    }
  } catch {
    // Gracefully fallback to in-app alerts when native notifications are unavailable.
  }
}

export function isRemotePushSupported(): boolean {
  if (Platform.OS === 'web' || !isNotificationsSupported || !Notifications) {
    return false;
  }
  // Expo SDK 53+ removed Android remote push notifications from Expo Go; keep local alerts only.
  if (Platform.OS === 'android' && isRunningInExpoGoRuntime()) {
    return false;
  }
  return true;
}

export type NotificationPermissionState = 'granted' | 'denied' | 'unsupported';

export function isWithinSilentHours(now: Date = new Date()): boolean {
  const hour = now.getHours();
  return hour >= 22 || hour < 8;
}

export async function getNotificationPermissionStatus(): Promise<NotificationPermissionState> {
  if (Platform.OS === 'web' || !isNotificationsSupported || !Notifications) {
    return 'unsupported';
  }
  try {
    const existing = await Notifications.getPermissionsAsync();
    const isGranted = existing?.status === 'granted' || existing?.granted === true;
    return isGranted ? 'granted' : 'denied';
  } catch {
    return 'unsupported';
  }
}

/**
 * Requests push notification permissions from the user
 */
export async function requestNotificationPermissions(): Promise<boolean> {
  if (!isNotificationsSupported || !Notifications) {
    return false;
  }

  try {
    const existing = await Notifications.getPermissionsAsync();
    let isGranted = existing?.status === 'granted' || existing?.granted === true;

    if (!isGranted) {
      const requested = await Notifications.requestPermissionsAsync();
      isGranted = requested?.status === 'granted' || requested?.granted === true;
    }

    if (
      Platform.OS === 'android' &&
      typeof Notifications.setNotificationChannelAsync === 'function'
    ) {
      try {
        await Notifications.setNotificationChannelAsync('quickcut-queue', {
          name: 'Trimly Queue Alerts',
          importance: Notifications.AndroidImportance?.MAX ?? 5,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: COLORS.brand.gold
        });
      } catch {
        // Channel registration can fail on Expo Go Android SDK 53+; local alerts still work.
      }
    }

    return isGranted;
  } catch (error) {
    console.warn('Could not request notification permissions:', error);
    return false;
  }
}

export interface NotifyTurnOptions {
  enabled?: boolean;
  sound?: boolean;
  haptics?: boolean;
  silentHours?: boolean;
}

export async function notifyTurnProximity(
  shopName: string,
  queueNumber: number,
  aheadOrCalled: 3 | 2 | 1 | 'called',
  options?: NotifyTurnOptions
): Promise<void> {
  if (options?.enabled === false) return;
  if (options?.silentHours && isWithinSilentHours()) return;

  const playSound = options?.sound !== false;
  if (options?.haptics !== false && Platform.OS !== 'web') {
    Vibration.vibrate([0, 120, 60, 120]);
  }

  const title = aheadOrCalled === 'called' ? 'Your Turn Now!' : 'Your Turn is Approaching';
  const body =
    aheadOrCalled === 'called'
      ? `Ticket #${queueNumber} is called at ${shopName}. Please proceed to the chair.`
      : `Only ${aheadOrCalled} customer${aheadOrCalled > 1 ? 's' : ''} ahead of ticket #${queueNumber} at ${shopName}.`;

  if (isNotificationsSupported && Notifications) {
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: playSound,
          data: { queueNumber, shopName }
        },
        trigger: null
      });
      return;
    } catch (error) {
      console.warn('Failed to schedule notification:', error);
    }
  }

  trimlyAlert(title, body);
}

/**
 * Triggers a push notification when 2 customers are ahead in queue
 */
export async function notifyTwoAhead(
  shopName: string,
  queueNumber: number,
  options?: NotifyTurnOptions
): Promise<void> {
  return notifyTurnProximity(shopName, queueNumber, 2, options);
}

let deviceToken: string | undefined;
let lastSyncedRegistration: { token: string; enabled: boolean } | null = null;
export async function unlinkDevice() {
  if (!deviceToken) return;
  try {
    await registerToken(deviceToken, false);
    deviceToken = undefined;
    lastSyncedRegistration = null;
  } catch {
    /* Logout must still finish offline. */
  }
}
async function registerToken(device: string, enabled: boolean) {
  if (
    lastSyncedRegistration &&
    lastSyncedRegistration.token === device &&
    lastSyncedRegistration.enabled === enabled
  ) {
    return;
  }
  const { error } = await (
    getSupabaseClient() as unknown as {
      rpc: (name: string, body: Record<string, unknown>) => Promise<{ error: unknown }>;
    }
  ).rpc('register_push', { device, enabled });
  if (error) throw Error('Push registration unavailable');
  lastSyncedRegistration = { token: device, enabled };
}
export function watchPush(enabled: boolean, open: (screen?: string) => void) {
  const api = Notifications;
  if (!api || Platform.OS === 'web' || !isNotificationsSupported) return;

  const response = api.addNotificationResponseReceivedListener(res => {
    const rawScreen = res?.notification?.request?.content?.data?.screen;
    open(typeof rawScreen === 'string' ? rawScreen : undefined);
  });

  const projectId = resolveEasProjectId();
  if (!projectId || !isRemotePushSupported()) {
    return () => {
      response.remove();
    };
  }

  let live = true;
  let syncing = false;
  async function sync() {
    if (syncing || !live) return;
    syncing = true;
    try {
      if (!api || !projectId || !isRemotePushSupported()) return;
      if (!enabled) {
        if (!deviceToken && (await getNotificationPermissionStatus()) === 'granted') {
          const { data } = await api.getExpoPushTokenAsync({ projectId });
          if (live && data) await registerToken(data, false);
        } else {
          await unlinkDevice();
        }
        return;
      }
      if ((await getNotificationPermissionStatus()) !== 'granted') return;
      const { data } = await api.getExpoPushTokenAsync({ projectId });
      if (!live || !data) return;
      if (deviceToken && deviceToken !== data) await unlinkDevice();
      if (!live) return;
      deviceToken = data;
      await registerToken(data, true);
    } catch {
      /* Local alerts remain available. */
    } finally {
      syncing = false;
    }
  }
  void sync();
  const refresh = api.addPushTokenListener(() => void sync());
  return () => {
    live = false;
    refresh.remove();
    response.remove();
  };
}
