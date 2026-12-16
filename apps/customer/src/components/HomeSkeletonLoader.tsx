import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View } from 'react-native';
import { TRIMLY_COLORS } from '../constants/homeRedesign';

export function HomeSkeletonLoader() {
  const pulse = useRef(new Animated.Value(0.45)).current;
  const [reducedMotion, setReducedMotion] = useState(false);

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
    if (reducedMotion) {
      pulse.setValue(0.7);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.95,
          duration: 750,
          useNativeDriver: true
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 750,
          useNativeDriver: true
        })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reducedMotion]);

  return (
    <View style={styles.container}>
      {/* Banner skeleton */}
      <Animated.View style={[styles.banner, { opacity: pulse }]} />

      {/* Category grid skeleton (4x2) */}
      <View style={styles.grid}>
        {Array.from({ length: 8 }).map((_, idx) => (
          <View key={`cat-skel-${idx}`} style={styles.catItem}>
            <Animated.View style={[styles.catCircle, { opacity: pulse }]} />
            <Animated.View style={[styles.catLabel, { opacity: pulse }]} />
          </View>
        ))}
      </View>

      {/* Section title skeleton */}
      <Animated.View style={[styles.sectionTitle, { opacity: pulse }]} />

      {/* Horizontal salon card skeletons */}
      <View style={styles.cardRow}>
        {[0, 1].map(idx => (
          <View key={`card-skel-${idx}`} style={styles.card}>
            <Animated.View style={[styles.cardPhoto, { opacity: pulse }]} />
            <View style={styles.cardBody}>
              <Animated.View style={[styles.cardLineLg, { opacity: pulse }]} />
              <Animated.View style={[styles.cardLineSm, { opacity: pulse }]} />
              <Animated.View style={[styles.cardLineMd, { opacity: pulse }]} />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 18
  },
  banner: {
    height: 132,
    borderRadius: 18,
    backgroundColor: TRIMLY_COLORS.skeletonBase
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
  catCircle: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: TRIMLY_COLORS.skeletonBase
  },
  catLabel: {
    width: 48,
    height: 10,
    borderRadius: 5,
    backgroundColor: TRIMLY_COLORS.skeletonBase
  },
  sectionTitle: {
    width: 148,
    height: 16,
    borderRadius: 8,
    backgroundColor: TRIMLY_COLORS.skeletonBase
  },
  cardRow: {
    flexDirection: 'row',
    gap: 12
  },
  card: {
    width: 232,
    borderRadius: 18,
    backgroundColor: TRIMLY_COLORS.white,
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.border,
    overflow: 'hidden'
  },
  cardPhoto: {
    height: 112,
    backgroundColor: TRIMLY_COLORS.skeletonBase
  },
  cardBody: {
    padding: 12,
    gap: 8
  },
  cardLineLg: {
    width: '82%',
    height: 14,
    borderRadius: 7,
    backgroundColor: TRIMLY_COLORS.skeletonBase
  },
  cardLineSm: {
    width: '54%',
    height: 11,
    borderRadius: 6,
    backgroundColor: TRIMLY_COLORS.skeletonBase
  },
  cardLineMd: {
    width: '68%',
    height: 11,
    borderRadius: 6,
    backgroundColor: TRIMLY_COLORS.skeletonBase
  }
});
