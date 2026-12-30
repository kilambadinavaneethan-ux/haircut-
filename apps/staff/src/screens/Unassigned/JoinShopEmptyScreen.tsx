import React, { useCallback, useEffect, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  type MyProfessionalProfileState,
  type RedeemShopJoinCodeResult
} from '@quickcut/shared';
import { AppText, Button, Card, ErrorBanner, Screen, useTheme, trimlyAlert } from '@quickcut/ui';
import { JoinShopCodeForm } from '../../components/JoinShopCodeModal';
import { StaffJoiningRequestsSheet } from '../../components/StaffJoiningRequestsSheet';
import { StaffPrivacySettingsSheet } from '../../components/StaffPrivacySettingsSheet';
import { fetchMyProfessionalProfile } from '../../services/staffProfessionalService';

interface JoinShopEmptyScreenProps {
  userId: string;
  email: string;
  stationError: string | null;
  onRetry: () => void;
  onBack?: () => void;
  onShopSwitchSuccess: (result: RedeemShopJoinCodeResult) => Promise<void>;
  onSignOut: () => void;
}

export function JoinShopEmptyScreen({
  userId,
  email,
  stationError,
  onRetry,
  onBack,
  onShopSwitchSuccess,
  onSignOut
}: JoinShopEmptyScreenProps) {
  const theme = useTheme();
  const [profProfile, setProfProfile] = useState<MyProfessionalProfileState | null>(null);
  const [joiningOpen, setJoiningOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const loadProf = useCallback(async () => {
    const res = await fetchMyProfessionalProfile();
    if (res.success && res.profile) {
      setProfProfile(res.profile);
    }
  }, []);

  useEffect(() => {
    void loadProf();
  }, [loadProf]);

  const workerId = profProfile?.professional_code || null;
  const pendingCount =
    (profProfile?.pending_joining_requests ?? 0) +
    (profProfile?.pending_access_requests ?? 0);

  const handleShareWorkerId = () => {
    if (!workerId) return;
    void Share.share({ message: `My Trimmly Worker ID: ${workerId}` }).catch(() => {
      trimlyAlert('Trimmly Worker ID', workerId);
    });
  };

  return (
    <Screen scroll paddingHorizontal={theme.spacing['2xl']} paddingTop={theme.spacing['2xl']}>
      <View style={styles.content}>
        {onBack ? (
          <View style={styles.backRow}>
            <Button
              label="Back to All Apps"
              variant="ghost"
              size="sm"
              icon="arrow-back"
              onPress={onBack}
            />
          </View>
        ) : null}

        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: theme.colors.ink,
              borderColor: theme.colors.accent
            },
            theme.shadows.md
          ]}
        >
          <Ionicons name="storefront-outline" size={28} color={theme.colors.accent} />
        </View>

        <AppText variant="title" weight="800" align="center">
          Join a Salon
        </AppText>
        <AppText variant="body" color="secondary" align="center" style={styles.subtitle}>
          Your Trimmly account ({email}) is active. Your permanent Worker ID, ratings and professional history are preserved.
        </AppText>

        {stationError ? (
          <View style={styles.fullWidth}>
            <ErrorBanner message={stationError} onRetry={onRetry} />
          </View>
        ) : null}

        {/* Permanent Worker ID Card */}
        <Card style={styles.workerCard}>
          <AppText variant="micro" color="accent" weight="800" style={styles.userIdLabel}>
            YOUR PERMANENT TRIMMLY WORKER ID
          </AppText>
          <AppText variant="heading" weight="800" selectable align="center">
            {workerId || 'Loading...'}
          </AppText>
          <AppText variant="micro" color="muted" align="center">
            Share this ID with any salon owner so they can view your permitted profile and invite you.
          </AppText>
          <View style={styles.workerBtns}>
            <Button
              label="Share ID"
              variant="outline"
              size="sm"
              icon="share-outline"
              disabled={!workerId}
              onPress={handleShareWorkerId}
              style={{ flex: 1 }}
            />
            <Button
              label="Privacy"
              variant="outline"
              size="sm"
              icon="shield-checkmark-outline"
              onPress={() => setPrivacyOpen(true)}
              style={{ flex: 1 }}
            />
          </View>
          <Button
            label={
              pendingCount > 0
                ? `Joining Requests (${pendingCount})`
                : 'Joining Requests'
            }
            variant="primary"
            icon="mail-outline"
            onPress={() => setJoiningOpen(true)}
          />
        </Card>

        <Card style={styles.joinCard}>
          <JoinShopCodeForm hasCurrentShop={false} onSuccess={onShopSwitchSuccess} />
        </Card>

        {/* Keep subtle fallback reference only when permanent Worker ID hasn't loaded yet */}
        {!workerId ? (
          <AppText variant="micro" color="muted" align="center" selectable>
            Account ref: {userId.slice(0, 8).toUpperCase()}
          </AppText>
        ) : null}

        <Button
          label="Log Out"
          variant="outline"
          icon="log-out-outline"
          onPress={onSignOut}
          style={styles.logoutBtn}
        />
      </View>

      <StaffJoiningRequestsSheet
        visible={joiningOpen}
        currentShopName="Unassigned"
        hasActiveInChair={false}
        onClose={() => setJoiningOpen(false)}
        onChanged={joinedNewShop => {
          void loadProf();
          if (joinedNewShop) {
            onRetry();
          }
        }}
      />

      <StaffPrivacySettingsSheet
        visible={privacyOpen}
        profile={profProfile}
        onClose={() => setPrivacyOpen(false)}
        onUpdated={next => setProfProfile(next)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingBottom: 24
  },
  backRow: {
    marginBottom: 4
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  },
  subtitle: {
    maxWidth: 360
  },
  fullWidth: {
    width: '100%',
    maxWidth: 420
  },
  workerCard: {
    width: '100%',
    maxWidth: 420,
    gap: 8,
    alignItems: 'center'
  },
  workerBtns: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    marginTop: 4
  },
  joinCard: {
    width: '100%',
    maxWidth: 420
  },
  userIdLabel: {
    letterSpacing: 0.8
  },
  logoutBtn: {
    marginTop: 4
  }
});
