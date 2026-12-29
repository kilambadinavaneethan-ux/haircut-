// SDK 58's package entry also starts remote token registration. Use only the
// local modules in Android Expo Go. Recheck these paths on Expo SDK upgrades.
export {
  getPermissionsAsync,
  requestPermissionsAsync
} from 'expo-notifications/build/NotificationPermissions';
export { setNotificationHandler } from 'expo-notifications/build/NotificationsHandler';
export { addNotificationResponseReceivedListener } from 'expo-notifications/build/NotificationsEmitter';
export { scheduleNotificationAsync } from 'expo-notifications/build/scheduleNotificationAsync';
export { dismissNotificationAsync } from 'expo-notifications/build/dismissNotificationAsync';
export { setNotificationChannelAsync } from 'expo-notifications/build/setNotificationChannelAsync';
export { AndroidImportance } from 'expo-notifications/build/NotificationChannelManager.types';
export { SchedulableTriggerInputTypes } from 'expo-notifications/build/Notifications.types';
