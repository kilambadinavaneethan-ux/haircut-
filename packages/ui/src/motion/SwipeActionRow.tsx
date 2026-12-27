import React, { useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText } from '../components/AppText';
import { type IoniconName, useTheme } from '../theme';
import { useHapticFeedback, useReducedMotion } from './useMotionPreferences';

export interface SwipeAction {
  key: string;
  label: string;
  icon: IoniconName;
  tone?: 'accent' | 'danger' | 'success' | 'neutral';
  onPress: () => void;
}

export interface SwipeActionRowProps {
  leftAction?: SwipeAction;
  rightAction?: SwipeAction;
  hapticsEnabled?: boolean;
  /** Accessible inline button fallback for web/screen readers without requiring swipe. */
  showAccessibleButtons?: boolean;
  children: React.ReactNode;
}

const MAX_REVEAL = 92;

/**
 * 06. Swipe Actions Row.
 * Follows finger naturally, reveals action buttons gradually, never auto-executes destructive
 * actions on accidental swipe, and provides accessible button alternatives.
 */
export function SwipeActionRow({
  leftAction,
  rightAction,
  hapticsEnabled = true,
  showAccessibleButtons = false,
  children
}: SwipeActionRowProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const { trigger } = useHapticFeedback(hapticsEnabled);
  const translateX = useRef(new Animated.Value(0)).current;
  const currentOffsetRef = useRef(0);
  const [openSide, setOpenSide] = useState<'none' | 'left' | 'right'>('none');

  const animateTo = (toValue: number, side: 'none' | 'left' | 'right') => {
    currentOffsetRef.current = toValue;
    setOpenSide(side);
    if (reduced) {
      translateX.setValue(toValue);
      return;
    }
    Animated.spring(translateX, {
      toValue,
      damping: 22,
      stiffness: 260,
      useNativeDriver: true
    }).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, g) =>
        Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
      onPanResponderMove: (_evt, g) => {
        const minX = rightAction ? -MAX_REVEAL : 0;
        const maxX = leftAction ? MAX_REVEAL : 0;
        const next = Math.max(minX, Math.min(maxX, currentOffsetRef.current + g.dx));
        translateX.setValue(next);
      },
      onPanResponderRelease: (_evt, g) => {
        const endX = currentOffsetRef.current + g.dx;
        if (leftAction && endX > MAX_REVEAL * 0.45) {
          trigger('light');
          animateTo(MAX_REVEAL, 'left');
        } else if (rightAction && endX < -MAX_REVEAL * 0.45) {
          trigger('light');
          animateTo(-MAX_REVEAL, 'right');
        } else {
          animateTo(0, 'none');
        }
      },
      onPanResponderTerminate: () => {
        animateTo(0, 'none');
      }
    })
  ).current;

  const toneBg = (tone?: SwipeAction['tone']) => {
    if (tone === 'danger') return theme.colors.status.danger.solid;
    if (tone === 'success') return theme.colors.status.success.solid;
    if (tone === 'accent') return theme.colors.accent;
    return theme.colors.surfaceMuted;
  };

  const toneFg = (tone?: SwipeAction['tone']) => {
    if (tone === 'accent') return '#21130D';
    if (tone === 'danger' || tone === 'success') return '#FFFFFF';
    return theme.colors.text;
  };

  const fireAction = (action: SwipeAction) => {
    animateTo(0, 'none');
    action.onPress();
  };

  return (
    <View style={styles.container}>
      {leftAction ? (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => fireAction(leftAction)}
          accessibilityRole="button"
          accessibilityLabel={leftAction.label}
          style={[
            styles.actionBtn,
            styles.leftAction,
            { backgroundColor: toneBg(leftAction.tone) }
          ]}
        >
          <Ionicons name={leftAction.icon} size={18} color={toneFg(leftAction.tone)} />
          <AppText variant="micro" weight="800" style={{ color: toneFg(leftAction.tone) }}>
            {leftAction.label}
          </AppText>
        </TouchableOpacity>
      ) : null}

      {rightAction ? (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => fireAction(rightAction)}
          accessibilityRole="button"
          accessibilityLabel={rightAction.label}
          style={[
            styles.actionBtn,
            styles.rightAction,
            { backgroundColor: toneBg(rightAction.tone) }
          ]}
        >
          <Ionicons name={rightAction.icon} size={18} color={toneFg(rightAction.tone)} />
          <AppText variant="micro" weight="800" style={{ color: toneFg(rightAction.tone) }}>
            {rightAction.label}
          </AppText>
        </TouchableOpacity>
      ) : null}

      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.foreground,
          { backgroundColor: theme.colors.surface, transform: [{ translateX }] }
        ]}
      >
        {children}
      </Animated.View>

      {showAccessibleButtons && openSide === 'none' ? (
        <View style={styles.a11yRow}>
          {leftAction ? (
            <TouchableOpacity onPress={() => fireAction(leftAction)} hitSlop={8}>
              <AppText variant="micro" weight="700" color="secondary">
                {leftAction.label}
              </AppText>
            </TouchableOpacity>
          ) : null}
          {rightAction ? (
            <TouchableOpacity onPress={() => fireAction(rightAction)} hitSlop={8}>
              <AppText variant="micro" weight="700" color="danger">
                {rightAction.label}
              </AppText>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 14
  },
  foreground: {
    zIndex: 2
  },
  actionBtn: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: MAX_REVEAL,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    zIndex: 1
  },
  leftAction: {
    left: 0
  },
  rightAction: {
    right: 0
  },
  a11yRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    paddingHorizontal: 12,
    paddingBottom: 6
  }
});
