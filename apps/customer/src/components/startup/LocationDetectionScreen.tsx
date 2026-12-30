import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { AppText } from '@quickcut/ui';
import { customerHomeT, TRIMLY_COLORS } from '../../constants/homeRedesign';

export type LocationDetectionPhase =
  'detecting' | 'confirmed' | 'prompt' | 'denied' | 'gps_off' | 'timeout' | 'offline';

interface LocationDetectionScreenProps {
  phase: LocationDetectionPhase;
  language?: Language;
  detectedArea?: string;
  detectedCityDistrict?: string;
  onUseCurrentLocation: () => void;
  onChooseManually: () => void;
  onEnableLocation: () => void;
  onRetry: () => void;
}

export function LocationDetectionScreen({
  phase,
  language = 'en',
  detectedArea,
  detectedCityDistrict,
  onUseCurrentLocation,
  onChooseManually,
  onEnableLocation,
  onRetry
}: LocationDetectionScreenProps) {
  const [reducedMotion, setReducedMotion] = useState(false);

  const pinFloat = useRef(new Animated.Value(0)).current;
  const wave1 = useRef(new Animated.Value(0)).current;
  const wave2 = useRef(new Animated.Value(0)).current;
  const wave3 = useRef(new Animated.Value(0)).current;
  const confirmOpacity = useRef(new Animated.Value(0)).current;
  const confirmSlide = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => {
        if (active) setReducedMotion(Boolean(enabled));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (reducedMotion || (phase !== 'detecting' && phase !== 'confirmed')) {
      pinFloat.setValue(0);
      return;
    }

    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pinFloat, {
          toValue: -9,
          duration: 950,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        }),
        Animated.timing(pinFloat, {
          toValue: 0,
          duration: 950,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        })
      ])
    );

    const makeWave = (anim: Animated.Value, delayMs: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delayMs),
          Animated.timing(anim, {
            toValue: 1,
            duration: 2100,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true
          }),
          Animated.timing(anim, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true
          })
        ])
      );

    const w1 = makeWave(wave1, 0);
    const w2 = makeWave(wave2, 700);
    const w3 = makeWave(wave3, 1400);

    floatLoop.start();
    w1.start();
    w2.start();
    w3.start();

    return () => {
      floatLoop.stop();
      w1.stop();
      w2.stop();
      w3.stop();
    };
  }, [phase, pinFloat, reducedMotion, wave1, wave2, wave3]);

  useEffect(() => {
    if (phase === 'confirmed') {
      confirmOpacity.setValue(0);
      confirmSlide.setValue(12);
      Animated.parallel([
        Animated.timing(confirmOpacity, {
          toValue: 1,
          duration: reducedMotion ? 100 : 320,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        }),
        Animated.timing(confirmSlide, {
          toValue: 0,
          duration: reducedMotion ? 100 : 320,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        })
      ]).start();
    }
  }, [confirmOpacity, confirmSlide, phase, reducedMotion]);

  const renderWave = (anim: Animated.Value, key: string) => {
    const scale = anim.interpolate({ inputRange: [0, 1], outputRange: [0.45, 2.35] });
    const opacity = anim.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.55, 0.35, 0] });
    return (
      <Animated.View
        key={key}
        pointerEvents="none"
        style={[
          styles.rippleWave,
          {
            opacity,
            transform: [{ scale }]
          }
        ]}
      />
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {/* Subtle original illustrated street map background */}
      <View pointerEvents="none" style={styles.streetMapLayer}>
        <View style={[styles.roadH, { top: '18%' }]} />
        <View style={[styles.roadH, styles.roadPrimary, { top: '42%' }]} />
        <View style={[styles.roadH, { top: '68%' }]} />
        <View style={[styles.roadH, { top: '84%' }]} />
        <View style={[styles.roadV, { left: '16%' }]} />
        <View style={[styles.roadV, styles.roadPrimaryV, { left: '49%' }]} />
        <View style={[styles.roadV, { left: '78%' }]} />
        <View
          style={[styles.roadDiag, { top: '26%', left: '-12%', transform: [{ rotate: '24deg' }] }]}
        />
        <View
          style={[styles.roadDiag, { top: '56%', left: '10%', transform: [{ rotate: '-18deg' }] }]}
        />
        <View style={[styles.cityBlock, { top: '22%', left: '21%', width: 88, height: 56 }]} />
        <View style={[styles.cityBlock, { top: '47%', left: '55%', width: 92, height: 64 }]} />
        <View style={[styles.cityBlock, { top: '71%', left: '22%', width: 78, height: 48 }]} />
      </View>

      {/* Center Pin + Expanding Ripples */}
      <View style={styles.pinStage}>
        {renderWave(wave1, 'w1')}
        {renderWave(wave2, 'w2')}
        {renderWave(wave3, 'w3')}
        <View style={styles.pinShadow} />
        <Animated.View style={[styles.pinWrap, { transform: [{ translateY: pinFloat }] }]}>
          <View style={styles.pinBadge}>
            <Ionicons
              name={phase === 'confirmed' ? 'checkmark' : 'location'}
              size={34}
              color={TRIMLY_COLORS.darkBrown}
            />
          </View>
          <View style={styles.pinTip} />
        </Animated.View>
      </View>

      {/* Status & Actions */}
      <View style={styles.copySection}>
        {phase === 'detecting' ? (
          <>
            <AppText
              variant="heading"
              weight="700"
              align="center"
              style={{ color: TRIMLY_COLORS.white }}
            >
              {customerHomeT('finding_salons_near_you', language)}
            </AppText>
            <AppText
              variant="caption"
              weight="600"
              align="center"
              style={[styles.subCopy, { color: TRIMLY_COLORS.gold }]}
            >
              Trimmly • {language === 'ta' ? 'அருகிலுள்ள சலூன்கள்' : 'Smart Salon Discovery'}
            </AppText>
            <TouchableOpacity onPress={onChooseManually} style={styles.linkBtn} activeOpacity={0.8}>
              <AppText variant="caption" weight="700" style={{ color: TRIMLY_COLORS.gold }}>
                {customerHomeT('choose_manually', language)}
              </AppText>
            </TouchableOpacity>
          </>
        ) : null}

        {phase === 'confirmed' ? (
          <Animated.View
            style={[
              styles.confirmedBox,
              { opacity: confirmOpacity, transform: [{ translateY: confirmSlide }] }
            ]}
          >
            <View style={styles.confirmedTagRow}>
              <Ionicons name="location" size={14} color={TRIMLY_COLORS.gold} />
              <AppText variant="caption" weight="700" style={{ color: TRIMLY_COLORS.gold }}>
                {customerHomeT('finding_salons_near', language)}
              </AppText>
            </View>
            <AppText
              variant="display"
              weight="800"
              align="center"
              style={[styles.confirmedArea, { color: TRIMLY_COLORS.white }]}
            >
              {detectedArea || 'Current Location'}
            </AppText>
            {detectedCityDistrict ? (
              <AppText variant="body" align="center" style={{ color: '#DFD3C3' }}>
                {detectedCityDistrict}
              </AppText>
            ) : null}
          </Animated.View>
        ) : null}

        {phase === 'prompt' ? (
          <View style={styles.actionCard}>
            <AppText
              variant="subheading"
              weight="700"
              align="center"
              style={{ color: TRIMLY_COLORS.white }}
            >
              {customerHomeT('choose_your_location', language)}
            </AppText>
            <AppText
              variant="caption"
              align="center"
              style={[styles.actionBody, { color: '#DFD3C3' }]}
            >
              {customerHomeT('location_prompt_desc', language)}
            </AppText>
            <TouchableOpacity
              style={styles.primaryGoldBtn}
              onPress={onUseCurrentLocation}
              activeOpacity={0.85}
            >
              <Ionicons name="locate" size={18} color={TRIMLY_COLORS.darkBrown} />
              <AppText variant="body" weight="800" style={{ color: TRIMLY_COLORS.darkBrown }}>
                {customerHomeT('use_current_location', language)}
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.secondaryOutlineBtn}
              onPress={onChooseManually}
              activeOpacity={0.85}
            >
              <AppText variant="body" weight="700" style={{ color: TRIMLY_COLORS.gold }}>
                {customerHomeT('choose_manually', language)}
              </AppText>
            </TouchableOpacity>
          </View>
        ) : null}

        {phase === 'gps_off' ? (
          <View style={styles.actionCard}>
            <AppText
              variant="subheading"
              weight="700"
              align="center"
              style={{ color: TRIMLY_COLORS.white }}
            >
              {customerHomeT('location_services_off', language)}
            </AppText>
            <AppText
              variant="caption"
              align="center"
              style={[styles.actionBody, { color: '#DFD3C3' }]}
            >
              {customerHomeT('location_prompt_desc', language)}
            </AppText>
            <TouchableOpacity
              style={styles.primaryGoldBtn}
              onPress={onEnableLocation}
              activeOpacity={0.85}
            >
              <Ionicons name="settings-outline" size={18} color={TRIMLY_COLORS.darkBrown} />
              <AppText variant="body" weight="800" style={{ color: TRIMLY_COLORS.darkBrown }}>
                {customerHomeT('enable_location', language)}
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.secondaryOutlineBtn}
              onPress={onChooseManually}
              activeOpacity={0.85}
            >
              <AppText variant="body" weight="700" style={{ color: TRIMLY_COLORS.gold }}>
                {customerHomeT('choose_manually', language)}
              </AppText>
            </TouchableOpacity>
          </View>
        ) : null}

        {phase === 'denied' ? (
          <View style={styles.actionCard}>
            <AppText
              variant="subheading"
              weight="700"
              align="center"
              style={{ color: TRIMLY_COLORS.white }}
            >
              {customerHomeT('choose_your_location', language)}
            </AppText>
            <AppText
              variant="caption"
              align="center"
              style={[styles.actionBody, { color: '#DFD3C3' }]}
            >
              {customerHomeT('location_permission_denied', language)}
            </AppText>
            <TouchableOpacity
              style={styles.primaryGoldBtn}
              onPress={onChooseManually}
              activeOpacity={0.85}
            >
              <Ionicons name="search" size={18} color={TRIMLY_COLORS.darkBrown} />
              <AppText variant="body" weight="800" style={{ color: TRIMLY_COLORS.darkBrown }}>
                {customerHomeT('choose_manually', language)}
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.secondaryOutlineBtn}
              onPress={onEnableLocation}
              activeOpacity={0.85}
            >
              <AppText variant="body" weight="700" style={{ color: TRIMLY_COLORS.gold }}>
                {customerHomeT('enable_location', language)}
              </AppText>
            </TouchableOpacity>
          </View>
        ) : null}

        {phase === 'timeout' || phase === 'offline' ? (
          <View style={styles.actionCard}>
            <AppText
              variant="subheading"
              weight="700"
              align="center"
              style={{ color: TRIMLY_COLORS.white }}
            >
              {phase === 'offline'
                ? customerHomeT('offline_message', language)
                : customerHomeT('location_timeout', language)}
            </AppText>
            <TouchableOpacity style={styles.primaryGoldBtn} onPress={onRetry} activeOpacity={0.85}>
              <Ionicons name="refresh" size={18} color={TRIMLY_COLORS.darkBrown} />
              <AppText variant="body" weight="800" style={{ color: TRIMLY_COLORS.darkBrown }}>
                {customerHomeT('retry', language)}
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.secondaryOutlineBtn}
              onPress={onChooseManually}
              activeOpacity={0.85}
            >
              <AppText variant="body" weight="700" style={{ color: TRIMLY_COLORS.gold }}>
                {customerHomeT('choose_manually', language)}
              </AppText>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#381B15',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24
  },
  streetMapLayer: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
    opacity: 0.28
  },
  roadH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: 'rgba(201, 169, 104, 0.35)'
  },
  roadPrimary: {
    height: 4,
    backgroundColor: 'rgba(201, 169, 104, 0.55)'
  },
  roadV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: 'rgba(201, 169, 104, 0.35)'
  },
  roadPrimaryV: {
    width: 4,
    backgroundColor: 'rgba(201, 169, 104, 0.5)'
  },
  roadDiag: {
    position: 'absolute',
    width: '130%',
    height: 2,
    backgroundColor: 'rgba(201, 169, 104, 0.25)'
  },
  cityBlock: {
    position: 'absolute',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(201, 169, 104, 0.25)',
    backgroundColor: 'rgba(40, 21, 12, 0.45)'
  },
  pinStage: {
    width: 180,
    height: 180,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18
  },
  rippleWave: {
    position: 'absolute',
    width: 86,
    height: 86,
    borderRadius: 43,
    borderWidth: 2,
    borderColor: TRIMLY_COLORS.gold,
    backgroundColor: 'rgba(201, 169, 104, 0.12)'
  },
  pinShadow: {
    position: 'absolute',
    bottom: 36,
    width: 38,
    height: 10,
    borderRadius: 19,
    backgroundColor: 'rgba(0, 0, 0, 0.36)'
  },
  pinWrap: {
    alignItems: 'center'
  },
  pinBadge: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: TRIMLY_COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#F5E4BF'
  },
  pinTip: {
    width: 0,
    height: 0,
    marginTop: -4,
    borderLeftWidth: 12,
    borderRightWidth: 12,
    borderTopWidth: 16,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: TRIMLY_COLORS.gold
  },
  copySection: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center'
  },
  subCopy: {
    marginTop: 8
  },
  linkBtn: {
    marginTop: 18,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.goldBorder
  },
  confirmedBox: {
    alignItems: 'center',
    gap: 6
  },
  confirmedTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  confirmedArea: {
    fontSize: 28,
    lineHeight: 34
  },
  actionCard: {
    width: '100%',
    backgroundColor: TRIMLY_COLORS.darkBrownDeep,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.goldBorder,
    padding: 18,
    gap: 12
  },
  actionBody: {
    lineHeight: 19
  },
  primaryGoldBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: TRIMLY_COLORS.gold,
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 16
  },
  secondaryOutlineBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.goldBorder,
    paddingVertical: 12,
    paddingHorizontal: 16
  }
});
