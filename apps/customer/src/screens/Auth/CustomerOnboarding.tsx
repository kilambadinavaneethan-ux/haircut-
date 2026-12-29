import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Image,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { photos } from '../../components/Editorial';
import { triggerTrimlyHaptic } from '../../components/animations/animationConfig';
import { AppointmentDemo, QueueDemo, storyColors as c } from './StoryDemo';
import { canAutoAdvance, storyDestination, storySwipe, STORY_TRANSITION_MS } from './storyTiming';
import { useStoryClock, useStoryEnvironment } from './useStoryClock';

type Exit = 'skip' | 'start' | 'signin';
interface CustomerOnboardingProps {
  onFinish: (action: Exit) => void;
  replay?: boolean;
  active?: boolean;
}

const mark = require('../../../assets/onboarding/trimly-mark.png');
const slides = [
  {
    image: require('../../../assets/onboarding/onboarding-discover.webp'),
    fallback: photos.crop,
    title: 'Your next look',
    accent: 'starts here.',
    description: 'Discover amazing salons, stylish haircuts and beauty professionals near you.'
  },
  {
    image: require('../../../assets/onboarding/onboarding-live-queue.webp'),
    fallback: photos.barber,
    title: 'Your time',
    accent: 'is precious.',
    description: 'Join a salon queue from anywhere and track your turn in real time.'
  },
  {
    image: require('../../../assets/onboarding/onboarding-appointment.webp'),
    fallback: photos.stylist,
    title: 'Your schedule.',
    accent: 'Your choice.',
    description: 'Choose your favourite salon, service, stylist and appointment time.'
  },
  {
    image: require('../../../assets/onboarding/onboarding-welcome.webp'),
    fallback: photos.salon,
    title: 'Look good.',
    accent: 'Feel great.',
    description: 'Your favourite salon experience is just a tap away.'
  }
] as const;

function useEntrance(play: boolean, duration: number) {
  const value = useMemo(() => new Animated.Value(play ? 0 : 1), [play]);
  useEffect(() => {
    if (!play) {
      value.setValue(1);
      return;
    }
    value.setValue(0);
    const animation = Animated.timing(value, {
      toValue: 1,
      duration,
      useNativeDriver: true,
      isInteraction: false
    });
    animation.start();
    return () => animation.stop();
  }, [value, play, duration]);
  return value;
}

function Photo({
  index,
  visible,
  incoming,
  motion,
  progress
}: {
  index: number;
  visible: boolean;
  incoming?: boolean;
  motion: boolean;
  progress: Animated.Value;
}) {
  const [failed, setFailed] = useState(false);
  const slide = slides[index];
  const appear = useEntrance(Boolean(incoming && motion), STORY_TRANSITION_MS);
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { opacity: visible ? appear : 0, overflow: 'hidden' }]}
    >
      <Animated.Image
        source={failed ? slide.fallback : slide.image}
        resizeMode="cover"
        accessible={false}
        onError={() => setFailed(true)}
        fadeDuration={0}
        style={[
          s.photo,
          {
            ...(index === 2 ? { top: '10%', height: '90%' } : {}),
            transform: [
              {
                scale:
                  visible && motion
                    ? progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.065] })
                    : 1
              }
            ]
          }
        ]}
      />
      {index === 2 && <View style={[StyleSheet.absoluteFill, s.portraitTop]} />}
    </Animated.View>
  );
}

function ScissorTrail({ width }: { width: number }) {
  const reveal = useEntrance(true, STORY_TRANSITION_MS);
  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      style={[
        s.trail,
        {
          opacity: reveal.interpolate({
            inputRange: [0, 0.16, 0.75, 1],
            outputRange: [0, 0.95, 0.85, 0]
          }),
          transform: [
            {
              translateX: reveal.interpolate({ inputRange: [0, 1], outputRange: [-122, width + 6] })
            }
          ]
        }
      ]}
    >
      <View style={s.line} />
      <Ionicons name="cut" size={21} color={c.gold} />
    </Animated.View>
  );
}

function Emblem({
  welcome,
  motion,
  progress,
  sparkles
}: {
  welcome: boolean;
  motion: boolean;
  progress: Animated.Value;
  sparkles?: boolean;
}) {
  const drift = progress.interpolate({
    inputRange: [0, 0.28, 0.58, 0.81, 1],
    outputRange: [0, -5, 0, -4, 0]
  });
  return (
    <Animated.View
      accessible={false}
      style={[s.emblem, { transform: [{ translateY: motion ? drift : 0 }] }]}
    >
      {welcome ? (
        <Image accessible={false} resizeMode="contain" source={mark} style={s.logo} />
      ) : (
        <View style={s.pin}>
          <Ionicons name="location" size={24} color={c.soft} />
        </View>
      )}
      {sparkles &&
        [0, 1, 2].map(k => (
          <Animated.View
            key={k}
            style={{
              position: 'absolute',
              top: [5, 21, -3][k],
              right: [-8, -19, 0][k],
              opacity: progress.interpolate({
                inputRange: [0, 0.15 + k * 0.05, 0.4, 0.62 + k * 0.06, 1],
                outputRange: [0, 1, 0.15, 1, 0]
              })
            }}
          >
            <Ionicons name="sparkles" color={c.soft} size={k === 0 ? 11 : 6} />
          </Animated.View>
        ))}
    </Animated.View>
  );
}

export function CustomerOnboarding({
  onFinish,
  active = true,
  replay = false
}: CustomerOnboardingProps) {
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { motion, haptics, foreground, reader, sparkles } = useStoryEnvironment();
  const [index, setIndex] = useState(0);
  const [held, hold] = useState(false);
  const [paused, pause] = useState(false);
  const [viewport, setViewport] = useState(0);
  const [content, setContent] = useState(0);
  const [previous, setPrevious] = useState<{ index: number; progress: Animated.Value } | null>(
    null
  );
  const last = index === slides.length - 1;
  const slide = slides[index];
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const closed = useRef(false);
  const blockUntil = useRef(0);
  const touchBegan = useRef(0);
  const bodyWidth = width - insets.left - insets.right;
  const compact = height - insets.top - insets.bottom < 710 || width < 360;
  const gutter = compact ? 20 : 26;
  const segment = Math.max(1, (bodyWidth - gutter * 2 - 18) / 4);
  const overflow = viewport > 0 && content > viewport + 2;
  const auto = canAutoAdvance(motion, last, overflow, fontScale);
  const running = active && motion && foreground && !held && !paused;
  const feedback = () => triggerTrimlyHaptic('light', haptics);
  const { progress, cue } = useStoryClock(index, running, auto, () => navigate(1));

  const navigate = useCallback(
    (direction: number) => {
      const now = Date.now();
      if (!active || closed.current || now < blockUntil.current) return;
      const destination = storyDestination(index, direction, slides.length);
      if (destination === index) return;
      blockUntil.current = now + STORY_TRANSITION_MS;
      setPrevious(motion ? { index, progress } : null);
      setIndex(destination);
      scroll.current?.scrollTo({ y: 0, animated: false });
    },
    [active, index, motion, progress]
  );
  const finish = (action: Exit) => {
    if (!active || closed.current || Date.now() < blockUntil.current) return;
    closed.current = true;
    feedback();
    onFinish(action);
  };

  useEffect(() => {
    if (!foreground || !active) hold(false);
  }, [foreground, active]);
  useEffect(() => {
    if (previous === null) return;
    const timer = setTimeout(() => setPrevious(null), STORY_TRANSITION_MS + 70);
    return () => clearTimeout(timer);
  }, [previous, index]);
  useEffect(() => {
    if (active && reader) {
      AccessibilityInfo.announceForAccessibility(
        `Introduction, ${index + 1} of 4. ${slide.title} ${slide.accent}. ${slide.description}`
      );
    }
  }, [reader, index, slide, active]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) =>
          reader === false && Math.abs(g.dx) > 15 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderRelease: (_, g) => {
          hold(false);
          const direction = storySwipe(g.dx, g.dy, width);
          if (direction) navigate(direction);
        },
        onPanResponderTerminate: () => hold(false)
      }),
    [navigate, width, reader]
  );

  const titleSize = Math.min(
    42,
    Math.max(32, Math.round(Math.min(bodyWidth * 0.1, height * 0.052)))
  );
  const advance = () => {
    if (last) finish('start');
    else {
      feedback();
      navigate(1);
    }
  };
  // Reuse the already-decoded next image on forward navigation. Keep the outgoing
  // photograph under the dissolve, then replace it with the following preload.
  const behind = previous?.index ?? (last ? null : index + 1);
  return (
    <View
      style={s.screen}
      pointerEvents={active ? 'auto' : 'none'}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
      onTouchStart={() => {
        touchBegan.current = Date.now();
        hold(true);
      }}
      onTouchEnd={e => {
        if (!e.nativeEvent.touches.length) hold(false);
      }}
      onTouchCancel={() => hold(false)}
      {...pan.panHandlers}
    >
      <StatusBar style="light" />
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {behind !== null && (
          <Photo
            key={behind}
            index={behind}
            visible={previous !== null}
            motion={motion}
            progress={previous?.progress ?? progress}
          />
        )}
        <Photo
          key={index}
          index={index}
          visible
          incoming={previous !== null}
          motion={motion}
          progress={progress}
        />
        <View style={[StyleSheet.absoluteFill, s.overlay]} />
        {overflow && <View style={[StyleSheet.absoluteFill, s.readability]} />}
      </View>
      {previous !== null && motion && <ScissorTrail key={index} width={width} />}
      <View
        style={{
          flex: 1,
          paddingTop: insets.top + 10,
          paddingLeft: insets.left + gutter,
          paddingRight: insets.right + gutter
        }}
      >
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Introduction"
          accessibilityValue={{ min: 1, max: 4, now: index + 1, text: `Story ${index + 1} of 4` }}
          style={s.bar}
        >
          {slides.map((story, i) => (
            <View key={story.title} style={s.segment}>
              {i <= index && (
                <Animated.View
                  style={[
                    s.fill,
                    {
                      transform: [
                        {
                          translateX:
                            i === index && auto
                              ? progress.interpolate({
                                  inputRange: [0, 1],
                                  outputRange: [-segment, 0]
                                })
                              : 0
                        }
                      ]
                    }
                  ]}
                />
              )}
            </View>
          ))}
        </View>
        <View style={s.controls}>
          {index > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous story"
              style={s.iconButton}
              onPress={() => navigate(-1)}
            >
              <Ionicons name="chevron-back" size={23} color={c.white} />
            </Pressable>
          )}
          {motion && !last && (
            <Pressable
              style={s.iconButton}
              accessibilityRole="button"
              accessibilityLabel={paused ? 'Resume story' : 'Pause story'}
              onPress={() => pause(v => !v)}
            >
              <Ionicons name={paused ? 'play' : 'pause'} size={17} color={c.white} />
            </Pressable>
          )}
          <View style={{ flex: 1 }} />
          {(!last || replay) && (
            <Pressable accessibilityRole="button" style={s.skip} onPress={() => finish('skip')}>
              <Text style={s.skipText}>{replay ? 'Close' : 'Skip'}</Text>
            </Pressable>
          )}
        </View>
        <ScrollView
          ref={scroll}
          showsVerticalScrollIndicator={false}
          onLayout={e => setViewport(e.nativeEvent.layout.height)}
          onContentSizeChange={(_, h) => setContent(h)}
          contentContainerStyle={{ flexGrow: 1 }}
          bounces={false}
          scrollEnabled={overflow}
        >
          <Pressable
            accessible={false}
            style={{
              flexGrow: 1,
              justifyContent: 'flex-end',
              paddingTop: Math.max(
                22,
                Math.round(height * (index === 1 || index === 2 ? 0.46 : 0.34)) - insets.top - 73
              ),
              paddingBottom: insets.bottom + (last && !replay ? 8 : compact ? 18 : 29)
            }}
            onPress={event => {
              if (reader || Date.now() - touchBegan.current > 260) return;
              navigate(event.nativeEvent.pageX < width * 0.36 ? -1 : 1);
            }}
          >
            <StoryContent
              key={index}
              active={active}
              index={index}
              motion={motion}
              compact={compact}
              progress={progress}
              titleSize={titleSize}
              sparkles={sparkles}
              cue={cue}
              feedback={feedback}
              advance={advance}
              replay={replay}
              signIn={() => finish('signin')}
            />
          </Pressable>
        </ScrollView>
      </View>
    </View>
  );
}

function StoryContent({
  active,
  index,
  motion,
  compact,
  progress,
  titleSize,
  sparkles,
  cue,
  feedback,
  advance,
  replay,
  signIn
}: {
  active: boolean;
  index: number;
  motion: boolean;
  compact: boolean;
  progress: Animated.Value;
  titleSize: number;
  sparkles?: boolean;
  cue: number;
  feedback: () => void;
  advance: () => void;
  replay: boolean;
  signIn: () => void;
}) {
  const intro = useEntrance(active && motion, 540);
  const slide = slides[index],
    last = index === 3;
  function rise(start: number, by: number) {
    const inputRange = [start, Math.min(1, start + 0.64)];
    return {
      opacity: intro.interpolate({ inputRange, outputRange: [0, 1], extrapolate: 'clamp' }),
      transform: [
        {
          translateY: intro.interpolate({ inputRange, outputRange: [by, 0], extrapolate: 'clamp' })
        }
      ]
    };
  }
  return (
    <View style={{ width: '100%', maxWidth: 520, alignSelf: 'center' }}>
      <Animated.View style={[rise(0, 19), { marginBottom: compact ? 12 : 22 }]}>
        {index === 1 ? (
          <QueueDemo cue={cue} motion={motion} feedback={feedback} />
        ) : index === 2 ? (
          <AppointmentDemo cue={cue} motion={motion} feedback={feedback} />
        ) : (
          <Emblem welcome={last} motion={motion} progress={progress} sparkles={sparkles} />
        )}
      </Animated.View>
      <Animated.View style={rise(0.08, 16)}>
        <Text
          accessibilityRole="header"
          style={[s.title, { fontSize: titleSize, lineHeight: Math.round(titleSize * 1.09) }]}
        >
          {slide.title}
          {'\n'}
          <Text style={{ color: c.soft }}>{slide.accent}</Text>
        </Text>
      </Animated.View>
      <Animated.Text style={[s.copy, rise(0.24, 12), compact && { fontSize: 15, lineHeight: 21 }]}>
        {slide.description}
      </Animated.Text>
      <Animated.View style={[rise(0.36, 10), { marginTop: compact ? 20 : 28 }]}>
        <Pressable
          accessibilityRole="button"
          onPress={advance}
          style={({ pressed }) => [s.cta, { opacity: pressed ? 0.88 : 1 }]}
        >
          <Text style={s.ctaLabel}>{last ? (replay ? 'Done' : 'Get Started') : 'Next'}</Text>
          <Animated.View
            style={{
              transform: [
                {
                  translateX: motion
                    ? progress.interpolate({
                        inputRange: [0, 0.4, 0.52, 0.64, 1],
                        outputRange: [0, 0, 4, 0, 0]
                      })
                    : 0
                }
              ]
            }}
          >
            <Ionicons
              name={last && replay ? 'checkmark' : 'arrow-forward'}
              size={21}
              color={c.espresso}
            />
          </Animated.View>
        </Pressable>
        {last && !replay && (
          <Pressable accessibilityRole="button" onPress={signIn} style={s.signIn}>
            <Text style={s.signInText}>
              Already have an account? <Text style={s.link}>Sign In</Text>
            </Text>
          </Pressable>
        )}
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.espresso },
  photo: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' },
  portraitTop: {
    experimental_backgroundImage: 'linear-gradient(180deg, #24110C 10%, #24110C00 21%)'
  },
  readability: {
    experimental_backgroundImage:
      'linear-gradient(180deg, #24110C66 0%, #24110C40 47%, #24110C99 70%)'
  },
  overlay: {
    experimental_backgroundImage:
      'linear-gradient(180deg, #24110CA8 0%, #24110C0A 21%, #24110C19 36%, #24110CBE 61%, #24110CF5 83%, #24110C 100%)'
  },
  bar: { flexDirection: 'row', gap: 6 },
  segment: { flex: 1, height: 3, overflow: 'hidden', borderRadius: 3, backgroundColor: c.track },
  fill: { ...StyleSheet.absoluteFill, backgroundColor: c.gold, borderRadius: 3 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 60 },
  iconButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.tint
  },
  skip: {
    minWidth: 64,
    minHeight: 48,
    borderRadius: 24,
    backgroundColor: c.tint,
    paddingHorizontal: 15,
    alignItems: 'center',
    justifyContent: 'center'
  },
  skipText: { fontWeight: '600', fontSize: 15, color: c.ivory },
  trail: { position: 'absolute', top: '42%', flexDirection: 'row', alignItems: 'center' },
  line: {
    width: 90,
    height: 1,
    experimental_backgroundImage: 'linear-gradient(90deg, #E7BB6800 0%, #E7BB68 100%)'
  },
  emblem: { alignSelf: 'flex-start' },
  logo: { width: 90, height: 90, margin: -13 },
  pin: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: c.tint,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: c.outline
  },
  title: { color: c.white, fontWeight: '800', letterSpacing: -0.9 },
  copy: { fontSize: 16, lineHeight: 24, color: c.ivory, marginTop: 12, maxWidth: 390 },
  cta: {
    minHeight: 56,
    borderRadius: 28,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: c.gold,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10
  },
  ctaLabel: { fontSize: 17, color: c.espresso, fontWeight: '700', flexShrink: 1 },
  signIn: { minHeight: 52, paddingTop: 6, alignItems: 'center', justifyContent: 'center' },
  signInText: { fontSize: 15, textAlign: 'center', color: c.ivory },
  link: { fontWeight: '700', color: c.soft }
});
