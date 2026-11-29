import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import MapView, {
  MapPressEvent,
  Marker,
  MarkerDragStartEndEvent,
  PROVIDER_GOOGLE,
  Region
} from 'react-native-maps';
import * as Location from 'expo-location';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ownerTheme } from '../theme';

export interface LatLngPoint {
  latitude: number;
  longitude: number;
}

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
  const mapRef = useRef<MapView | null>(null);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);

  useEffect(() => {
    setStatusError(null);
    setStatusSuccess(null);
    if (value && mapRef.current) {
      mapRef.current.animateToRegion(
        {
          latitude: value.latitude,
          longitude: value.longitude,
          latitudeDelta: 0.005,
          longitudeDelta: 0.005
        },
        300
      );
    }
  }, [value?.latitude, value?.longitude]);

  const initialRegion: Region = {
    latitude: value?.latitude ?? DEFAULT_FALLBACK_COORDS.latitude,
    longitude: value?.longitude ?? DEFAULT_FALLBACK_COORDS.longitude,
    latitudeDelta: value ? 0.005 : 0.06,
    longitudeDelta: value ? 0.005 : 0.06
  };

  const applyCoordinate = (coords: LatLngPoint) => {
    setStatusError(null);
    setStatusSuccess(null);
    onChange({
      latitude: Number(coords.latitude.toFixed(6)),
      longitude: Number(coords.longitude.toFixed(6))
    });
  };

  const handleUseCurrentLocation = async () => {
    setLocating(true);
    setStatusError(null);
    setStatusSuccess(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setStatusError(
          'Location permission is needed to use GPS. You can still tap the map to place your pin.'
        );
        return;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced
      });

      const nextPoint: LatLngPoint = {
        latitude: Number(pos.coords.latitude.toFixed(6)),
        longitude: Number(pos.coords.longitude.toFixed(6))
      };
      onChange(nextPoint);
      mapRef.current?.animateToRegion(
        {
          ...nextPoint,
          latitudeDelta: 0.004,
          longitudeDelta: 0.004
        },
        350
      );
    } catch {
      setStatusError(
        'Could not get your GPS fix. Check device location services or tap the map directly.'
      );
    } finally {
      setLocating(false);
    }
  };

  const handleMapPress = (event: MapPressEvent) => {
    applyCoordinate(event.nativeEvent.coordinate);
  };

  const handleMarkerDragEnd = (event: MarkerDragStartEndEvent) => {
    applyCoordinate(event.nativeEvent.coordinate);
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

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.gpsBtn}
        onPress={handleUseCurrentLocation}
        disabled={locating || saving}
        activeOpacity={0.85}
      >
        {locating ? (
          <ActivityIndicator size="small" color={ownerTheme.accentText} />
        ) : (
          <Ionicons
            name="locate-outline"
            size={18}
            color={ownerTheme.accentText}
          />
        )}
        <Text style={styles.gpsBtnText}>
          {locating ? 'Getting current location...' : 'Use my current location'}
        </Text>
      </TouchableOpacity>

      <Text style={styles.hintText}>
        Stand inside your shop for the best accuracy. Tap the map or drag the pin to adjust.
      </Text>

      <View style={[styles.mapWrap, { height: mapHeight }]}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
          initialRegion={initialRegion}
          onPress={handleMapPress}
        >
          {value ? (
            <Marker
              coordinate={value}
              draggable
              onDragEnd={handleMarkerDragEnd}
              title="Shop Location"
              description="Drag or tap map to adjust"
            />
          ) : null}
        </MapView>

        {!value ? (
          <View pointerEvents="none" style={styles.unpinnedOverlay}>
            <Text style={styles.unpinnedText}>
              Tap map or use GPS above to drop pin
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.coordsRow}>
        <View style={styles.coordBox}>
          <Text style={styles.coordLabel}>LATITUDE</Text>
          <Text style={styles.coordValue} selectable>
            {value ? value.latitude.toFixed(6) : 'Not set'}
          </Text>
        </View>
        <View style={styles.coordBox}>
          <Text style={styles.coordLabel}>LONGITUDE</Text>
          <Text style={styles.coordValue} selectable>
            {value ? value.longitude.toFixed(6) : 'Not set'}
          </Text>
        </View>
      </View>

      {statusError ? (
        <View style={styles.errorBox}>
          <Ionicons
            name="alert-circle-outline"
            size={15}
            color={ownerTheme.danger}
          />
          <Text style={styles.errorText}>{statusError}</Text>
        </View>
      ) : null}

      {statusSuccess ? (
        <View style={styles.successBox}>
          <Ionicons
            name="checkmark-circle-outline"
            size={15}
            color={ownerTheme.success}
          />
          <Text style={styles.successText}>{statusSuccess}</Text>
        </View>
      ) : null}

      {onSave ? (
        <TouchableOpacity
          style={[
            styles.saveBtn,
            (!value || saving) && styles.saveBtnDisabled
          ]}
          onPress={handleSavePress}
          disabled={!value || saving}
          activeOpacity={0.85}
        >
          {saving ? (
            <ActivityIndicator size="small" color={ownerTheme.accentText} />
          ) : (
            <Text style={styles.saveBtnText}>Save Location</Text>
          )}
        </TouchableOpacity>
      ) : null}

      {allowSkip ? (
        <TouchableOpacity
          style={styles.skipBtn}
          onPress={() => {
            onChange(null);
            onSkip?.();
          }}
          activeOpacity={0.8}
        >
          <Text style={styles.skipBtnText}>Skip for now</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10
  },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.accent
  },
  gpsBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  hintText: {
    fontSize: 11,
    color: ownerTheme.textSecondary,
    lineHeight: 16
  },
  mapWrap: {
    borderRadius: ownerTheme.radii.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: ownerTheme.borderStrong,
    backgroundColor: ownerTheme.background,
    position: 'relative'
  },
  unpinnedOverlay: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    right: 10,
    alignItems: 'center'
  },
  unpinnedText: {
    backgroundColor: 'rgba(18, 17, 16, 0.85)',
    color: ownerTheme.textPrimary,
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: ownerTheme.radii.pill
  },
  coordsRow: {
    flexDirection: 'row',
    gap: 8
  },
  coordBox: {
    flex: 1,
    backgroundColor: ownerTheme.background,
    borderRadius: ownerTheme.radii.sm,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    paddingHorizontal: 10,
    paddingVertical: 8
  },
  coordLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: ownerTheme.textMuted,
    letterSpacing: 0.5
  },
  coordValue: {
    fontSize: 13,
    fontWeight: '700',
    color: ownerTheme.textPrimary,
    marginTop: 2,
    fontVariant: ['tabular-nums']
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.dangerBg,
    borderWidth: 1,
    borderColor: ownerTheme.dangerBorder
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: ownerTheme.danger,
    fontWeight: '600'
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.successBg,
    borderWidth: 1,
    borderColor: ownerTheme.successBorder
  },
  successText: {
    flex: 1,
    fontSize: 12,
    color: ownerTheme.success,
    fontWeight: '700'
  },
  saveBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.accent
  },
  saveBtnDisabled: {
    opacity: 0.45
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  skipBtn: {
    alignItems: 'center',
    paddingVertical: 6
  },
  skipBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.textSecondary
  }
});
