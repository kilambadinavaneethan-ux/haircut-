import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { AppText, useTheme } from '@quickcut/ui';
import type { EnrichedNotification } from '../../utils/notificationCenter';

const SWIPE_TRIGGER = 82;
const MAX_SWIPE_DISTANCE = 108;

/** Trimmly Notification Card palette — 100% opaque foreground colors (zero bleed-through). */
const CARD_PALETTE = {
  dark: {
    readBg: '#211C19',
    unreadBg: '#302219',
    borderRead: '#45372F',
    borderUnread: '#7A5D36',
    title: '#FFF9F0',
    body: '#C9BDB2',
    muted: '#C9BDB3',
    gold: '#E5B967',
    iconReadBg: '#312620',
    iconUnreadBg: '#E5B967',
    iconUnreadFg: '#21130D',
    iconReadFg: '#E5B967',
    pillBg: '#2E2520',
    swipeReadBg: '#E5B967',
    swipeReadFg: '#21130D',
    swipeDeleteBg: '#B91C1C',
    swipeDeleteFg: '#FFFFFF'
  },
  light: {
    readBg: '#FFFFFF',
    unreadBg: '#FFF7E8',
    borderRead: '#E6DDD2',
    borderUnread: '#DFC085',
    title: '#281B16',
    body: '#60554F',
    muted: '#71675F',
    gold: '#B68A3A',
    iconReadBg: '#F3ECE2',
    iconUnreadBg: '#E5B967',
    iconUnreadFg: '#21130D',
    iconReadFg: '#281B16',
    pillBg: '#F4EDE3',
    swipeReadBg: '#E5B967',
    swipeReadFg: '#21130D',
    swipeDeleteBg: '#B91C1C',
    swipeDeleteFg: '#FFFFFF'
  }
} as const;

const categoryTints = {
  queue: '#FBE7DD',
  appointments: '#EEE8F7',
  wallet: '#DDF4E9',
  payments: '#E2EDFC',
  offers: '#FFE8BA',
  updates: '#F3EAE0'
} as const;
interface NotificationCardProps {
  animationsEnabled: boolean;
  item: EnrichedNotification;
  language: Language;
  selected: boolean;
  multiSelectMode: boolean;
  isSwipedOpen: boolean;
  resetSignal: number;
  onSwipeStart: (id: string) => void;
  onSwipeClose: (id: string) => void;
  onPress: (item: EnrichedNotification) => void;
  onLongPress: (item: EnrichedNotification) => void;
  onMenuPress: (item: EnrichedNotification) => void;
  onSwipeDelete: (item: EnrichedNotification) => void;
  onSwipeToggleRead: (item: EnrichedNotification) => void;
}

export function NotificationCard({
  animationsEnabled,
  item,
  language,
  selected,
  multiSelectMode,
  isSwipedOpen,
  resetSignal,
  onSwipeStart,
  onSwipeClose,
  onPress,
  onLongPress,
  onMenuPress,
  onSwipeDelete,
  onSwipeToggleRead
}: NotificationCardProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const colors = isDark ? CARD_PALETTE.dark : CARD_PALETTE.light;
  const isTa = language === 'ta';

  const translateX = useRef(new Animated.Value(0)).current;
  const isDraggingRef = useRef(false);

  // Close swipe cleanly whenever another card opens, scrolling starts, filter changes, or item recycles
  useEffect(() => {
    if (!isSwipedOpen && !isDraggingRef.current) {
      translateX.stopAnimation();
      Animated.timing(translateX, {
        toValue: 0,
        duration: animationsEnabled ? 140 : 0,
        useNativeDriver: true
      }).start();
    }
  }, [animationsEnabled, isSwipedOpen, resetSignal, item.id, translateX]);

  // Hard reset to 0 when recycled across different notification IDs
  useEffect(() => {
    translateX.setValue(0);
    isDraggingRef.current = false;
  }, [item.id, translateX]);

  const snapBack = () => {
    isDraggingRef.current = false;
    if (!animationsEnabled) {
      translateX.setValue(0);
      onSwipeClose(item.id);
      return;
    }
    Animated.spring(translateX, {
      toValue: 0,
      speed: 26,
      bounciness: 3,
      useNativeDriver: true
    }).start(() => onSwipeClose(item.id));
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          !multiSelectMode && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderGrant: () => {
          isDraggingRef.current = true;
          onSwipeStart(item.id);
        },
        onPanResponderMove: (_, g) => {
          const clamped = Math.max(-MAX_SWIPE_DISTANCE, Math.min(MAX_SWIPE_DISTANCE, g.dx));
          translateX.setValue(clamped);
        },
        onPanResponderRelease: (_, g) => {
          if (g.dx <= -SWIPE_TRIGGER) {
            isDraggingRef.current = false;
            Animated.timing(translateX, {
              toValue: -220,
              duration: animationsEnabled ? 160 : 0,
              useNativeDriver: true
            }).start(() => {
              translateX.setValue(0);
              onSwipeClose(item.id);
              onSwipeDelete(item);
            });
            return;
          }
          if (g.dx >= SWIPE_TRIGGER) {
            onSwipeToggleRead(item);
            snapBack();
            return;
          }
          snapBack();
        },
        onPanResponderTerminate: () => {
          snapBack();
        }
      }),
    [
      animationsEnabled,
      item,
      multiSelectMode,
      onSwipeClose,
      onSwipeDelete,
      onSwipeStart,
      onSwipeToggleRead,
      translateX
    ]
  );

  // Opacity stays strictly 0 at rest — gold & red panels ONLY appear during an active swipe!
  const rightSwipeReadOpacity = translateX.interpolate({
    inputRange: [0, 8, 28],
    outputRange: [0, 0.9, 1],
    extrapolate: 'clamp'
  });

  const leftSwipeDeleteOpacity = translateX.interpolate({
    inputRange: [-28, -8, 0],
    outputRange: [1, 0.9, 0],
    extrapolate: 'clamp'
  });

  const cardBg = !item.read ? colors.unreadBg : colors.readBg;
  const borderColor = selected ? colors.gold : !item.read ? colors.borderUnread : colors.borderRead;

  return (
    <View style={styles.container}>
      {/* Background swipe action panels — hidden behind opaque card AND opacity: 0 at rest */}
      <View pointerEvents="none" style={styles.actionsTrack}>
        <Animated.View
          style={[
            styles.actionPanel,
            styles.readPanel,
            { backgroundColor: colors.swipeReadBg, opacity: rightSwipeReadOpacity }
          ]}
        >
          <Ionicons
            name={item.read ? 'mail-unread-outline' : 'checkmark-done-outline'}
            size={20}
            color={colors.swipeReadFg}
          />
          <AppText variant="micro" weight="800" style={{ color: colors.swipeReadFg }}>
            {item.read ? (isTa ? 'படிக்காதது' : 'Mark Unread') : isTa ? 'படித்தேன்' : 'Mark Read'}
          </AppText>
        </Animated.View>

        <Animated.View
          style={[
            styles.actionPanel,
            styles.deletePanel,
            { backgroundColor: colors.swipeDeleteBg, opacity: leftSwipeDeleteOpacity }
          ]}
        >
          <AppText variant="micro" weight="800" style={{ color: colors.swipeDeleteFg }}>
            {isTa ? 'நீக்கு' : 'Delete'}
          </AppText>
          <Ionicons name="trash-outline" size={20} color={colors.swipeDeleteFg} />
        </Animated.View>
      </View>

      {/* Fully opaque foreground card seated cleanly above swipe layers */}
      <Animated.View
        {...panResponder.panHandlers}
        style={[styles.foregroundWrap, { transform: [{ translateX }] }]}
      >
        <Pressable
          onPress={() => onPress(item)}
          onLongPress={() => onLongPress(item)}
          delayLongPress={360}
          accessibilityRole="button"
          accessibilityLabel={`${item.read ? '' : 'Unread. '}${item.title}. ${item.message}. ${item.relativeTime}`}
          style={({ pressed }) => [
            styles.card,
            {
              backgroundColor: cardBg,
              borderColor,
              borderWidth: selected ? 1.8 : StyleSheet.hairlineWidth,
              transform: [{ scale: pressed ? 0.992 : 1 }]
            }
          ]}
        >
          {/* LEFT: Circular category-specific icon */}
          <View
            style={[
              styles.iconCircle,
              {
                backgroundColor: selected
                  ? colors.iconUnreadBg
                  : isDark
                    ? colors.iconReadBg
                    : categoryTints[item.category]
              }
            ]}
          >
            <Ionicons
              name={selected ? 'checkmark' : item.icon}
              size={20}
              color={selected ? colors.iconUnreadFg : colors.iconReadFg}
            />
          </View>

          {/* CENTRE: Title, description, salon pill, timestamp */}
          <View style={styles.bodyCol}>
            <AppText
              variant="body"
              weight={!item.read ? '800' : '600'}
              numberOfLines={2}
              style={{ color: colors.title, lineHeight: 22 }}
            >
              {item.title}
            </AppText>

            {item.message ? (
              <AppText
                variant="caption"
                numberOfLines={3}
                style={{ color: colors.body, lineHeight: 18 }}
              >
                {item.message}
              </AppText>
            ) : null}

            <View style={styles.metaRow}>
              {item.salonName ? (
                <View style={[styles.salonPill, { backgroundColor: colors.pillBg }]}>
                  <AppText
                    variant="micro"
                    weight="600"
                    numberOfLines={1}
                    style={{ color: colors.body }}
                  >
                    {item.salonName}
                  </AppText>
                </View>
              ) : null}
              <AppText variant="micro" style={{ color: colors.muted }}>
                {item.relativeTime}
              </AppText>
            </View>
          </View>

          {/* RIGHT: Unread gold indicator + optional three-dot menu */}
          <View style={styles.rightCol}>
            {!item.read ? (
              <View style={[styles.unreadDot, { backgroundColor: colors.gold }]} />
            ) : (
              <View style={styles.unreadDotPlaceholder} />
            )}
            {!multiSelectMode ? (
              <TouchableOpacity
                onPress={() => onMenuPress(item)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={isTa ? 'விருப்பங்கள்' : 'Notification options'}
                style={styles.menuBtn}
              >
                <Ionicons name="ellipsis-vertical" size={16} color={colors.muted} />
              </TouchableOpacity>
            ) : null}
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 10,
    borderRadius: 18,
    overflow: 'hidden',
    position: 'relative'
  },
  actionsTrack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
    flexDirection: 'row',
    borderRadius: 18,
    overflow: 'hidden'
  },
  actionPanel: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18
  },
  readPanel: {
    justifyContent: 'flex-start'
  },
  deletePanel: {
    justifyContent: 'flex-end'
  },
  foregroundWrap: {
    zIndex: 2,
    borderRadius: 18
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 15,
    borderRadius: 18
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    flexShrink: 0
  },
  bodyCol: {
    flex: 1,
    minWidth: 0,
    gap: 4
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 3
  },
  salonPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    maxWidth: '100%'
  },
  rightCol: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 2,
    flexShrink: 0
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5
  },
  unreadDotPlaceholder: {
    width: 9,
    height: 9
  },
  menuBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
