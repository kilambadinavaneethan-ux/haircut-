import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from '../theme';
import {
  AppText,
  Avatar,
  Button,
  Card,
  Chip,
  ConfirmDialog,
  DetailRow,
  EmptyState,
  ErrorBanner,
  FilterChips,
  FloatingTabBar,
  FloatingTabItem,
  IconButton,
  Input,
  LoadingState,
  ModalSheet,
  Screen,
  SearchBar,
  SectionCard,
  SegmentedControl,
  Skeleton,
  StatCard,
  StatusPill,
  UI_FLOATING_TAB_BAR_HEIGHT,
  showConfirmDialog
} from '../components';

type GalleryTab = 'home' | 'queue' | 'staff' | 'profile';

const GALLERY_TABS: readonly FloatingTabItem<GalleryTab>[] = [
  { key: 'home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
  { key: 'queue', label: 'Queue', icon: 'people-outline', activeIcon: 'people', badge: 4 },
  { key: 'staff', label: 'Staff', icon: 'cut-outline', activeIcon: 'cut', dot: true },
  { key: 'profile', label: 'Profile', icon: 'person-outline', activeIcon: 'person' }
];

function ThemeGalleryContent({ onBack }: { onBack?: () => void }) {
  const theme = useTheme();
  const [search, setSearch] = useState('');
  const [chipFilter, setChipFilter] = useState<'all' | 'waiting' | 'served'>('all');
  const [segment, setSegment] = useState<'flat' | 'percent'>('flat');
  const [textVal, setTextVal] = useState('');
  const [passVal, setPassVal] = useState('Barber123!');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<GalleryTab>('home');
  const [standaloneChip, setStandaloneChip] = useState(true);

  const swatches: { name: string; color: string; border?: string }[] = [
    { name: 'background', color: theme.colors.background, border: theme.colors.border },
    { name: 'surface', color: theme.colors.surface, border: theme.colors.border },
    { name: 'surfaceMuted', color: theme.colors.surfaceMuted, border: theme.colors.border },
    { name: 'ink (espresso)', color: theme.colors.ink },
    { name: 'accent (gold)', color: theme.colors.accent },
    { name: 'accentSoft', color: theme.colors.accentSoft, border: theme.colors.accentBorder },
    { name: 'success', color: theme.colors.status.success.solid },
    { name: 'warning', color: theme.colors.status.warning.solid },
    { name: 'danger', color: theme.colors.status.danger.solid }
  ];

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
      <Screen scroll bottomPadding={UI_FLOATING_TAB_BAR_HEIGHT + 24}>
        <View style={styles.topRow}>
          {onBack ? (
            <IconButton
              icon="arrow-back"
              variant="surface"
              onPress={onBack}
              accessibilityLabel="Back to QuickCut Apps"
            />
          ) : null}
          <View style={styles.titleCol}>
            <AppText variant="title" weight="800">
              QuickCut UI Gallery
            </AppText>
            <AppText variant="caption" color="secondary">
              White-Mixed Theme (Linen + Espresso + Gold)
            </AppText>
          </View>
        </View>

        <SectionCard
          title="Color Swatches"
          subtitle="Semantic tokens mapped from COLORS.light"
          style={styles.section}
        >
          <View style={styles.swatchGrid}>
            {swatches.map(s => (
              <View key={s.name} style={styles.swatchItem}>
                <View
                  style={[
                    styles.swatchBox,
                    {
                      backgroundColor: s.color,
                      borderColor: s.border ?? s.color,
                      borderRadius: theme.radius.sm
                    }
                  ]}
                />
                <AppText variant="micro" color="secondary" numberOfLines={1}>
                  {s.name}
                </AppText>
              </View>
            ))}
          </View>
        </SectionCard>

        <SectionCard title="Typography & Status" style={styles.section}>
          <AppText variant="display">Display Title</AppText>
          <AppText variant="heading">Heading Text</AppText>
          <AppText variant="body" color="secondary" style={styles.sp}>
            Body copy on crisp white surface for high contrast readability.
          </AppText>
          <View style={[styles.rowWrap, styles.sp]}>
            <StatusPill label="Approved" tone="success" icon="checkmark-circle-outline" />
            <StatusPill label="Pending" tone="warning" icon="time-outline" />
            <StatusPill label="Suspended" tone="danger" icon="close-circle-outline" />
            <StatusPill label="VIP Gold" tone="accent" icon="sparkles-outline" />
            <StatusPill label="Info" tone="info" />
          </View>
          <View style={[styles.rowWrap, styles.sp]}>
            <Avatar name="Alex Miller" size="sm" variant="ink" />
            <Avatar name="Sam Barber" size="md" variant="accent" />
            <Avatar name="Quick Cut" size="lg" variant="subtle" />
          </View>
        </SectionCard>

        <SectionCard title="Buttons & Icon Buttons" style={styles.section}>
          <View style={styles.colGap}>
            <Button
              label="Primary (Espresso)"
              onPress={() => {}}
              variant="primary"
              icon="cut-outline"
              fullWidth
            />
            <Button
              label="Accent (Gold)"
              onPress={() => {}}
              variant="accent"
              icon="sparkles-outline"
              fullWidth
            />
            <Button label="Outline Button" onPress={() => {}} variant="outline" fullWidth />
            <Button label="Danger Action" onPress={() => {}} variant="danger" fullWidth />
            <Button label="Loading State" onPress={() => {}} variant="primary" loading fullWidth />
          </View>
          <View style={[styles.rowWrap, styles.sp]}>
            <IconButton
              icon="qr-code-outline"
              variant="ink"
              onPress={() => {}}
              accessibilityLabel="Scan QR"
            />
            <IconButton
              icon="add"
              variant="accent"
              onPress={() => {}}
              accessibilityLabel="Add item"
            />
            <IconButton
              icon="refresh"
              variant="surface"
              onPress={() => {}}
              accessibilityLabel="Refresh"
            />
            <IconButton
              icon="trash-outline"
              variant="danger"
              onPress={() => {}}
              accessibilityLabel="Delete"
            />
          </View>
        </SectionCard>

        <SectionCard title="Stats & Detail Rows" style={styles.section}>
          <View style={styles.rowGap}>
            <StatCard
              label="Waiting"
              value={12}
              subLabel="Est. 25 min"
              iconName="people-outline"
              tone="accent"
            />
            <StatCard
              label="Served"
              value={38}
              subLabel="Today"
              iconName="checkmark-done-outline"
              tone="success"
            />
          </View>
          <View style={styles.sp}>
            <DetailRow
              label="Shop Name"
              value="Crown & Blade Barbershop"
              icon="storefront-outline"
            />
            <DetailRow label="Hours" value="09:00 AM – 09:00 PM" icon="time-outline" />
            <DetailRow
              label="Commission"
              value="Rs 5 per app booking"
              icon="cash-outline"
              isLast
              onPress={() => {}}
            />
          </View>
        </SectionCard>

        <SectionCard title="Inputs, Filters & Controls" style={styles.section}>
          <SearchBar
            value={search}
            onChangeText={setSearch}
            placeholder="Search shops or customers..."
            style={styles.spBottom}
          />
          <FilterChips
            options={[
              { key: 'all', label: 'All', count: 14 },
              { key: 'waiting', label: 'Waiting', count: 9 },
              { key: 'served', label: 'Served', count: 5 }
            ]}
            value={chipFilter}
            onChange={setChipFilter}
            style={styles.spBottom}
          />
          <View style={styles.spBottom}>
            <Chip
              label={standaloneChip ? 'QR Verified Only' : 'Include Walk-ins'}
              selected={standaloneChip}
              icon="qr-code-outline"
              onPress={() => setStandaloneChip(v => !v)}
            />
          </View>
          <SegmentedControl
            options={[
              { key: 'flat', label: 'Flat Rs' },
              { key: 'percent', label: '% Rate' }
            ]}
            value={segment}
            onChange={setSegment}
            style={styles.spBottom}
          />
          <Input
            label="Shop Name"
            placeholder="e.g. Royal Cuts"
            value={textVal}
            onChangeText={setTextVal}
            leftIcon="storefront-outline"
            helperText="Visible to nearby customers"
          />
          <Input
            label="Password"
            value={passVal}
            onChangeText={setPassVal}
            leftIcon="lock-closed-outline"
            secureTextEntry
            errorText={passVal.length < 6 ? 'Minimum 6 characters required' : undefined}
          />
        </SectionCard>

        <SectionCard title="Feedback, Sheet & Confirm" style={styles.section}>
          <ErrorBanner
            message="Could not sync latest queue updates."
            onRetry={() => {}}
            style={styles.spBottom}
          />
          <EmptyState
            title="No Pending Tickets"
            subtitle="All customer requests have been resolved."
            icon="checkmark-circle-outline"
            actionLabel="Refresh Queue"
            onAction={() => {}}
            style={styles.spBottom}
          />
          <Card muted style={styles.spBottom}>
            <Skeleton width="60%" height={16} style={styles.spBottom} />
            <Skeleton width="90%" height={12} style={styles.spBottom} />
            <LoadingState message="Syncing barbershop state..." />
          </Card>
          <View style={styles.rowGap}>
            <Button
              label="Open ModalSheet"
              variant="primary"
              onPress={() => setSheetOpen(true)}
              style={styles.flexOne}
            />
            <Button
              label="Confirm Sheet"
              variant="outline"
              onPress={() => setConfirmOpen(true)}
              style={styles.flexOne}
            />
          </View>
          <View style={styles.sp}>
            <Button
              label="Native Alert Confirm"
              variant="ghost"
              onPress={() =>
                showConfirmDialog({
                  title: 'Approve Shop?',
                  message: 'Shop will become visible to customers immediately.',
                  onConfirm: () => {}
                })
              }
            />
          </View>
        </SectionCard>
      </Screen>

      <FloatingTabBar tabs={GALLERY_TABS} activeTab={activeTab} onSelectTab={setActiveTab} />

      <ModalSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Sample Bottom Sheet"
        subtitle="Espresso + Gold White-Mixed UI"
      >
        <AppText variant="body" color="secondary" style={styles.spBottom}>
          Bottom sheets cleanly overlay content with warm espresso shadows and a 44pt close action.
        </AppText>
        <Button label="Done" variant="primary" onPress={() => setSheetOpen(false)} fullWidth />
      </ModalSheet>

      <ConfirmDialog
        visible={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirm Action"
        message="This demonstrates the declarative ConfirmDialog modal built on ModalSheet."
        confirmLabel="Proceed"
        onConfirm={() => setConfirmOpen(false)}
      />
    </View>
  );
}

export interface ThemeGalleryProps {
  onBack?: () => void;
}

export function ThemeGallery({ onBack }: ThemeGalleryProps) {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ThemeGalleryContent onBack={onBack} />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

export default ThemeGallery;

const styles = StyleSheet.create({
  root: {
    flex: 1
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16
  },
  titleCol: {
    flex: 1,
    minWidth: 0
  },
  section: {
    marginBottom: 14
  },
  swatchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10
  },
  swatchItem: {
    width: '30%',
    gap: 4
  },
  swatchBox: {
    height: 36,
    borderWidth: 1
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8
  },
  rowGap: {
    flexDirection: 'row',
    gap: 10
  },
  colGap: {
    gap: 10
  },
  sp: {
    marginTop: 12
  },
  spBottom: {
    marginBottom: 12
  },
  flexOne: {
    flex: 1
  }
});
