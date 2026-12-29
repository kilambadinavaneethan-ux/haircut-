import React, { useEffect, useRef, useState } from 'react';
import { Animated, AppState, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import type { Language } from '@quickcut/shared';
import { AppText, useResponsiveLayout, useTheme } from '@quickcut/ui';
import { PROMO_BANNERS, type PromoBannerAction } from '../../constants/homeRedesign';
import { useTrimlyAnimationsOptional } from '../animations';
import { TrimlyLogo } from '../Brand';
import { photos } from '../Editorial';

interface Props {
  language: Language;
  enabled: readonly PromoBannerAction[];
  paused: boolean;
  onPressBanner: (action: PromoBannerAction) => void;
  onActiveChange: (action: PromoBannerAction) => void;
}

const GAP = 12;
const ROTATION_MS = 5600;
const tones = {
  nearby: { base: '#321912', accent: '#E7BB68' },
  fastest: { base: '#53290E', accent: '#FFD08B' },
  beauty: { base: '#592E2C', accent: '#FFD7CA' },
  appointments: { base: '#412634', accent: '#EDD8F7' },
  stylists: { base: '#30251B', accent: '#D6E6BE' },
  wallet: { base: '#392013', accent: '#F7CF7B' }
};

function WalletArtwork({ size }: { size: number }) {
  return (
    <View style={[styles.wallet, { width: size, height: size * 0.71 }]}>
      <View style={styles.card} />
      <View style={styles.pocket}>
        <View style={styles.stitch} />
        <TrimlyLogo size={size * 0.32} tintColor="#592A14" accessibilityLabel="" />
      </View>
      <View style={styles.clasp}>
        <View style={styles.stud} />
      </View>
    </View>
  );
}

function Indicator({
  selected,
  motion,
  color
}: {
  selected: boolean;
  motion: boolean;
  color: string;
}) {
  const scale = useRef(new Animated.Value(selected ? 2.8 : 1)).current;
  useEffect(() => {
    const target = selected ? 2.8 : 1;
    if (!motion) {
      scale.setValue(target);
      return;
    }
    const change = Animated.timing(scale, {
      toValue: target,
      duration: 210,
      useNativeDriver: true,
      isInteraction: false
    });
    change.start();
    return () => change.stop();
  }, [selected, motion, scale]);
  return (
    <Animated.View
      style={[
        styles.dot,
        { backgroundColor: color, opacity: selected ? 1 : 0.35, transform: [{ scaleX: scale }] }
      ]}
    />
  );
}

export function PromoBannerCarousel({
  language,
  enabled,
  paused,
  onPressBanner,
  onActiveChange
}: Props) {
  const theme = useTheme();
  const { gutter, usableWidth, fontScale } = useResponsiveLayout();
  const activeDot = theme.mode === 'dark' ? '#E7BB68' : '#684333';
  const motion = useTrimlyAnimationsOptional()?.animationsActive ?? false;
  const [width, setWidth] = useState(usableWidth);
  const [index, setIndex] = useState(0);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [touching, setTouching] = useState(false);
  const scroll = useRef<React.ElementRef<typeof ScrollView>>(null);
  const progress = useRef(new Animated.Value(0)).current;
  const cursor = useRef(0);
  const forward = useRef(true);
  const banners = PROMO_BANNERS.filter(b => enabled.includes(b.action));
  const count = banners.length;
  const signature = banners.map(b => b.action).join('|');
  const selected = banners[index]?.action;
  const cardWidth = count === 1 ? width - gutter * 2 : Math.min(540, Math.round(width * 0.84));
  const stride = cardWidth + GAP;
  const minHeight = Math.max(202, Math.min(276, cardWidth * 0.62));
  const largeText = fontScale > 1.2;
  const photoWidth = Math.min(minHeight, cardWidth * (largeText ? 0.8 : 0.61));
  const canPlay = motion && !paused && active && !touching && count > 1;

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    cursor.current = 0;
    forward.current = true;
    setIndex(0);
    scroll.current?.scrollTo({ x: 0, animated: false });
  }, [signature, width]);
  useEffect(() => {
    if (selected) onActiveChange(selected);
  }, [selected, onActiveChange]);

  // Move one snap at a time, reversing at each end instead of flashing back to the start.
  useEffect(() => {
    progress.setValue(0);
    if (!canPlay) return;
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: ROTATION_MS,
      useNativeDriver: true,
      isInteraction: false
    });
    animation.start(({ finished }) => {
      if (!finished) return;
      if (index === 0) forward.current = true;
      if (index === count - 1) forward.current = false;
      const next = index + (forward.current ? 1 : -1);
      scroll.current?.scrollTo({ x: next * stride, animated: true });
    });
    return () => animation.stop();
  }, [canPlay, count, index, stride, progress, signature]);

  const followScroll = (offset: number) => {
    const next = Math.max(0, Math.min(count - 1, Math.round(offset / stride)));
    if (cursor.current === next) return;
    cursor.current = next;
    setIndex(next);
  };
  if (!count) return null;
  return (
    <View
      style={{ gap: 11 }}
      onLayout={e => {
        if (e.nativeEvent.layout.width > 0) setWidth(e.nativeEvent.layout.width);
      }}
    >
      <ScrollView
        horizontal
        ref={scroll}
        snapToInterval={stride}
        decelerationRate="fast"
        disableIntervalMomentum
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{
          paddingLeft: gutter,
          paddingRight: Math.max(gutter, width - gutter - cardWidth),
          gap: GAP
        }}
        scrollEventThrottle={48}
        onScroll={e => followScroll(e.nativeEvent.contentOffset.x)}
        onTouchStart={() => setTouching(true)}
        onTouchCancel={() => setTouching(false)}
        onTouchEnd={() => setTouching(false)}
        onScrollBeginDrag={() => setTouching(true)}
        onScrollEndDrag={() => setTouching(false)}
        onMomentumScrollEnd={e => {
          followScroll(e.nativeEvent.contentOffset.x);
          setTouching(false);
        }}
      >
        {banners.map((banner, i) => {
          const [headline, copy, cta] = language === 'ta' ? banner.ta : banner.en;
          const tone = tones[banner.action];
          const scale =
            canPlay && i === index
              ? progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.025, 1] })
              : 1;
          return (
            <TouchableOpacity
              key={banner.action}
              accessibilityRole="button"
              accessibilityLabel={headline + '. ' + copy + ' ' + cta}
              activeOpacity={0.92}
              onPress={() => onPressBanner(banner.action)}
              style={[styles.banner, { width: cardWidth, minHeight, backgroundColor: tone.base }]}
            >
              <View pointerEvents="none" style={[styles.photoFrame, { width: photoWidth }]}>
                {banner.photo === 'wallet' ? (
                  <Animated.View style={[styles.illustration, { transform: [{ scale }] }]}>
                    <WalletArtwork size={Math.round(Math.min(157, cardWidth * 0.365))} />
                  </Animated.View>
                ) : (
                  <>
                    <Animated.Image
                      accessible={false}
                      resizeMode="cover"
                      fadeDuration={0}
                      source={photos[banner.photo]}
                      style={[styles.image, { transform: [{ scale }] }]}
                    />
                    <View
                      style={[
                        StyleSheet.absoluteFill,
                        {
                          experimental_backgroundImage: `linear-gradient(90deg, ${tone.base} 0%, ${tone.base}A8 34%, ${tone.base}20 61%, ${tone.base}00 100%)`
                        }
                      ]}
                    />
                  </>
                )}
                {largeText && (
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: tone.base + 'A8' }]} />
                )}
              </View>
              <View style={{ padding: cardWidth < 300 ? 14 : 18 }}>
                <View
                  style={{
                    width: largeText ? '100%' : banner.photo === 'wallet' ? '54%' : '60%',
                    gap: 6
                  }}
                >
                  <AppText variant="heading" weight="700" style={styles.text}>
                    {headline}
                  </AppText>
                  <AppText variant="caption" style={styles.text}>
                    {copy}
                  </AppText>
                </View>
                <View style={[styles.cta, { backgroundColor: tone.accent }]}>
                  <AppText variant="caption" weight="700" style={styles.buttonText}>
                    {cta} →
                  </AppText>
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      {count > 1 ? (
        <View style={styles.dots}>
          {banners.map((b, i) => (
            <Indicator key={b.action} selected={i === index} motion={motion} color={activeDot} />
          ))}
        </View>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  banner: { borderRadius: 22, overflow: 'hidden', justifyContent: 'center' },
  text: { color: '#FFF9F2' },
  buttonText: { color: '#3D2118', flexShrink: 1 },
  photoFrame: { position: 'absolute', right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  cta: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 48,
    justifyContent: 'center',
    marginTop: 14,
    borderRadius: 16
  },
  dots: { flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  illustration: { flex: 1, alignItems: 'flex-end', justifyContent: 'center', paddingRight: 12 },
  wallet: { backgroundColor: '#945526', borderRadius: 14, transform: [{ rotate: '-12deg' }] },
  card: {
    position: 'absolute',
    width: '79%',
    height: '74%',
    left: '8%',
    top: '-17%',
    borderRadius: 9,
    backgroundColor: '#F5D084',
    borderColor: '#FFF2CE',
    borderWidth: 1,
    transform: [{ rotate: '-11deg' }],
    experimental_backgroundImage: 'linear-gradient(140deg, #FBE7B1 0%, #D9943A 85%)'
  },
  pocket: {
    ...StyleSheet.absoluteFill,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#E3AC5C',
    backgroundColor: '#E7BB68',
    experimental_backgroundImage: 'linear-gradient(130deg, #FFEDAE 0%, #E7BB68 48%, #AF682A 100%)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  stitch: {
    ...StyleSheet.absoluteFill,
    margin: 5,
    borderWidth: 1,
    borderRadius: 9,
    borderStyle: 'dashed',
    borderColor: '#916039'
  },
  clasp: {
    position: 'absolute',
    right: -4,
    top: '35%',
    height: '30%',
    width: '24%',
    borderRadius: 8,
    backgroundColor: '#512B19',
    alignItems: 'center',
    justifyContent: 'center'
  },
  stud: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFE5A6' }
});
