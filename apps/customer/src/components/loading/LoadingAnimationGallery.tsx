import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button } from '@quickcut/ui';
import { TrimlyAnimationView } from './animations';
import { selectNextLoadingAnimation } from './LoadingAnimationManager';
import {
  LOADING_ANIMATION_REGISTRY,
  type LoadingAnimationId,
  TRIMLY_LOADING_THEME
} from './LoadingAnimationRegistry';

export interface LoadingAnimationGalleryProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * Development-only gallery to visually inspect all 25 Trimmly loading animations.
 * Never exposed in production builds.
 */
export function LoadingAnimationGallery({ visible, onClose }: LoadingAnimationGalleryProps) {
  if (!__DEV__) return null;

  return <GalleryInner visible={visible} onClose={onClose} />;
}

function GalleryInner({ visible, onClose }: LoadingAnimationGalleryProps) {
  const [darkMode, setDarkMode] = useState(false);
  const [size, setSize] = useState<number>(56);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [replayKey, setReplayKey] = useState(0);
  const [randomPick, setRandomPick] = useState<LoadingAnimationId>('scissors_cutting');

  const pal = darkMode ? TRIMLY_LOADING_THEME.dark : TRIMLY_LOADING_THEME.light;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.container, { backgroundColor: pal.background }]}>
        <View style={[styles.header, { borderBottomColor: pal.border }]}>
          <AppText variant="heading" weight="800" style={{ color: pal.text }}>
            Loading Gallery (25)
          </AppText>
          <TouchableOpacity onPress={onClose} hitSlop={8} accessibilityLabel="Close gallery">
            <Ionicons name="close" size={24} color={pal.text} />
          </TouchableOpacity>
        </View>

        <View style={[styles.controls, { borderBottomColor: pal.border }]}>
          <View style={styles.chipRow}>
            <TouchableOpacity
              onPress={() => setDarkMode(d => !d)}
              style={[styles.chip, { borderColor: pal.gold, backgroundColor: pal.surface }]}
            >
              <AppText variant="micro" weight="800" style={{ color: pal.text }}>
                {darkMode ? 'Dark Mode' : 'Light Mode'}
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setReducedMotion(r => !r)}
              style={[
                styles.chip,
                { borderColor: reducedMotion ? pal.gold : pal.border, backgroundColor: pal.surface }
              ]}
            >
              <AppText variant="micro" weight="800" style={{ color: pal.text }}>
                Reduced: {reducedMotion ? 'ON' : 'OFF'}
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setReplayKey(k => k + 1)}
              style={[styles.chip, { borderColor: pal.border, backgroundColor: pal.surface }]}
            >
              <AppText variant="micro" weight="800" style={{ color: pal.text }}>
                Replay All
              </AppText>
            </TouchableOpacity>
          </View>

          <View style={styles.chipRow}>
            {[
              { label: 'S (24px)', val: 24 },
              { label: 'M (56px)', val: 56 },
              { label: 'L (88px)', val: 88 }
            ].map(opt => (
              <TouchableOpacity
                key={opt.label}
                onPress={() => setSize(opt.val)}
                style={[
                  styles.chip,
                  {
                    borderColor: size === opt.val ? pal.gold : pal.border,
                    backgroundColor: size === opt.val ? pal.primary : pal.surface
                  }
                ]}
              >
                <AppText
                  variant="micro"
                  weight="800"
                  style={{ color: size === opt.val ? pal.background : pal.text }}
                >
                  {opt.label}
                </AppText>
              </TouchableOpacity>
            ))}
          </View>

          <View
            style={[styles.randomCard, { backgroundColor: pal.surface, borderColor: pal.gold }]}
          >
            <TrimlyAnimationView
              key={`rand-${randomPick}-${replayKey}`}
              id={randomPick}
              size={Math.min(72, size)}
              darkMode={darkMode}
              reducedMotion={reducedMotion}
              progress={68}
            />
            <View style={{ flex: 1, gap: 6 }}>
              <AppText variant="caption" weight="800" style={{ color: pal.text }}>
                Random: {randomPick}
              </AppText>
              <Button
                label="Next Random"
                size="sm"
                onPress={() => setRandomPick(selectNextLoadingAnimation('general'))}
              />
            </View>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.grid}>
          {LOADING_ANIMATION_REGISTRY.map(item => (
            <View
              key={`${item.id}-${replayKey}`}
              style={[
                styles.card,
                {
                  backgroundColor: pal.surface,
                  borderColor: item.isTrimlyExclusive ? pal.gold : pal.border
                }
              ]}
            >
              <View style={styles.stage}>
                <TrimlyAnimationView
                  id={item.id}
                  size={size}
                  darkMode={darkMode}
                  active
                  reducedMotion={reducedMotion}
                  progress={item.isDeterminate ? 68 : undefined}
                />
              </View>
              <AppText variant="caption" weight="800" align="center" style={{ color: pal.text }}>
                {String(item.index).padStart(2, '0')}. {item.name}
              </AppText>
              {item.isTrimlyExclusive ? (
                <AppText variant="micro" weight="800" style={{ color: pal.gold }}>
                  Trimmly Exclusive
                </AppText>
              ) : null}
              {item.isDeterminate ? (
                <AppText variant="micro" style={{ color: pal.textSecondary }}>
                  Sample 68%
                </AppText>
              ) : null}
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1
  },
  controls: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    borderBottomWidth: 1
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6
  },
  randomCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12
  },
  grid: {
    padding: 16,
    gap: 12
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    gap: 8
  },
  stage: {
    minHeight: 84,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
