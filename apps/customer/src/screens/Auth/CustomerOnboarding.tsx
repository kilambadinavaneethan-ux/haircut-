import { useResponsiveLayout } from '@quickcut/ui';
import React, { ComponentRef, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AUTH_COLORS, AUTH_TIMINGS, TRIMLY_AUTH_LOGO_TRANSPARENT } from './authTheme';
import { triggerLightHaptic } from './AuthMotionPrimitives';

interface CustomerOnboardingProps {
  reducedMotion?: boolean;
  onComplete: () => void;
}

const SLIDES = [
  {
    key: 'discover',
    title: 'Your perfect salon, nearby.',
    description: 'Explore nearby salons, compare services and find the right stylist for you.'
  },
  {
    key: 'queue',
    title: 'Your time matters.',
    description: 'Join a live queue or book an appointment before you arrive.'
  },
  {
    key: 'rewards',
    title: 'Every visit can be rewarding.',
    description: 'Share your experience and earn eligible Trimly rewards for future visits.'
  }
] as const;

export function CustomerOnboarding({ reducedMotion = false, onComplete }: CustomerOnboardingProps) {
  const { usableWidth: width, short, gutter } = useResponsiveLayout();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollX = useRef(new Animated.Value(0)).current;
  const floatAnim = useRef(new Animated.Value(0)).current;
  const [pageIndex, setPageIndex] = useState(0);

  useEffect(() => {
    if (reducedMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true
        })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [floatAnim, reducedMotion]);

  const floatY = floatAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -8]
  });

  const previousWidth = useRef(width);
  useEffect(() => {
    if (previousWidth.current !== width) {
      previousWidth.current = width;
      scrollRef.current?.scrollTo({ x: pageIndex * width, animated: false });
    }
  }, [width, pageIndex]);
  const isLast = pageIndex === SLIDES.length - 1;

  const goToNext = () => {
    triggerLightHaptic(!reducedMotion);
    if (isLast) {
      onComplete();
      return;
    }
    const next = pageIndex + 1;
    scrollRef.current?.scrollTo({ x: next * width, animated: !reducedMotion });
    setPageIndex(next);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar style="dark" />

      <View style={styles.header}>
        <View style={styles.miniBrand}>
          <View style={styles.miniLogoBox}>
            <Image
              source={TRIMLY_AUTH_LOGO_TRANSPARENT}
              style={styles.miniLogoImg}
              resizeMode="contain"
            />
          </View>
          <Text style={styles.miniBrandText}>Trimly</Text>
        </View>

        {!isLast ? (
          <TouchableOpacity
            onPress={onComplete}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
          >
            <Text style={styles.skipText}>Skip</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 38 }} />
        )}
      </View>

      <Animated.ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
          useNativeDriver: false
        })}
        onMomentumScrollEnd={e => {
          const nextIdx = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width));
          setPageIndex(Math.max(0, Math.min(SLIDES.length - 1, nextIdx)));
        }}
      >
        {SLIDES.map((slide, idx) => (
          <ScrollView
            key={slide.key}
            style={{ width, flexGrow: 0, flexShrink: 0 }}
            contentContainerStyle={[styles.slide, { paddingHorizontal: gutter }]}
            nestedScrollEnabled
          >
            <View style={styles.illustrationZone}>
              <View style={styles.outerHalo} />
              <Animated.View
                style={{ transform: [{ translateY: floatY }], width: '100%', alignItems: 'center' }}
              >
                {idx === 0 ? <DiscoverIllustration /> : null}
                {idx === 1 ? <QueueIllustration /> : null}
                {idx === 2 ? <RewardsIllustration /> : null}
              </Animated.View>
            </View>

            <View style={styles.copyBlock}>
              <Text style={styles.title}>{slide.title}</Text>
              <Text style={styles.description}>{slide.description}</Text>
            </View>
          </ScrollView>
        ))}
      </Animated.ScrollView>

      <View style={[styles.footer, short && { paddingVertical: 6 }]}>
        <View style={styles.dotsRow}>
          {SLIDES.map((slide, idx) => {
            const inputRange = [(idx - 1) * width, idx * width, (idx + 1) * width];
            const dotWidth = scrollX.interpolate({
              inputRange,
              outputRange: [8, 26, 8],
              extrapolate: 'clamp'
            });
            const dotOpacity = scrollX.interpolate({
              inputRange,
              outputRange: [0.35, 1, 0.35],
              extrapolate: 'clamp'
            });
            return (
              <Animated.View
                key={slide.key}
                style={[styles.dot, { width: dotWidth, opacity: dotOpacity }]}
              />
            );
          })}
        </View>

        <TouchableOpacity
          onPress={goToNext}
          activeOpacity={0.86}
          accessibilityRole="button"
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryBtnText}>{isLast ? 'Get Started' : 'Next'}</Text>
          <Ionicons name="arrow-forward" size={18} color={AUTH_COLORS.softGold} />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

function DiscoverIllustration() {
  return (
    <View style={styles.visualStack}>
      <View style={styles.salonCardPrimary}>
        <View style={styles.salonRowTop}>
          <View style={styles.salonPinBox}>
            <Ionicons name="location" size={18} color={AUTH_COLORS.premiumGold} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardHeading}>Nearby Curated Salon</Text>
            <Text style={styles.cardSub}>0.8 km away • Open now</Text>
          </View>
          <View style={styles.ratingBadge}>
            <Ionicons name="star" size={12} color={AUTH_COLORS.darkChocolate} />
            <Text style={styles.ratingText}>4.9</Text>
          </View>
        </View>
        <View style={styles.chipRow}>
          <View style={styles.miniChip}>
            <Text style={styles.miniChipText}>Haircut</Text>
          </View>
          <View style={styles.miniChip}>
            <Text style={styles.miniChipText}>Beard Care</Text>
          </View>
          <View style={styles.miniChip}>
            <Text style={styles.miniChipText}>Styling</Text>
          </View>
        </View>
      </View>

      <View style={styles.floatingPinBadge}>
        <Ionicons name="cut-outline" size={14} color={AUTH_COLORS.darkChocolate} />
        <Text style={styles.floatingPinText}>Verified stylists near you</Text>
      </View>
    </View>
  );
}

function QueueIllustration() {
  return (
    <View style={styles.visualStack}>
      <View style={styles.queueCard}>
        <View style={styles.queueTop}>
          <Text style={styles.queueEyebrow}>LIVE QUEUE TOKEN</Text>
          <View style={styles.liveDotRow}>
            <View style={styles.liveDot} />
            <Text style={styles.liveLabel}>Active</Text>
          </View>
        </View>
        <Text style={styles.tokenNumber}>#04</Text>
        <View style={styles.queueMetaRow}>
          <View style={styles.queueMetaItem}>
            <Ionicons name="time-outline" size={16} color={AUTH_COLORS.premiumGold} />
            <Text style={styles.queueMetaText}>~12 min wait</Text>
          </View>
          <View style={styles.queueMetaItem}>
            <Ionicons name="calendar-outline" size={16} color={AUTH_COLORS.premiumGold} />
            <Text style={styles.queueMetaText}>Or book slot</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function RewardsIllustration() {
  return (
    <View style={styles.visualStack}>
      <View style={styles.walletCard}>
        <View style={styles.walletTop}>
          <Text style={styles.walletEyebrow}>TRIMLY REWARDS</Text>
          <Image
            source={TRIMLY_AUTH_LOGO_TRANSPARENT}
            style={styles.walletLogo}
            resizeMode="contain"
          />
        </View>
        <Text style={styles.walletHeadline}>Every visit counts</Text>
        <Text style={styles.walletSub}>
          Rate completed services & unlock eligible Trimly credits for future bookings.
        </Text>
        <View style={styles.walletAccentLine} />
        <Image
          pointerEvents="none"
          source={TRIMLY_AUTH_LOGO_TRANSPARENT}
          style={styles.walletWatermark}
          resizeMode="contain"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: AUTH_COLORS.creamBg
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 10,
    paddingBottom: 6
  },
  miniBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  miniLogoBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: AUTH_COLORS.darkChocolate,
    alignItems: 'center',
    justifyContent: 'center'
  },
  miniLogoImg: {
    width: 22,
    height: 22
  },
  miniBrandText: {
    fontSize: 17,
    fontWeight: '800',
    color: AUTH_COLORS.darkChocolate,
    letterSpacing: 0.4
  },
  skipText: {
    fontSize: 14,
    fontWeight: '700',
    color: AUTH_COLORS.secondaryText
  },
  slide: {
    flexGrow: 1,
    paddingVertical: 16,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    paddingHorizontal: 24,
    justifyContent: 'center'
  },
  illustrationZone: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 270,
    marginBottom: 24,
    position: 'relative'
  },
  outerHalo: {
    position: 'absolute',
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: AUTH_COLORS.goldSubtle,
    borderWidth: 1,
    borderColor: AUTH_COLORS.goldMuted
  },
  visualStack: {
    width: '100%',
    maxWidth: 310,
    alignItems: 'center',
    gap: 12
  },
  salonCardPrimary: {
    width: '100%',
    backgroundColor: AUTH_COLORS.white,
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: AUTH_COLORS.borderNeutral,
    shadowColor: '#28130F',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 18,
    elevation: 5
  },
  salonRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14
  },
  salonPinBox: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: AUTH_COLORS.darkChocolate,
    alignItems: 'center',
    justifyContent: 'center'
  },
  cardHeading: {
    fontSize: 15,
    fontWeight: '800',
    color: AUTH_COLORS.primaryText
  },
  cardSub: {
    fontSize: 12,
    color: AUTH_COLORS.secondaryText,
    marginTop: 2
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: AUTH_COLORS.softGold,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10
  },
  ratingText: {
    fontSize: 12,
    fontWeight: '800',
    color: AUTH_COLORS.darkChocolate
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8
  },
  miniChip: {
    backgroundColor: AUTH_COLORS.creamSurface,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999
  },
  miniChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: AUTH_COLORS.darkChocolate
  },
  floatingPinBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: AUTH_COLORS.softGold,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999
  },
  floatingPinText: {
    fontSize: 12,
    fontWeight: '700',
    color: AUTH_COLORS.darkChocolate
  },
  queueCard: {
    width: '100%',
    backgroundColor: AUTH_COLORS.darkChocolate,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: AUTH_COLORS.goldMuted,
    shadowColor: '#28130F',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.24,
    shadowRadius: 20,
    elevation: 6
  },
  queueTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8
  },
  queueEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: AUTH_COLORS.softGold,
    letterSpacing: 1.2
  },
  liveDotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#4ADE80'
  },
  liveLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: AUTH_COLORS.white
  },
  tokenNumber: {
    fontSize: 48,
    fontWeight: '800',
    color: AUTH_COLORS.premiumGold,
    letterSpacing: 1,
    marginBottom: 14
  },
  queueMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: 'rgba(226, 183, 104, 0.2)',
    paddingTop: 12
  },
  queueMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  queueMetaText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: AUTH_COLORS.creamBg
  },
  walletCard: {
    width: '100%',
    backgroundColor: AUTH_COLORS.darkChocolate,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1.2,
    borderColor: AUTH_COLORS.premiumGold,
    overflow: 'hidden',
    shadowColor: '#28130F',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.24,
    shadowRadius: 20,
    elevation: 6
  },
  walletTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18
  },
  walletEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: AUTH_COLORS.softGold
  },
  walletLogo: {
    width: 34,
    height: 34
  },
  walletHeadline: {
    fontSize: 22,
    fontWeight: '800',
    color: AUTH_COLORS.white,
    marginBottom: 6
  },
  walletSub: {
    fontSize: 12.5,
    lineHeight: 18,
    color: AUTH_COLORS.softGold,
    maxWidth: '88%'
  },
  walletAccentLine: {
    marginTop: 18,
    width: 64,
    height: 3,
    borderRadius: 2,
    backgroundColor: AUTH_COLORS.premiumGold
  },
  walletWatermark: {
    position: 'absolute',
    right: -18,
    bottom: -22,
    width: 118,
    height: 118,
    opacity: 0.1
  },
  copyBlock: {
    alignItems: 'center',
    paddingHorizontal: 10
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: AUTH_COLORS.primaryText,
    textAlign: 'center',
    marginBottom: 12,
    letterSpacing: -0.2
  },
  description: {
    fontSize: 15,
    lineHeight: 22,
    color: AUTH_COLORS.secondaryText,
    textAlign: 'center'
  },
  footer: {
    paddingHorizontal: 24,
    paddingBottom: 16,
    gap: 18
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7
  },
  dot: {
    height: 7,
    borderRadius: 4,
    backgroundColor: AUTH_COLORS.darkChocolate
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 56,
    borderRadius: 16,
    backgroundColor: AUTH_COLORS.darkChocolate,
    shadowColor: '#28130F',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 4
  },
  primaryBtnText: {
    flexShrink: 1,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
    color: AUTH_COLORS.creamBg
  }
});

// Keep transition timing export used for consistency checks
export const ONBOARDING_TRANSITION_MS = AUTH_TIMINGS.pageTransitionMs;
