import React, { useEffect } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, FloatingTabBar, LoadingState, useTheme } from '@quickcut/ui';
import { JoinShopCodeModal } from '../components/JoinShopCodeModal';
import { StaffQRScannerModal } from '../components/StaffQRScannerModal';
import { StaffWalkinModal } from '../components/StaffWalkinModal';
import { STAFF_TABS } from '../constants/staff';
import { useStaffStation } from '../hooks/useStaffStation';
import { StaffAuthScreen } from '../screens/Auth/StaffAuthScreen';
import { HomeScreen } from '../screens/Home/HomeScreen';
import { ProfileScreen } from '../screens/Profile/ProfileScreen';
import { JoinShopEmptyScreen } from '../screens/Unassigned/JoinShopEmptyScreen';
import { staffT } from '../utils/staffI18n';

interface RootNavigatorProps {
  onBack?: () => void;
}

export function RootNavigator({ onBack }: RootNavigatorProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const station = useStaffStation();

  // Android back: close open modal -> return to Home tab -> exit
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (station.scannerVisible) {
        station.setScannerVisible(false);
        station.setTargetEntryForQR(null);
        return true;
      }
      if (station.walkinModalVisible) {
        station.setWalkinModalVisible(false);
        return true;
      }
      if (station.joinShopModalVisible) {
        station.setJoinShopModalVisible(false);
        return true;
      }
      if (station.sessionUser && station.assignedShop && station.activeTab !== 'home') {
        station.setActiveTab('home');
        return true;
      }
      if (onBack) {
        onBack();
        return true;
      }
      return false;
    });

    return () => subscription.remove();
  }, [onBack, station]);

  if (station.authLoading) {
    return (
      <View style={[styles.loadingScreen, { backgroundColor: theme.colors.background }]}>
        <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
        <View
          style={[
            styles.skeletonBrandCircle,
            { backgroundColor: theme.colors.ink, borderColor: theme.colors.accent }
          ]}
        >
          <AppText variant="heading" color="accent" weight="800">
            QC
          </AppText>
        </View>
        <LoadingState message="Loading Staff Station..." />
      </View>
    );
  }

  if (!station.sessionUser) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.colors.background }]}
        edges={['top', 'left', 'right']}
      >
        <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
        <StaffAuthScreen onBack={onBack} onLoginSuccess={station.handleLoginSuccess} />
      </SafeAreaView>
    );
  }

  if (!station.assignedShop) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.colors.background }]}
        edges={['top', 'left', 'right']}
      >
        <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
        <JoinShopEmptyScreen
          userId={station.sessionUser.id}
          email={station.sessionUser.email}
          stationError={station.stationError}
          onRetry={station.retryLoadShop}
          onBack={onBack}
          onShopSwitchSuccess={station.handleShopSwitchSuccess}
          onSignOut={station.handleSignOut}
        />
      </SafeAreaView>
    );
  }

  const staffName =
    station.profile?.full_name?.trim() || station.sessionUser.email.split('@')[0] || 'Barber';

  const tabsWithBadge = STAFF_TABS.map(tab => ({
    ...tab,
    label: staffT(tab.key, station.settings.language, tab.label),
    ...(tab.key === 'home' && station.waitingEntries.length > 0
      ? { badge: station.waitingEntries.length }
      : {})
  }));

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />

      {station.activeTab === 'home' ? (
        <HomeScreen
          chair={station.myBarberId}
          available={station.myBarberIsActive}
          activeBreakKind={station.activeBreakKind}
          breakEndsAt={station.settings.breakEndsAt}
          language={station.settings.language}
          reload={station.retryLoadShop}
          staffName={staffName}
          assignedShop={station.assignedShop}
          inChairEntry={station.inChairEntry}
          waitingEntries={station.waitingEntries}
          skippedEntries={station.skippedEntries}
          todayAppointments={station.todayAppointments}
          overdueAppointments={station.overdueAppointments}
          processingAppointmentId={station.processingAppointmentId}
          shopStylists={station.shopStylists}
          servedTodayCount={station.servedTodayCount}
          isQueuePaused={station.isQueuePaused}
          loadingQueue={station.loadingQueue}
          refreshing={station.refreshing}
          queueError={station.queueError}
          onRefresh={station.handleRefresh}
          onTogglePauseQueue={station.handleTogglePauseQueue}
          onSetBreakEndTime={breakEndsAt => station.handleUpdateSettings({ breakEndsAt })}
          onViewSalonInfo={() => station.setActiveTab('profile')}
          onOpenQRScanner={entry => {
            station.setTargetEntryForQR(entry);
            station.setScannerVisible(true);
          }}
          onOpenWalkinModal={() => station.setWalkinModalVisible(true)}
          onCallCustomer={entry => void station.handleCallEntry(entry)}
          onSkipCustomer={entry => void station.handleSkipEntry(entry)}
          onRecallCustomer={entry => void station.handleRecallEntry(entry)}
          onStartService={station.handleStartService}
          onCompleteService={station.handleCompleteService}
          onAdvanceStage={(entryServiceId, status, nextStylistId) =>
            void station.handleAdvanceStage(entryServiceId, status, nextStylistId)
          }
          onReassignStylist={(entry, barberId) =>
            void station.handleReassignStylist(entry, barberId)
          }
          onReportIssue={(entry, reason) => void station.handleReportIssue(entry, reason)}
          onMarkCancelled={station.handleMarkCancelled}
          onMarkNoShow={station.handleMarkNoShow}
          onUpdateAppointmentStatus={station.handleUpdateAppointmentStatus}
        />
      ) : (
        <ProfileScreen
          userId={station.sessionUser.id}
          email={station.sessionUser.email}
          profile={station.profile}
          assignedShop={station.assignedShop}
          staffRole={station.staffRole}
          myBarberName={station.myBarberName}
          myBarberIsActive={station.myBarberIsActive}
          hasActiveInChair={!!station.inChairEntry}
          shopStaffCreatedAt={station.shopStaffCreatedAt}
          isQueuePaused={station.isQueuePaused}
          staffReferralCode={station.staffReferralCode}
          referralCount={station.referralCount}
          staffNumbers={station.staffNumbers}
          autoRefreshQueue={station.settings.autoRefreshQueue}
          notificationsEnabled={station.settings.notificationsEnabled}
          language={station.settings.language}
          stationError={station.stationError}
          onRetryLoadShop={station.retryLoadShop}
          onUpdateProfile={station.handleUpdateProfile}
          onToggleAutoRefresh={enabled =>
            station.handleUpdateSettings({ autoRefreshQueue: enabled })
          }
          onToggleNotifications={enabled =>
            station.handleUpdateSettings({ notificationsEnabled: enabled })
          }
          onChangeLanguage={language => station.handleUpdateSettings({ language })}
          onOpenSwitchShop={() => station.setJoinShopModalVisible(true)}
          onLeaveShop={station.handleLeaveShop}
          onSignOut={station.handleSignOut}
        />
      )}

      <View
        pointerEvents="box-none"
        style={[styles.tabBarWrap, { paddingBottom: Math.max(insets.bottom, 8) }]}
      >
        <FloatingTabBar
          tabs={tabsWithBadge}
          activeTab={station.activeTab}
          onSelectTab={station.setActiveTab}
          embedded
          compact
        />
      </View>

      <StaffQRScannerModal
        visible={station.scannerVisible}
        onClose={() => {
          station.setScannerVisible(false);
          station.setTargetEntryForQR(null);
        }}
        onVerifyCode={station.handleVerifyQRScan}
      />

      <StaffWalkinModal
        visible={station.walkinModalVisible}
        shopId={station.assignedShop.id}
        services={station.services}
        shopStylists={station.shopStylists}
        defaultBarberId={station.myBarberId}
        onClose={() => station.setWalkinModalVisible(false)}
        onAddWalkin={station.handleAddWalkin}
      />

      <JoinShopCodeModal
        visible={station.joinShopModalVisible}
        hasCurrentShop
        currentShopName={station.assignedShop.name}
        onClose={() => station.setJoinShopModalVisible(false)}
        onSuccess={station.handleShopSwitchSuccess}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12
  },
  skeletonBrandCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  },
  tabBarWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 0
  }
});
