import React, { useEffect, useRef } from 'react';
import {
  Animated,
  type GestureResponderEvent,
  Platform,
  Pressable,
  StyleSheet,
  Vibration,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Language } from '@quickcut/shared';
import { AppText, type ThemePreference, useTheme } from '@quickcut/ui';

export interface ThemeSelectorCardProps {
  value: ThemePreference;
  resolvedMode: 'light' | 'dark';
  language: Language;
  onSelect: (next: ThemePreference, origin?: { x: number; y: number } | null) => void;
}

const OPTIONS: ReadonlyArray<{
  key: ThemePreference;
  labelEn: string;
  labelTa: string;
  subEn?: string;
  subTa?: string;
  icon: 'phone-portrait-outline' | 'sunny-outline' | 'moon-outline';
}> = [
  {
    key: 'system',
    labelEn: 'System Default',
    labelTa: 'சாதன அமைப்பு',
    subEn: 'Recommended',
    subTa: 'பரிந்துரைக்கப்படுகிறது',
    icon: 'phone-portrait-outline'
  },
  {
    key: 'light',
    labelEn: 'Light Mode',
    labelTa: 'வெளிச்சம்',
    icon: 'sunny-outline'
  },
  {
    key: 'dark',
    labelEn: 'Dark Mode',
    labelTa: 'இருள்',
    icon: 'moon-outline'
  }
];

function MiniPreview({ kind }: { kind: ThemePreference }) {
  if (kind === 'system') {
    return (
      <View style={styles.previewBox}>
        <View style={[styles.previewHalf, { backgroundColor: '#FAF7F2' }]}>
          <View style={[styles.previewBar, { backgroundColor: '#3B2118' }]} />
          <View style={[styles.previewLine, { backgroundColor: '#FFFFFF' }]} />
        </View>
        <View style={[styles.previewHalf, { backgroundColor: '#12100F' }]}>
          <View style={[styles.previewBar, { backgroundColor: '#241914' }]} />
          <View style={[styles.previewLine, { backgroundColor: '#2B221E' }]} />
        </View>
      </View>
    );
  }
  const dark = kind === 'dark';
  return (
    <View style={[styles.previewBox, { backgroundColor: dark ? '#12100F' : '#FAF7F2' }]}>
      <View style={styles.previewFull}>
        <View style={[styles.previewBar, { backgroundColor: dark ? '#241914' : '#3B2118' }]} />
        <View style={[styles.previewLine, { backgroundColor: dark ? '#211B18' : '#FFFFFF' }]} />
        <View style={[styles.previewAccent, { backgroundColor: '#E4BA68' }]} />
      </View>
    </View>
  );
}

function ThemeOptionTile({
  option,
  selected,
  language,
  onSelect
}: {
  option: (typeof OPTIONS)[number];
  selected: boolean;
  language: Language;
  onSelect: (next: ThemePreference, origin?: { x: number; y: number } | null) => void;
}) {
  const theme = useTheme();
  const pressScale = useRef(new Animated.Value(1)).current;
  const checkScale = useRef(new Animated.Value(selected ? 1 : 0)).current;
  const iconPop = useRef(new Animated.Value(1)).current;
  const cardRef = useRef<React.ComponentRef<typeof View> | null>(null);

  useEffect(() => {
    Animated.spring(checkScale, {
      toValue: selected ? 1 : 0,
      speed: 26,
      bounciness: 6,
      useNativeDriver: true
    }).start();

    if (selected) {
      iconPop.setValue(0.86);
      Animated.spring(iconPop, {
        toValue: 1,
        speed: 24,
        bounciness: 5,
        useNativeDriver: true
      }).start();
    }
  }, [selected, checkScale, iconPop]);

  const handlePressIn = () => {
    Animated.spring(pressScale, {
      toValue: 0.96,
      speed: 40,
      bounciness: 0,
      useNativeDriver: true
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(pressScale, {
      toValue: 1,
      speed: 28,
      bounciness: 3,
      useNativeDriver: true
    }).start();
  };

  const handlePress = (event: GestureResponderEvent) => {
    if (Platform.OS !== 'web') {
      try {
        Vibration.vibrate(8);
      } catch {
        // Ignore unsupported vibration hardware
      }
    }

    const { pageX, pageY } = event.nativeEvent;
    if (Number.isFinite(pageX) && Number.isFinite(pageY) && (pageX > 0 || pageY > 0)) {
      onSelect(option.key, { x: pageX, y: pageY });
      return;
    }

    const node = cardRef.current as unknown as {
      measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
    } | null;
    if (node?.measureInWindow) {
      node.measureInWindow((x, y, w, h) => {
        onSelect(option.key, { x: x + w / 2, y: y + h / 2 });
      });
      return;
    }

    onSelect(option.key, null);
  };

  return (
    <Animated.View style={[styles.tileOuter, { transform: [{ scale: pressScale }] }]}>
      <View ref={cardRef} style={{ flex: 1 }}>
        <Pressable
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          onPress={handlePress}
          accessibilityRole="radio"
          accessibilityState={{ selected }}
          accessibilityLabel={language === 'ta' ? option.labelTa : option.labelEn}
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surface,
              borderColor: selected ? '#E4BA68' : theme.colors.border
            }
          ]}
        >
          <Animated.View
            pointerEvents="none"
            style={[styles.checkBadge, { opacity: checkScale, transform: [{ scale: checkScale }] }]}
          >
            <Ionicons name="checkmark" size={12} color="#241914" />
          </Animated.View>

          <MiniPreview kind={option.key} />

          <Animated.View style={{ transform: [{ scale: iconPop }] }}>
            <Ionicons
              name={option.icon}
              size={18}
              color={selected ? '#E4BA68' : theme.colors.textSecondary}
              style={styles.icon}
            />
          </Animated.View>

          <AppText
            variant="micro"
            weight={selected ? '800' : '600'}
            align="center"
            numberOfLines={2}
          >
            {language === 'ta' ? option.labelTa : option.labelEn}
          </AppText>

          {/* Reserve consistent height on all 3 tiles so there is zero vertical shift */}
          <AppText
            variant="micro"
            color="muted"
            align="center"
            numberOfLines={1}
            style={[styles.subLabel, !option.subEn && styles.subHidden]}
          >
            {option.subEn ? (language === 'ta' ? option.subTa : option.subEn) : ' '}
          </AppText>
        </Pressable>
      </View>
    </Animated.View>
  );
}

/**
 * 3-option visual preview theme selector: System Default, Light Mode, Dark Mode.
 * Constant card height & border width (2px) prevent any layout shift during theme switching.
 */
export function ThemeSelectorCard({
  value,
  resolvedMode,
  language,
  onSelect
}: ThemeSelectorCardProps) {
  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <AppText variant="caption" weight="700" color="secondary">
          {language === 'ta' ? 'தோற்றம் & தீம்' : 'Appearance & Theme'}
        </AppText>
        <AppText variant="micro" color="muted">
          {resolvedMode === 'dark'
            ? language === 'ta'
              ? 'இருள் பயன்முறை'
              : 'Currently Dark'
            : language === 'ta'
              ? 'வெளிச்ச பயன்முறை'
              : 'Currently Light'}
        </AppText>
      </View>

      <View style={styles.grid}>
        {OPTIONS.map(opt => (
          <ThemeOptionTile
            key={opt.key}
            option={opt}
            selected={value === opt.key}
            language={language}
            onSelect={onSelect}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  grid: {
    flexDirection: 'row',
    gap: 8
  },
  tileOuter: {
    flex: 1
  },
  card: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 2, // Constant width across selected & unselected states -> zero jitter!
    padding: 8,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    minHeight: 118
  },
  checkBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#E4BA68',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2
  },
  previewBox: {
    width: '100%',
    height: 40,
    borderRadius: 8,
    overflow: 'hidden',
    flexDirection: 'row',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(113,103,98,0.28)'
  },
  previewHalf: {
    flex: 1,
    padding: 3,
    gap: 3
  },
  previewFull: {
    flex: 1,
    padding: 4,
    gap: 3
  },
  previewBar: {
    height: 8,
    borderRadius: 3
  },
  previewLine: {
    height: 10,
    borderRadius: 3
  },
  previewAccent: {
    height: 4,
    width: '55%',
    borderRadius: 2
  },
  icon: {
    marginTop: 2
  },
  subLabel: {
    fontSize: 9,
    lineHeight: 11,
    height: 12
  },
  subHidden: {
    opacity: 0
  }
});
