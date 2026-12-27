import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  AppState,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { useResponsiveLayout, AppText, useTheme } from '@quickcut/ui';
import { PROMO_BANNERS, type PromoBannerAction, TRIMLY_COLORS } from '../../constants/homeRedesign';

interface PromoBannerCarouselProps {
  language?: Language;
  onPressBanner: (action: PromoBannerAction) => void;
}

export function PromoBannerCarousel({ language = 'en', onPressBanner }: PromoBannerCarouselProps) {
  const theme = useTheme();
  const { usableWidth, stack } = useResponsiveLayout();
  const [viewport, setViewport] = useState(usableWidth);
  const cardWidth = Math.max(1, viewport - 32);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const previousWidth = useRef(cardWidth);
  useEffect(() => {
    if (previousWidth.current !== cardWidth) {
      previousWidth.current = cardWidth;
      scrollRef.current?.scrollTo({ x: activeIndex * cardWidth, animated: false });
    }
  }, [activeIndex, cardWidth]);
  const [isInteracting, setIsInteracting] = useState(false);
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => {
        if (active) setReducedMotion(Boolean(enabled));
      })
      .catch(() => undefined);
    const sub = AppState.addEventListener('change', state => {
      setIsAppActive(state === 'active');
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (reducedMotion || isInteracting || !isAppActive || PROMO_BANNERS.length <= 1) {
      return;
    }
    const timer = setInterval(() => {
      setActiveIndex(prev => {
        const next = (prev + 1) % PROMO_BANNERS.length;
        scrollRef.current?.scrollTo({ x: next * cardWidth, animated: true });
        return next;
      });
    }, 5000);
    return () => clearInterval(timer);
  }, [cardWidth, isAppActive, isInteracting, reducedMotion]);

  const handleMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const idx = Math.round(e.nativeEvent.contentOffset.x / cardWidth);
    if (idx >= 0 && idx < PROMO_BANNERS.length) {
      setActiveIndex(idx);
    }
    setIsInteracting(false);
  };

  return (
    <View style={styles.wrapper} onLayout={e => setViewport(e.nativeEvent.layout.width)}>
      <ScrollView
        ref={scrollRef}
        horizontal
        snapToInterval={cardWidth}
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={() => setIsInteracting(true)}
        onMomentumScrollEnd={handleMomentumEnd}
        decelerationRate="fast"
        contentContainerStyle={styles.scrollContent}
      >
        {PROMO_BANNERS.map(banner => (
          <TouchableOpacity
            key={banner.id}
            style={[styles.card, { width: cardWidth }]}
            onPress={() => onPressBanner(banner.action)}
            activeOpacity={0.9}
          >
            <View style={styles.cardAccentOrb} />
            <View style={styles.textCol}>
              <AppText variant="subheading" weight="800" style={{ color: TRIMLY_COLORS.white }}>
                {language === 'ta' ? banner.titleTa : banner.titleEn}
              </AppText>
              <AppText variant="caption" style={{ color: '#E7DAC6' }}>
                {language === 'ta' ? banner.subtitleTa : banner.subtitleEn}
              </AppText>
              <View style={styles.ctaPill}>
                <AppText
                  variant="micro"
                  weight="800"
                  style={{ flexShrink: 1, color: TRIMLY_COLORS.darkBrown }}
                >
                  {language === 'ta' ? banner.ctaTa : banner.ctaEn}
                </AppText>
                <Ionicons name="arrow-forward" size={12} color={TRIMLY_COLORS.darkBrown} />
              </View>
            </View>
            {!stack ? (
              <View style={styles.iconCircle}>
                <Ionicons name={banner.icon} size={28} color={TRIMLY_COLORS.gold} />
              </View>
            ) : null}
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.dotsRow}>
        {PROMO_BANNERS.map((banner, idx) => (
          <View
            key={banner.id}
            style={[
              styles.dot,
              idx === activeIndex
                ? [
                    styles.dotActive,
                    { backgroundColor: theme.mode === 'dark' ? '#E4BA68' : TRIMLY_COLORS.darkBrown }
                  ]
                : [
                    styles.dotInactive,
                    { backgroundColor: theme.mode === 'dark' ? '#49372C' : '#D4C7B8' }
                  ]
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 8
  },
  scrollContent: {
    paddingHorizontal: 16
  },
  card: {
    backgroundColor: TRIMLY_COLORS.darkBrown,
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.goldBorder
  },
  cardAccentOrb: {
    position: 'absolute',
    right: -28,
    top: -28,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: TRIMLY_COLORS.goldSoft
  },
  textCol: {
    flex: 1,
    gap: 5
  },
  ctaPill: {
    alignSelf: 'flex-start',
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: TRIMLY_COLORS.gold,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5
  },
  iconCircle: {
    width: 58,
    height: 58,
    borderRadius: 20,
    backgroundColor: TRIMLY_COLORS.darkBrownCard,
    borderWidth: 1,
    borderColor: TRIMLY_COLORS.goldBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6
  },
  dot: {
    height: 6,
    borderRadius: 3
  },
  dotActive: {
    width: 18,
    backgroundColor: TRIMLY_COLORS.darkBrown
  },
  dotInactive: {
    width: 6,
    backgroundColor: '#D4C7B8'
  }
});
