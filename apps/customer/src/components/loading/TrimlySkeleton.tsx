import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  View,
  type ViewStyle
} from 'react-native';
import { useTheme } from '@quickcut/ui';
import { TRIMLY_LOADING_THEME } from './LoadingAnimationRegistry';

export interface TrimlySkeletonBlockProps {
  width?: number | `${number}%`;
  height: number;
  borderRadius?: number;
  style?: ViewStyle;
}

export function TrimlySkeletonBlock({
  width = '100%',
  height,
  borderRadius = 8,
  style
}: TrimlySkeletonBlockProps) {
  const theme = useTheme();
  const darkMode = theme.mode === 'dark';
  const pal = darkMode ? TRIMLY_LOADING_THEME.dark : TRIMLY_LOADING_THEME.light;
  const shimmer = useRef(new Animated.Value(0)).current;
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(v => {
        if (active) setReducedMotion(Boolean(v));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      shimmer.setValue(0.5);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, {
          toValue: 1,
          duration: 780,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        }),
        Animated.timing(shimmer, {
          toValue: 0,
          duration: 780,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [reducedMotion, shimmer]);

  const opacity = shimmer.interpolate({ inputRange: [0, 1], outputRange: [0.48, 0.96] });

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: pal.skeletonBase,
          opacity
        },
        style
      ]}
    />
  );
}

/**
 * Rich Home skeleton matching Customer Home dimensions:
 * location header, search bar, service categories, nearby salon cards,
 * fastest available salons, salon logos, cover images, ratings & wait times.
 */
export function TrimlyHomeSkeleton() {
  const theme = useTheme();
  const darkMode = theme.mode === 'dark';
  const pal = darkMode ? TRIMLY_LOADING_THEME.dark : TRIMLY_LOADING_THEME.light;

  return (
    <View
      style={styles.container}
      accessibilityRole="progressbar"
      accessibilityLabel="Loading salons"
    >
      {/* Location header + search bar placeholder */}
      <View style={styles.headerBlock}>
        <View style={styles.rowBetween}>
          <View style={styles.locRow}>
            <TrimlySkeletonBlock width={28} height={28} borderRadius={14} />
            <View style={{ gap: 5 }}>
              <TrimlySkeletonBlock width={118} height={14} borderRadius={6} />
              <TrimlySkeletonBlock width={82} height={10} borderRadius={5} />
            </View>
          </View>
          <TrimlySkeletonBlock width={36} height={36} borderRadius={18} />
        </View>
        <TrimlySkeletonBlock width="100%" height={46} borderRadius={14} />
      </View>

      {/* Promo banner skeleton */}
      <TrimlySkeletonBlock width="100%" height={132} borderRadius={18} />

      {/* 4x2 Service categories skeleton */}
      <View style={styles.grid}>
        {Array.from({ length: 8 }).map((_, idx) => (
          <View key={`cat-skel-${idx}`} style={styles.catItem}>
            <TrimlySkeletonBlock width={56} height={56} borderRadius={18} />
            <TrimlySkeletonBlock width={48} height={10} borderRadius={5} />
          </View>
        ))}
      </View>

      {/* Fastest Available Salons row */}
      <View style={styles.sectionHeaderRow}>
        <TrimlySkeletonBlock width={166} height={16} borderRadius={8} />
        <TrimlySkeletonBlock width={52} height={12} borderRadius={6} />
      </View>
      <View style={styles.cardRow}>
        {[0, 1].map(idx => (
          <View
            key={`fast-skel-${idx}`}
            style={[styles.hCard, { backgroundColor: pal.surface, borderColor: pal.border }]}
          >
            <View style={styles.coverWrap}>
              <TrimlySkeletonBlock width="100%" height={112} borderRadius={0} />
              <View style={styles.logoOverlay}>
                <TrimlySkeletonBlock width={34} height={34} borderRadius={17} />
              </View>
            </View>
            <View style={styles.cardBody}>
              <TrimlySkeletonBlock width="80%" height={14} borderRadius={7} />
              <View style={styles.metaRow}>
                <TrimlySkeletonBlock width={48} height={12} borderRadius={6} />
                <TrimlySkeletonBlock width={68} height={12} borderRadius={6} />
              </View>
              <TrimlySkeletonBlock width="58%" height={11} borderRadius={5} />
            </View>
          </View>
        ))}
      </View>

      {/* Nearby Salons vertical cards */}
      <View style={styles.sectionHeaderRow}>
        <TrimlySkeletonBlock width={132} height={16} borderRadius={8} />
        <TrimlySkeletonBlock width={58} height={12} borderRadius={6} />
      </View>
      {[0, 1].map(idx => (
        <View
          key={`near-skel-${idx}`}
          style={[styles.vCard, { backgroundColor: pal.surface, borderColor: pal.border }]}
        >
          <TrimlySkeletonBlock width={72} height={72} borderRadius={14} />
          <View style={styles.vCardMeta}>
            <TrimlySkeletonBlock width="72%" height={14} borderRadius={7} />
            <TrimlySkeletonBlock width="48%" height={11} borderRadius={5} />
            <View style={styles.metaRow}>
              <TrimlySkeletonBlock width={52} height={18} borderRadius={9} />
              <TrimlySkeletonBlock width={76} height={18} borderRadius={9} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 16
  },
  headerBlock: {
    gap: 12
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  locRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 14
  },
  catItem: {
    width: '23%',
    alignItems: 'center',
    gap: 6
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  cardRow: {
    flexDirection: 'row',
    gap: 12
  },
  hCard: {
    width: 232,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden'
  },
  coverWrap: {
    position: 'relative',
    height: 112
  },
  logoOverlay: {
    position: 'absolute',
    left: 10,
    bottom: 8
  },
  cardBody: {
    padding: 12,
    gap: 8
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  vCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1
  },
  vCardMeta: {
    flex: 1,
    gap: 7
  }
});
