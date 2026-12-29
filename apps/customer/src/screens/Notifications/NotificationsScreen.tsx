import React, { useMemo, useState } from 'react';
import {
  Modal,
  Animated,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AppText,
  Button,
  ErrorBanner,
  LoadingSkeleton,
  ModalSheet,
  showConfirmDialog,
  usePreferences,
  useTheme
} from '@quickcut/ui';
import {
  type CustomerNotificationRow,
  type EnrichedNotification,
  enrichAndFilterNotifications,
  formatUnreadBadge,
  NOTIFICATION_FILTER_TABS,
  type NotificationActionTarget,
  type NotificationFilterKey,
  type NotificationSection
} from '../../utils/notificationCenter';
import { NotificationCard } from './NotificationCard';
import { NotificationEmptyState } from './NotificationEmptyState';

interface NotificationsScreenProps {
  visible: boolean;
  items: readonly CustomerNotificationRow[];
  unreadCount: number;
  loading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  pendingUndo: { rows: CustomerNotificationRow[]; label: string } | null;
  animationsEnabled?: boolean;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onLoadMore: () => Promise<void>;
  onMarkRead: (ids: readonly string[], read: boolean) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onDeleteWithUndo: (ids: readonly string[]) => void;
  onUndoDelete: () => void;
  onClearAll: () => Promise<void>;
  onOpenSettings: () => void;
  onNavigateTarget: (target: NotificationActionTarget) => void;
}

export function NotificationsScreen({
  visible,
  items,
  unreadCount,
  loading,
  refreshing,
  loadingMore,
  hasMore,
  error,
  pendingUndo,
  animationsEnabled = true,
  onClose,
  onRefresh,
  onLoadMore,
  onMarkRead,
  onMarkAllRead,
  onDeleteWithUndo,
  onUndoDelete,
  onClearAll,
  onOpenSettings,
  onNavigateTarget
}: NotificationsScreenProps) {
  const theme = useTheme();
  const { display } = usePreferences();
  const language = display.language;
  const isTa = language === 'ta';
  const isDark = theme.mode === 'dark';
  const insets = useSafeAreaInsets();
  const badgeScale = React.useRef(new Animated.Value(1)).current;
  React.useEffect(() => {
    badgeScale.setValue(1);
    if (!animationsEnabled || unreadCount < 1 || !visible) return;
    const highlight = Animated.sequence([
      Animated.timing(badgeScale, { toValue: 1.12, duration: 110, useNativeDriver: true }),
      Animated.timing(badgeScale, { toValue: 1, duration: 145, useNativeDriver: true })
    ]);
    highlight.start();
    return () => highlight.stop();
  }, [animationsEnabled, badgeScale, unreadCount, visible]);

  const [filter, setFilter] = useState<NotificationFilterKey>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const [swipeResetSignal, setSwipeResetSignal] = useState(0);
  const [menuItem, setMenuItem] = useState<EnrichedNotification | null>(null);
  const multiSelectMode = selectedIds.length > 0;

  const closeAllSwipes = () => {
    setOpenSwipeId(null);
    setSwipeResetSignal(s => s + 1);
  };

  const sections = useMemo<NotificationSection[]>(
    () => enrichAndFilterNotifications({ rows: items, filter, language }),
    [items, filter, language]
  );

  const badgeText = formatUnreadBadge(unreadCount);

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const handleCardPress = (item: EnrichedNotification) => {
    if (multiSelectMode) {
      toggleSelect(item.id);
      return;
    }
    if (!item.read) {
      void onMarkRead([item.id], true);
    }
    if (item.actionTarget !== 'none') {
      onClose();
      onNavigateTarget(item.actionTarget);
    }
  };

  const handleActionPress = (item: EnrichedNotification) => {
    if (!item.read) {
      void onMarkRead([item.id], true);
    }
    if (item.actionTarget !== 'none') {
      onClose();
      onNavigateTarget(item.actionTarget);
    }
  };

  const handleClearAll = () => {
    showConfirmDialog({
      title: isTa ? 'அனைத்து அறிவிப்புகளையும் நீக்கவா?' : 'Clear all notifications?',
      message: isTa
        ? 'உங்கள் முன்பதிவுகள், கட்டணங்கள் மற்றும் பணப்பைப் பதிவுகள் பாதுகாப்பாக இருக்கும்.'
        : 'Your bookings, payments, and wallet transaction records will remain completely safe.',
      confirmLabel: isTa ? 'நீக்கு' : 'Clear All',
      cancelLabel: isTa ? 'ரத்து' : 'Cancel',
      destructive: true,
      onConfirm: async () => {
        setSelectedIds([]);
        await onClearAll();
      }
    });
  };

  return (
    <Modal
      visible={visible}
      animationType={animationsEnabled ? 'slide' : 'none'}
      presentationStyle="fullScreen"
      statusBarTranslucent={false}
      onRequestClose={onClose}
    >
      <SafeAreaView
        style={[styles.container, { backgroundColor: isDark ? '#100E0D' : '#FAF8F4' }]}
        edges={['top', 'left', 'right']}
      >
        {/* Header */}
        <View
          style={[
            styles.header,
            {
              borderBottomColor: isDark ? '#322721' : '#E8DFD3',
              backgroundColor: isDark ? '#1B1512' : '#FFFFFF'
            }
          ]}
        >
          <TouchableOpacity
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={isTa ? 'பின்னால் செல்' : 'Go back'}
            style={styles.iconBtn}
          >
            <Ionicons name="arrow-back" size={22} color={isDark ? '#E5B967' : '#281B16'} />
          </TouchableOpacity>

          <View style={styles.titleCol}>
            <View style={styles.titleRow}>
              <AppText
                variant="subheading"
                weight="800"
                style={{ color: isDark ? '#FFF9F0' : '#281B16' }}
              >
                {isTa ? 'அறிவிப்புகள்' : 'Notifications'}
              </AppText>
              {badgeText ? (
                <Animated.View
                  style={[styles.unreadPill, { transform: [{ scale: badgeScale }] }]}
                  accessibilityLiveRegion="polite"
                >
                  <AppText variant="micro" weight="800" style={{ color: '#21130D' }}>
                    {badgeText}
                  </AppText>
                </Animated.View>
              ) : null}
            </View>
          </View>

          <TouchableOpacity
            onPress={() => {
              onClose();
              onOpenSettings();
            }}
            accessibilityRole="button"
            accessibilityLabel={isTa ? 'அறிவிப்பு அமைப்புகள்' : 'Notification settings'}
            style={styles.iconBtn}
          >
            <Ionicons name="settings-outline" size={20} color={isDark ? '#E5B967' : '#281B16'} />
          </TouchableOpacity>
        </View>

        {unreadCount > 0 && !multiSelectMode ? (
          <TouchableOpacity
            onPress={() => {
              closeAllSwipes();
              void onMarkAllRead();
            }}
            accessibilityRole="button"
            style={styles.markAllBtn}
          >
            <Ionicons name="checkmark-done" size={19} color={theme.colors.text} />
            <AppText variant="caption" weight="600" style={{ flexShrink: 1 }}>
              {isTa ? 'அனைத்தையும் படித்ததாக குறி' : 'Mark all as read'}
            </AppText>
          </TouchableOpacity>
        ) : null}
        {/* Multi-select Bar */}
        {multiSelectMode ? (
          <View style={[styles.selectionBar, { backgroundColor: '#3B2118' }]}>
            <AppText variant="caption" weight="700" style={{ color: '#FAF7F2', flex: 1 }}>
              {selectedIds.length} {isTa ? 'தேர்ந்தெடுக்கப்பட்டன' : 'selected'}
            </AppText>
            <TouchableOpacity
              onPress={() => {
                void onMarkRead(selectedIds, true);
                setSelectedIds([]);
              }}
              style={styles.selAction}
            >
              <Ionicons name="checkmark-done-outline" size={16} color="#E4BA68" />
              <AppText variant="micro" weight="700" style={{ color: '#E4BA68' }}>
                Read
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                onDeleteWithUndo(selectedIds);
                setSelectedIds([]);
              }}
              style={styles.selAction}
            >
              <Ionicons name="trash-outline" size={16} color="#FCA5A5" />
              <AppText variant="micro" weight="700" style={{ color: '#FCA5A5' }}>
                Delete
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setSelectedIds([])} style={styles.selAction}>
              <AppText variant="micro" weight="600" style={{ color: '#D8C8BD' }}>
                Cancel
              </AppText>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Filter Tabs */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, flexShrink: 0 }}
          contentContainerStyle={styles.filterRow}
        >
          {NOTIFICATION_FILTER_TABS.map(tab => {
            const active = filter === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                onPress={() => {
                  closeAllSwipes();
                  setFilter(tab.key);
                }}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? theme.colors.ink : theme.colors.surface,
                    borderColor: active ? theme.colors.ink : theme.colors.border
                  }
                ]}
              >
                <AppText
                  variant="micro"
                  weight={active ? '800' : '600'}
                  style={{
                    color: active ? theme.colors.onInk : theme.colors.text
                  }}
                >
                  {isTa ? tab.labelTa : tab.labelEn}
                </AppText>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {error ? (
          <View style={styles.errorWrap}>
            <ErrorBanner message={error} onRetry={() => void onRefresh()} />
          </View>
        ) : null}

        {loading && items.length === 0 ? (
          <View style={styles.skeletonWrap}>
            <LoadingSkeleton height={86} />
            <LoadingSkeleton height={86} />
            <LoadingSkeleton height={86} />
          </View>
        ) : sections.length === 0 ? (
          <NotificationEmptyState
            language={language}
            filtered={filter !== 'all'}
            animationsEnabled={animationsEnabled}
            onClearFilter={() => setFilter('all')}
            onExploreSalons={() => {
              onClose();
              onNavigateTarget('home');
            }}
          />
        ) : (
          <SectionList<EnrichedNotification, NotificationSection>
            sections={sections}
            keyExtractor={item => item.id}
            stickySectionHeadersEnabled={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: Math.max(insets.bottom, 16) + (pendingUndo ? 76 : 24) }
            ]}
            onScrollBeginDrag={closeAllSwipes}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  closeAllSwipes();
                  void onRefresh();
                }}
                tintColor="#E5B967"
                colors={['#E5B967']}
              />
            }
            onEndReached={() => {
              if (hasMore && !loadingMore) void onLoadMore();
            }}
            onEndReachedThreshold={0.4}
            renderSectionHeader={({ section }) => (
              <View style={styles.sectionHeader}>
                <AppText variant="caption" weight="800" color="secondary">
                  {section.title}
                </AppText>
                {section.key === sections[0]?.key && items.length > 0 && !multiSelectMode ? (
                  <TouchableOpacity onPress={handleClearAll} hitSlop={8}>
                    <AppText variant="micro" weight="600" color="muted">
                      {isTa ? 'அனைத்தும் அழி' : 'Clear all'}
                    </AppText>
                  </TouchableOpacity>
                ) : null}
              </View>
            )}
            renderItem={({ item }) => (
              <NotificationCard
                animationsEnabled={animationsEnabled}
                item={item}
                language={language}
                selected={selectedIds.includes(item.id)}
                multiSelectMode={multiSelectMode}
                isSwipedOpen={openSwipeId === item.id}
                resetSignal={swipeResetSignal}
                onSwipeStart={id => setOpenSwipeId(id)}
                onSwipeClose={id => setOpenSwipeId(curr => (curr === id ? null : curr))}
                onPress={handleCardPress}
                onLongPress={it => {
                  closeAllSwipes();
                  toggleSelect(it.id);
                }}
                onMenuPress={it => {
                  closeAllSwipes();
                  setMenuItem(it);
                }}
                onSwipeDelete={it => onDeleteWithUndo([it.id])}
                onSwipeToggleRead={it => void onMarkRead([it.id], !it.read)}
              />
            )}
            ListFooterComponent={
              loadingMore ? (
                <View style={{ paddingVertical: 12 }}>
                  <LoadingSkeleton height={64} />
                </View>
              ) : undefined
            }
          />
        )}

        {/* Undo Snackbar */}
        {pendingUndo ? (
          <View style={[styles.undoBar, { bottom: Math.max(insets.bottom, 12) + 12 }]}>
            <AppText variant="caption" weight="600" style={{ color: '#FFF9F0', flex: 1 }}>
              {pendingUndo.label}
            </AppText>
            <TouchableOpacity onPress={onUndoDelete} hitSlop={8}>
              <AppText variant="caption" weight="800" style={{ color: '#E5B967' }}>
                {isTa ? 'மீட்டமை' : 'UNDO'}
              </AppText>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Three-dot quick actions sheet */}
        <ModalSheet
          visible={menuItem !== null}
          onClose={() => setMenuItem(null)}
          title={menuItem?.title}
          subtitle={menuItem?.relativeTime}
        >
          {menuItem ? (
            <View style={{ gap: 10 }}>
              {menuItem.actionTarget !== 'none' ? (
                <Button
                  label={(isTa ? menuItem.actionLabelTa : menuItem.actionLabelEn) ?? 'Open'}
                  variant="primary"
                  icon="open-outline"
                  fullWidth
                  onPress={() => {
                    const target = menuItem;
                    setMenuItem(null);
                    handleActionPress(target);
                  }}
                />
              ) : null}
              <Button
                label={
                  menuItem.read
                    ? isTa
                      ? 'படிக்காததாக குறி'
                      : 'Mark as Unread'
                    : isTa
                      ? 'படித்ததாக குறி'
                      : 'Mark as Read'
                }
                variant="outline"
                icon={menuItem.read ? 'mail-unread-outline' : 'checkmark-done-outline'}
                fullWidth
                onPress={() => {
                  const target = menuItem;
                  setMenuItem(null);
                  void onMarkRead([target.id], !target.read);
                }}
              />
              <Button
                label={isTa ? 'அறிவிப்பை நீக்கு' : 'Delete Notification'}
                variant="danger"
                icon="trash-outline"
                fullWidth
                onPress={() => {
                  const target = menuItem;
                  setMenuItem(null);
                  onDeleteWithUndo([target.id]);
                }}
              />
            </View>
          ) : null}
        </ModalSheet>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1
  },
  iconBtn: {
    width: 48,
    height: 48,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center'
  },
  titleCol: { flex: 1 },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  unreadPill: {
    backgroundColor: '#E4BA68',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999
  },
  markAllBtn: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 48,
    marginRight: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999
  },
  selectionBar: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10
  },
  selAction: { minHeight: 48, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 4 },
  filterRow: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8
  },
  filterChip: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1
  },
  errorWrap: {
    paddingHorizontal: 14,
    marginBottom: 8
  },
  skeletonWrap: {
    padding: 16,
    gap: 12
  },
  listContent: {
    paddingHorizontal: 14,
    paddingTop: 4
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8
  },
  undoBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    backgroundColor: '#241914',
    borderWidth: 1,
    borderColor: '#E4BA68',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    elevation: 6
  }
});
