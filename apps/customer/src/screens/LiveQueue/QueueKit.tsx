import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  StyleSheet,
  View,
  Text,
  Pressable,
  type ViewStyle,
  type StyleProp,
  useWindowDimensions
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@quickcut/ui';
import { tones, type Tone } from './queuePresentation';
import type { QueueSyncState } from '../../services/queueService';

export function useQueueColors() {
  const dark = useTheme().mode === 'dark';
  return dark
    ? {
        dark,
        ink: '#FFF8ED',
        muted: '#DBC9B9',
        line: '#E7BB6845',
        gold: '#F2C677',
        surface: 'rgba(45,31,26,0.93)',
        base: '#160F0D'
      }
    : {
        dark,
        ink: '#321D16',
        muted: '#695347',
        line: '#AC752E50',
        gold: '#805017',
        surface: 'rgba(255,250,240,0.94)',
        base: '#FAF5ED'
      };
}
export function Glass({
  children,
  style
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useQueueColors();
  return (
    <View style={[styles.glass, { backgroundColor: c.surface, borderColor: c.line }, style]}>
      {children}
    </View>
  );
}

type ActionProps = {
  label: string;
  onPress: () => void;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  primary?: boolean;
  disabled?: boolean;
};
export function QueueAction({ label, onPress, icon, primary, disabled }: ActionProps) {
  const c = useQueueColors();
  const color = primary ? '#331D12' : c.ink;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary
          ? styles.primary
          : { backgroundColor: c.surface, flexGrow: 1, borderWidth: 1, borderColor: c.line },
        pressed && { opacity: 0.82, transform: [{ scale: 0.98 }] }
      ]}
    >
      <Ionicons name={icon} color={primary ? color : c.gold} size={primary ? 22 : 18} />
      <Text style={{ fontSize: primary ? 16 : 14, fontWeight: '600', flexShrink: 1, color }}>
        {label}
      </Text>
    </Pressable>
  );
}

function usePulse(enabled: boolean) {
  const alpha = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!enabled) {
      alpha.setValue(1);
      return;
    }
    const step = (toValue: number) =>
      Animated.timing(alpha, {
        toValue,
        duration: 1100,
        useNativeDriver: true,
        isInteraction: false
      });
    const loop = Animated.loop(Animated.sequence([step(0.42), step(1)]));
    loop.start();
    return () => loop.stop();
  }, [alpha, enabled]);
  return alpha;
}
export function QueueHeader({
  sync,
  active,
  animate,
  onRefresh,
  onHome,
  refreshing
}: {
  sync: QueueSyncState;
  active: boolean;
  animate: boolean;
  onRefresh: () => void;
  onHome: () => void;
  refreshing: boolean;
}) {
  const live = sync === 'live';
  const opacity = usePulse(animate && live && active);
  const label = {
    live: active ? 'Live Queue' : 'My Queue',
    reconnecting: 'Reconnecting',
    updating: 'Updating',
    offline: 'Offline'
  }[sync];
  return (
    <View accessibilityLabel="My Queue" style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back to Home"
        onPress={onHome}
        style={styles.circle}
      >
        <Ionicons name="chevron-back" size={22} color="#FFF" />
      </Pressable>
      <View
        style={[
          styles.circle,
          {
            width: undefined,
            flexShrink: 1,
            minHeight: 36,
            paddingHorizontal: 16,
            gap: 8,
            flexDirection: 'row'
          }
        ]}
      >
        {live && !active ? (
          <Ionicons name="ticket-outline" color="#E7BB68" size={16} />
        ) : (
          <Animated.View
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              opacity,
              backgroundColor: live ? '#80F3AE' : sync === 'offline' ? '#FFA999' : '#F8CC7C'
            }}
          />
        )}
        <Text style={{ fontSize: 14, color: '#FFF', fontWeight: '600', flexShrink: 1 }}>
          {label}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Refresh queue status"
        onPress={onRefresh}
        disabled={refreshing}
        style={styles.circle}
      >
        <Ionicons name={refreshing ? 'hourglass-outline' : 'refresh'} size={20} color="#FFF" />
      </Pressable>
    </View>
  );
}

export function QueueBackdrop({
  tone,
  animate,
  photos,
  onCampaign,
  scroll,
  loading
}: {
  tone: Tone;
  animate: boolean;
  photos: string[];
  onCampaign: (show: boolean) => void;
  scroll: Animated.Value;
  loading: boolean;
}) {
  const { height } = useWindowDimensions();
  const c = useQueueColors();
  const [previous, setPrevious] = useState(tone);
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (tone === previous) return;
    if (!animate) {
      setPrevious(tone);
      return;
    }
    fade.setValue(1);
    const transition = Animated.timing(fade, {
      toValue: 0,
      duration: 640,
      useNativeDriver: true,
      isInteraction: false
    });
    transition.start(({ finished }) => {
      if (finished) setPrevious(tone);
    });
    return () => transition.stop();
  }, [tone, previous, animate, fade]);
  const light = (key: Tone) => {
    const [base, mid, gold] = tones[key];
    return {
      experimental_backgroundImage:
        'linear-gradient(160deg, ' +
        base +
        'DA 0%, ' +
        mid +
        '66 43%, ' +
        gold +
        '30 61%, ' +
        base +
        'CC 100%)'
    };
  };
  const translateY = scroll.interpolate({
    inputRange: [0, 480],
    outputRange: [0, -56],
    extrapolate: 'clamp'
  });
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: c.base, overflow: 'hidden' }]}
    >
      <Animated.View
        style={{
          height: Math.max(520, Math.min(height + 56, 900)),
          backgroundColor: '#321B13',
          transform: [{ translateY: animate ? translateY : 0 }]
        }}
      >
        {!loading && (
          <QueuePhoto
            key={photos.join('|')}
            photos={photos}
            animate={animate}
            onCampaign={onCampaign}
          />
        )}
        <View style={[StyleSheet.absoluteFill, light(tone)]} />
        {previous !== tone && animate && (
          <Animated.View style={[StyleSheet.absoluteFill, light(previous), { opacity: fade }]} />
        )}
        <View
          style={[
            StyleSheet.absoluteFill,
            { experimental_backgroundImage: 'linear-gradient(90deg, #180B0966 0%, #180B0900 84%)' }
          ]}
        />
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              experimental_backgroundImage:
                'linear-gradient(180deg, #160B08A0 0%, #180B0985 33%, #170D0B38 55%, ' +
                c.base +
                ' 97%)'
            }
          ]}
        />
      </Animated.View>
    </View>
  );
}

function QueuePhoto({
  photos,
  animate,
  onCampaign
}: {
  photos: string[];
  animate: boolean;
  onCampaign: (show: boolean) => void;
}) {
  const [index, setIndex] = useState(0);
  const alpha = useRef(new Animated.Value(0)).current;
  const [loaded, setLoaded] = useState(false);
  useEffect(() => onCampaign(index === photos.length), [index, photos.length, onCampaign]);
  useEffect(() => {
    if (!loaded) return;
    if (!animate) {
      alpha.setValue(1);
      return;
    }
    const show = Animated.timing(alpha, {
      toValue: 1,
      duration: 420,
      useNativeDriver: true,
      isInteraction: false
    });
    show.start();
    return () => show.stop();
  }, [alpha, animate, loaded]);
  if (index > photos.length) return null;
  return (
    <Animated.Image
      accessible={false}
      source={
        photos[index]
          ? { uri: photos[index], cache: 'force-cache' }
          : require('../../../assets/editorial/salon.webp')
      }
      resizeMode="cover"
      fadeDuration={0}
      onLoad={() => setLoaded(true)}
      onError={() => setIndex(i => i + 1)}
      style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', opacity: alpha }]}
    />
  );
}

export function QueueSkeleton({ animate }: { animate: boolean }) {
  const opacity = usePulse(animate);
  return (
    <Animated.View accessibilityLabel="Loading My Queue" style={{ gap: 16, opacity }}>
      {[64, 168, 96, 88, 56].map((height, i) => (
        <View
          key={height}
          style={{
            height,
            width: i === 0 ? '54%' : '100%',
            borderRadius: 24,
            backgroundColor: '#F3C68036',
            overflow: 'hidden',
            experimental_backgroundImage:
              'linear-gradient(110deg,#E7BB6810 0%,#FFE7BA44 50%,#E7BB6810 100%)'
          }}
        />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  glass: {
    padding: 16,
    gap: 16,
    borderRadius: 24,
    borderWidth: 1,
    shadowColor: '#29180E',
    shadowOpacity: 0.09,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8
  },
  circle: {
    minHeight: 48,
    width: 48,
    borderRadius: 32,
    backgroundColor: '#22161188',
    borderWidth: 1,
    borderColor: '#FFF5DF45',
    alignItems: 'center',
    justifyContent: 'center'
  },
  button: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    alignItems: 'center'
  },
  primary: {
    minHeight: 56,
    backgroundColor: '#E7BB68',
    experimental_backgroundImage: 'linear-gradient(115deg, #FFE3A3 0%, #E7BB68 62%, #DFA44D 100%)'
  }
});
