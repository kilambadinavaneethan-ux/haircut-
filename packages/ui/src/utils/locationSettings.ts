import { Linking, Platform } from 'react-native';
import { trimlyAlert } from '../components/popups/TrimlyPopupProvider';

/**
 * Opens the phone's system Location settings screen directly (Android Location Source Settings
 * or device Settings on iOS), falling back gracefully if unavailable.
 */
export async function openDeviceLocationSettings(): Promise<boolean> {
  if (Platform.OS === 'web') {
    trimlyAlert(
      'Location Off',
      'Turn on Location access in your browser site settings or device settings and try again.'
    );
    return false;
  }

  if (Platform.OS === 'android' && typeof Linking.sendIntent === 'function') {
    try {
      await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
      return true;
    } catch {
      // Fall back to app/system settings if OEM restricts direct location intent
    }
  }

  try {
    await Linking.openSettings();
    return true;
  } catch {
    trimlyAlert(
      'Location Services Off',
      'Open your phone Settings and turn on Location (GPS), then return to the app.'
    );
    return false;
  }
}
