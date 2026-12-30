import React, { useState } from 'react';
import { ScrollView, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../components/AppText';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { IconButton } from '../components/IconButton';
import { PasswordRequirements } from '../components/ux/PasswordRequirements';
import { darkTheme, lightTheme, ThemeProvider, useTheme } from '../theme';
import { AnimatedEmptyState } from './AnimatedEmptyState';
import { AnimatedInput } from './AnimatedInput';
import { AnimatedProgressTracker } from './AnimatedProgressTracker';
import { AnimatedSelectionStack } from './AnimatedSelectionStack';
import { CircularThemeReveal } from './CircularThemeReveal';
import { ContextualFloatingToolbar } from './ContextualFloatingToolbar';
import { ElasticList } from './ElasticList';
import { HoldToConfirmButton } from './HoldToConfirmButton';
import { MOTION_DURATIONS, type MotionSpeed } from './motionConfig';
import { ParticleFeedback } from './ParticleFeedback';
import { ContentReveal, SkeletonCard } from './SkeletonLoader';
import { SwipeActionRow } from './SwipeActionRow';

const SAMPLE_SERVICES = [
  { id: 'svc-1', label: 'Haircut · ₹180' },
  { id: 'svc-2', label: 'Beard Trim · ₹150' },
  { id: 'svc-3', label: 'Hair Spa · ₹320' }
];

function PlaygroundBody({
  onBack,
  isDark,
  onToggleTheme
}: {
  onBack?: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}) {
  const theme = useTheme();
  const [speed, setSpeed] = useState<MotionSpeed>('normal');
  const [reduced, setReduced] = useState(false);
  const [haptics, setHaptics] = useState(true);
  const [revealKey, setRevealKey] = useState(0);
  const [stepIdx, setStepIdx] = useState(2);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [inputVal, setInputVal] = useState('TR-ST-100251');
  const [passwordVal, setPasswordVal] = useState('Trimmly');
  const [shakeKey, setShakeKey] = useState(0);
  const [particleKey, setParticleKey] = useState(0);
  const [holdStatus, setHoldStatus] = useState('Idle');
  const [swipeStatus, setSwipeStatus] = useState('Swipe row left or right');
  const [selectedIds, setSelectedIds] = useState<string[]>(['svc-1']);
  const [emptyKind, setEmptyKind] = useState<'empty' | 'no_results' | 'error'>('empty');

  const steps = ['Joined', 'Waiting', 'Checked In', 'In Service', 'Completed'].map((label, i) => ({
    key: label,
    label,
    state:
      i < stepIdx ? ('done' as const) : i === stepIdx ? ('active' as const) : ('pending' as const)
  }));

  const speedDuration =
    speed === 'relaxed'
      ? Math.round(MOTION_DURATIONS.themeReveal * 1.18)
      : MOTION_DURATIONS.themeReveal;

  const selectedItems = SAMPLE_SERVICES.filter(s => selectedIds.includes(s.id));

  const toggleService = (id: string) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const resetAll = () => {
    setStepIdx(0);
    setShowSkeleton(true);
    setHoldStatus('Idle');
    setSwipeStatus('Swipe row left or right');
    setSelectedIds([]);
    setEmptyKind('empty');
  };

  const playDemo = () => {
    setRevealKey(k => k + 1);
    setStepIdx(prev => (prev + 1) % 5);
    setShowSkeleton(prev => !prev);
    setParticleKey(k => k + 1);
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: theme.colors.background }]}
      edges={['top', 'bottom', 'left', 'right']}
    >
      <CircularThemeReveal
        triggerKey={revealKey}
        color={theme.colors.background}
        durationMs={speedDuration}
        disabled={reduced}
      />

      <ElasticList contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          {onBack ? (
            <IconButton
              icon="arrow-back"
              variant="surface"
              onPress={onBack}
              accessibilityLabel="Back"
            />
          ) : null}
          <View style={{ flex: 1 }}>
            <AppText variant="title" weight="800">
              Micro-Interaction Playground
            </AppText>
            <AppText variant="caption" color="secondary">
              Dev-only sandbox · Synthetic data · Zero DB writes
            </AppText>
          </View>
        </View>

        {/* Global Controls */}
        <Card style={styles.card}>
          <AppText variant="subheading" weight="800">
            Playback &amp; Preferences
          </AppText>
          <View style={styles.rowWrap}>
            <Button label="Play / Replay" size="sm" onPress={playDemo} />
            <Button label="Reset" size="sm" variant="outline" onPress={resetAll} />
            <Button
              label={speed === 'relaxed' ? 'Slow Motion' : 'Normal Speed'}
              size="sm"
              variant="outline"
              onPress={() => setSpeed(s => (s === 'normal' ? 'relaxed' : 'normal'))}
            />
            <Button
              label={isDark ? 'Light Mode' : 'Dark Mode'}
              size="sm"
              variant="outline"
              onPress={() => {
                setRevealKey(k => k + 1);
                onToggleTheme();
              }}
            />
          </View>
          <View style={styles.switchRow}>
            <AppText variant="caption" weight="700">
              Reduced Motion
            </AppText>
            <Switch value={reduced} onValueChange={setReduced} />
          </View>
          <View style={styles.switchRow}>
            <AppText variant="caption" weight="700">
              Haptics
            </AppText>
            <Switch value={haptics} onValueChange={setHaptics} />
          </View>
        </Card>

        {/* 01 & 09: Circular Theme Reveal + Golden Particles */}
        <Card style={styles.card}>
          <AppText variant="body" weight="800">
            01. Circular Theme Reveal &amp; 09. Particle Feedback
          </AppText>
          <View style={styles.particleStage}>
            <Button
              label="Trigger Golden Sparkles"
              size="sm"
              onPress={() => setParticleKey(k => k + 1)}
            />
            <ParticleFeedback triggerKey={particleKey} enabled={!reduced} />
          </View>
        </Card>

        {/* 02: Progress Indicator */}
        <Card style={styles.card}>
          <AppText variant="body" weight="800">
            02. Animated Progress Indicator
          </AppText>
          <AnimatedProgressTracker steps={steps} indeterminate={stepIdx === 2} />
          <View style={styles.rowWrap}>
            <Button
              label="Next Step"
              size="sm"
              variant="outline"
              onPress={() => setStepIdx(i => (i + 1) % 5)}
            />
          </View>
        </Card>

        {/* 03: Skeleton Loader */}
        <Card style={styles.card}>
          <AppText variant="body" weight="800">
            03. Skeleton Loading Transition
          </AppText>
          <Button
            label={showSkeleton ? 'Reveal Content' : 'Show Skeleton'}
            size="sm"
            variant="outline"
            onPress={() => setShowSkeleton(s => !s)}
          />
          {showSkeleton ? (
            <SkeletonCard lines={4} active={!reduced} />
          ) : (
            <ContentReveal visible>
              <Card muted>
                <AppText variant="body" weight="700">
                  Kaveri Grooming Studio
                </AppText>
                <View style={styles.ratingRow}>
                  <AppText variant="caption" color="secondary">
                    4.8
                  </AppText>
                  <Ionicons name="star" size={12} color={theme.colors.accent} />
                  <AppText variant="caption" color="secondary">
                    · 1.2 km · Ready in 10 min
                  </AppText>
                </View>
              </Card>
            </ContentReveal>
          )}
        </Card>

        {/* 04: Animated Input Feedback */}
        <Card style={styles.card}>
          <AppText variant="body" weight="800">
            04. Animated Input Feedback
          </AppText>
          <AnimatedInput
            label="Worker ID"
            value={inputVal}
            onChangeText={setInputVal}
            valid={/^TR-ST-\d{6}$/.test(inputVal.trim())}
            error={inputVal.trim() === '' ? 'Worker ID is required.' : null}
            shakeTrigger={shakeKey}
          />
          <AnimatedInput
            label="Password"
            value={passwordVal}
            onChangeText={setPasswordVal}
            secureTextEntry
          />
          <PasswordRequirements password={passwordVal} />
          <Button
            label="Simulate Invalid Shake"
            size="sm"
            variant="outline"
            onPress={() => {
              setInputVal('');
              setShakeKey(k => k + 1);
            }}
          />
        </Card>

        {/* 06: Swipe Actions */}
        <Card style={styles.card}>
          <AppText variant="body" weight="800">
            06. Swipe Actions
          </AppText>
          <AppText variant="micro" color="secondary">
            {swipeStatus}
          </AppText>
          <SwipeActionRow
            hapticsEnabled={haptics}
            showAccessibleButtons
            leftAction={{
              key: 'read',
              label: 'Mark Read',
              icon: 'checkmark-done-outline',
              tone: 'success',
              onPress: () => setSwipeStatus('Marked as read (demo)')
            }}
            rightAction={{
              key: 'dismiss',
              label: 'Dismiss',
              icon: 'trash-outline',
              tone: 'danger',
              onPress: () => setSwipeStatus('Dismiss requested (no data deleted)')
            }}
          >
            <View style={{ padding: 14 }}>
              <AppText variant="body" weight="700">
                Your turn is approaching
              </AppText>
              <AppText variant="caption" color="secondary">
                Swipe left or right to reveal actions
              </AppText>
            </View>
          </SwipeActionRow>
        </Card>

        {/* 07: Hold to Confirm */}
        <Card style={styles.card}>
          <AppText variant="body" weight="800">
            07. Hold to Confirm (1.4s Safeguard)
          </AppText>
          <AppText variant="micro" color="secondary">
            Status: {holdStatus}
          </AppText>
          <HoldToConfirmButton
            label="Hold to Confirm Withdrawal"
            hapticsEnabled={haptics}
            onConfirm={() => setHoldStatus('Confirmed after full hold (demo)!')}
          />
          <HoldToConfirmButton
            label="Hold to Cancel Appointment"
            destructive
            hapticsEnabled={haptics}
            onConfirm={() => setHoldStatus('Cancelled after full hold (demo)!')}
          />
        </Card>

        {/* 08 & 10: Selection Stack + Contextual Floating Toolbar */}
        <Card style={styles.card}>
          <AppText variant="body" weight="800">
            08. Floating Toolbar &amp; 10. Multi-Selection Stack
          </AppText>
          <View style={styles.rowWrap}>
            {SAMPLE_SERVICES.map(svc => {
              const selected = selectedIds.includes(svc.id);
              return (
                <TouchableOpacity
                  key={svc.id}
                  onPress={() => toggleService(svc.id)}
                  style={[
                    styles.selectChip,
                    {
                      backgroundColor: selected ? theme.colors.accent : theme.colors.surfaceMuted,
                      borderColor: selected ? theme.colors.accent : theme.colors.border
                    }
                  ]}
                >
                  <AppText
                    variant="micro"
                    weight="800"
                    style={{ color: selected ? '#21130D' : theme.colors.text }}
                  >
                    {svc.label}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
          <AnimatedSelectionStack
            items={selectedItems}
            onRemove={toggleService}
            onSelectAll={() => setSelectedIds(SAMPLE_SERVICES.map(s => s.id))}
            onClear={() => setSelectedIds([])}
          />
          <ContextualFloatingToolbar
            visible={selectedIds.length > 0}
            summary={`${selectedIds.length} service${selectedIds.length === 1 ? '' : 's'} selected`}
            actions={[
              {
                key: 'continue',
                label: 'Continue',
                icon: 'arrow-forward',
                onPress: () => setParticleKey(k => k + 1)
              }
            ]}
            onClear={() => setSelectedIds([])}
          />
        </Card>

        {/* 11: Animated Empty-State Transitions */}
        <Card style={styles.card}>
          <AppText variant="body" weight="800">
            11. Animated Empty-State Transitions
          </AppText>
          <View style={styles.rowWrap}>
            {(['empty', 'no_results', 'error'] as const).map(k => (
              <Button
                key={k}
                label={k}
                size="sm"
                variant={emptyKind === k ? 'primary' : 'outline'}
                onPress={() => setEmptyKind(k)}
              />
            ))}
          </View>
          <AnimatedEmptyState
            kind={emptyKind}
            showTrimlyLogo={emptyKind === 'empty'}
            title={
              emptyKind === 'empty'
                ? 'Your favourites are waiting.'
                : emptyKind === 'no_results'
                  ? 'No matching salons found.'
                  : 'Unable to load right now.'
            }
            subtitle={
              emptyKind === 'empty'
                ? 'Save salons you love for faster bookings.'
                : emptyKind === 'no_results'
                  ? 'Try clearing your active search filters.'
                  : 'Check your connection and retry.'
            }
            actionLabel={emptyKind === 'error' ? 'Retry' : 'Explore Salons'}
            onAction={() => setEmptyKind('empty')}
          />
        </Card>
      </ElasticList>
    </SafeAreaView>
  );
}

export default function MicroInteractionPlayground({ onBack }: { onBack?: () => void }) {
  const [dark, setDark] = useState(false);

  return (
    <SafeAreaProvider>
      <ThemeProvider
        mode={dark ? 'dark' : 'light'}
        customLightTheme={lightTheme}
        customDarkTheme={darkTheme}
        storageNamespace="trimly-motion-playground"
      >
        <ScrollView style={{ display: 'none' }} />
        <PlaygroundBody onBack={onBack} isDark={dark} onToggleTheme={() => setDark(d => !d)} />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  card: { gap: 10 },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  particleStage: {
    position: 'relative',
    alignItems: 'center',
    paddingVertical: 14
  },
  selectChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7
  }
});
