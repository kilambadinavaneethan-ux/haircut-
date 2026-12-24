import { useResponsiveLayout } from '@quickcut/ui';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import * as Location from 'expo-location';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  buildFreeMapCommandScript,
  buildFreeMapHtml,
  type FreeMapPickerState,
  type FreeMapRegion,
  resolveDeviceCoordinates
} from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  openDeviceLocationSettings,
  useTheme
} from '@quickcut/ui';
import type { LatLngPoint } from '../services/ownerAuthService';

export type { LatLngPoint };

const DEFAULT_FALLBACK_COORDS: LatLngPoint = {
  latitude: 12.9716,
  longitude: 77.5946
};

export interface LocationPickerProps {
  value: LatLngPoint | null;
  onChange: (coords: LatLngPoint | null) => void;
  onSave?: (coords: LatLngPoint) => Promise<{ ok: boolean; error?: string }>;
  allowSkip?: boolean;
  onSkip?: () => void;
  mapHeight?: number;
}

export function LocationPicker({
  value,
  onChange,
  onSave,
  allowSkip = false,
  onSkip,
  mapHeight = 200
}: LocationPickerProps) {
  const { usableHeight, tablet } = useResponsiveLayout();
  const theme = useTheme();
  const webViewRef = useRef<WebView<unknown> | null>(null);
  const webReadyRef = useRef(false);
  const pendingScriptsRef = useRef<string[]>([]);
  const lastPickedFromMapRef = useRef<LatLngPoint | null>(null);

  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);

  const pickerState = useMemo<FreeMapPickerState>(
    () => ({
      pin: value,
      attributionBottomOffset: value ? 8 : 42
    }),
    [value]
  );

  const latestPickerStateRef = useRef<FreeMapPickerState>(pickerState);
  latestPickerStateRef.current = pickerState;

  const [webHtml] = useState(() => {
    const initialRegion: FreeMapRegion = {
      latitude: value?.latitude ?? DEFAULT_FALLBACK_COORDS.latitude,
      longitude: value?.longitude ?? DEFAULT_FALLBACK_COORDS.longitude,
      latitudeDelta: value ? 0.005 : 0.06,
      longitudeDelta: value ? 0.005 : 0.06
    };

    return buildFreeMapHtml({
      mode: 'picker',
      initialRegion,
      initialPickerState: latestPickerStateRef.current,
      theme: {
        background: theme.colors.background,
        surface: theme.colors.surface,
        ink: theme.colors.ink,
        onInk: theme.colors.onInk,
        accent: theme.colors.accent,
        borderStrong: theme.colors.borderStrong,
        textMuted: theme.colors.textMuted,
        overlay: theme.colors.overlay
      }
    });
  });

  const runOrQueueScript = useCallback((script: string) => {
    if (webReadyRef.current && webViewRef.current) {
      webViewRef.current.injectJavaScript(script);
    } else {
      pendingScriptsRef.current.push(script);
    }
  }, []);

  useEffect(() => {
    setStatusError(null);
    setStatusSuccess(null);

    if (webReadyRef.current && webViewRef.current) {
      webViewRef.current.injectJavaScript(buildFreeMapCommandScript('syncPicker', pickerState));
    }

    if (value) {
      const lastPicked = lastPickedFromMapRef.current;
      const isFromMapInteraction =
        lastPicked !== null &&
        Math.abs(lastPicked.latitude - value.latitude) < 1e-6 &&
        Math.abs(lastPicked.longitude - value.longitude) < 1e-6;
      lastPickedFromMapRef.current = null;

      if (!isFromMapInteraction) {
        runOrQueueScript(
          buildFreeMapCommandScript('animateToRegion', {
            region: {
              latitude: value.latitude,
              longitude: value.longitude,
              latitudeDelta: 0.005,
              longitudeDelta: 0.005
            },
            durationMs: 300
          })
        );
      }
    }
  }, [value, pickerState, runOrQueueScript]);

  const applyCoordinate = (coords: LatLngPoint, fromMap = false) => {
    setStatusError(null);
    setStatusSuccess(null);
    const rounded: LatLngPoint = {
      latitude: Number(coords.latitude.toFixed(6)),
      longitude: Number(coords.longitude.toFixed(6))
    };
    if (fromMap) {
      lastPickedFromMapRef.current = rounded;
    }
    onChange(rounded);
  };

  const handleUseCurrentLocation = async () => {
    setLocating(true);
    setStatusError(null);
    setStatusSuccess(null);
    try {
      const outcome = await resolveDeviceCoordinates(Location, {
        isWeb: Platform.OS === 'web'
      });
      if (!outcome.ok) {
        if (outcome.reason === 'permission_denied') {
          setStatusError(
            'Location permission is needed to use GPS. You can still tap the map to place your pin.'
          );
        } else if (outcome.reason === 'services_disabled') {
          await openDeviceLocationSettings();
          setStatusError(
            'Turn on device Location (GPS) in Settings, then tap Use Current Location again (or tap the map).'
          );
        } else {
          setStatusError(
            'Could not get your GPS fix. Check device location services or tap the map directly.'
          );
        }
        return;
      }

      const nextPoint: LatLngPoint = {
        latitude: Number(outcome.coords.latitude.toFixed(6)),
        longitude: Number(outcome.coords.longitude.toFixed(6))
      };
      onChange(nextPoint);
      runOrQueueScript(
        buildFreeMapCommandScript('animateToRegion', {
          region: {
            ...nextPoint,
            latitudeDelta: 0.004,
            longitudeDelta: 0.004
          },
          durationMs: 350
        })
      );
    } catch {
      setStatusError(
        'Could not get your GPS fix. Check device location services or tap the map directly.'
      );
    } finally {
      setLocating(false);
    }
  };

  const handleSavePress = async () => {
    if (!onSave || !value) return;
    setSaving(true);
    setStatusError(null);
    setStatusSuccess(null);
    try {
      const res = await onSave(value);
      if (res.ok) {
        setStatusSuccess('Shop location saved.');
      } else {
        setStatusError(res.error || 'Could not save shop location.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleWebMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        latitude?: number;
        longitude?: number;
        url?: string;
        message?: string;
      };
      if (msg.type === 'ready') {
        webReadyRef.current = true;
        webViewRef.current?.injectJavaScript(
          buildFreeMapCommandScript('syncPicker', latestPickerStateRef.current)
        );
        if (pendingScriptsRef.current.length > 0) {
          const queued = pendingScriptsRef.current.splice(0);
          queued.forEach(script => {
            webViewRef.current?.injectJavaScript(script);
          });
        }
        return;
      }
      if (
        msg.type === 'pickCoordinate' &&
        typeof msg.latitude === 'number' &&
        typeof msg.longitude === 'number'
      ) {
        applyCoordinate({ latitude: msg.latitude, longitude: msg.longitude }, true);
        return;
      }
      if (msg.type === 'openUrl' && msg.url) {
        Linking.openURL(msg.url).catch(() => undefined);
        return;
      }
      if (msg.type === 'error' && msg.message) {
        setStatusError(msg.message);
      }
    } catch {
      // Ignore malformed WebView bridge payloads
    }
  };

  return (
    <View style={styles.container}>
      <Button
        label={locating ? 'Getting current location...' : 'Use my current location'}
        variant="accent"
        icon="locate-outline"
        loading={locating}
        disabled={saving}
        fullWidth
        onPress={handleUseCurrentLocation}
      />

      <AppText variant="caption" color="secondary">
        Stand inside your shop for the best accuracy. Tap the map or drag the pin to adjust.
      </AppText>

      <View
        style={[
          styles.mapWrap,
          {
            height: Math.round(
              Math.max(150, Math.min(usableHeight * 0.46, tablet ? mapHeight * 1.35 : mapHeight))
            ),
            borderColor: theme.colors.border,
            borderRadius: theme.radius.lg,
            backgroundColor: theme.colors.background
          }
        ]}
      >
        <WebView<unknown>
          ref={webViewRef}
          source={{ html: webHtml }}
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.background }]}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          mixedContentMode="compatibility"
          androidLayerType="hardware"
          nestedScrollEnabled
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          setSupportMultipleWindows={false}
          onMessage={handleWebMessage}
          onError={() => setStatusError('Map tiles failed to load. Check your connection.')}
        />

        {!value ? (
          <View
            pointerEvents="none"
            style={[styles.unpinnedOverlay, { backgroundColor: theme.colors.overlay }]}
          >
            <AppText variant="caption" color="onInk" weight="600">
              Tap map or use GPS above to drop pin
            </AppText>
          </View>
        ) : null}
      </View>

      <View style={styles.coordsRow}>
        <Card muted padding={theme.spacing.sm} style={styles.coordBox}>
          <AppText variant="micro" color="muted" weight="700">
            LATITUDE
          </AppText>
          <AppText variant="caption" weight="700" selectable>
            {value ? value.latitude.toFixed(6) : 'Not set'}
          </AppText>
        </Card>
        <Card muted padding={theme.spacing.sm} style={styles.coordBox}>
          <AppText variant="micro" color="muted" weight="700">
            LONGITUDE
          </AppText>
          <AppText variant="caption" weight="700" selectable>
            {value ? value.longitude.toFixed(6) : 'Not set'}
          </AppText>
        </Card>
      </View>

      {statusError ? <ErrorBanner message={statusError} /> : null}

      {statusSuccess ? (
        <Card
          padding={theme.spacing.sm}
          style={{
            backgroundColor: theme.colors.status.success.bg,
            borderColor: theme.colors.status.success.border
          }}
        >
          <View style={styles.successRow}>
            <Ionicons
              name="checkmark-circle-outline"
              size={16}
              color={theme.colors.status.success.text}
            />
            <AppText variant="caption" color="success" weight="600">
              {statusSuccess}
            </AppText>
          </View>
        </Card>
      ) : null}

      {onSave ? (
        <Button
          label="Save Location"
          variant="primary"
          loading={saving}
          disabled={!value}
          fullWidth
          onPress={handleSavePress}
        />
      ) : null}

      {allowSkip ? (
        <Button
          label="Skip location for now"
          variant="ghost"
          size="sm"
          onPress={() => {
            onChange(null);
            onSkip?.();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10
  },
  mapWrap: {
    overflow: 'hidden',
    borderWidth: 1,
    position: 'relative'
  },
  unpinnedOverlay: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 10,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: 'center'
  },
  coordsRow: {
    flexDirection: 'row',
    gap: 10
  },
  coordBox: {
    flex: 1,
    gap: 2
  },
  successRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  }
});
