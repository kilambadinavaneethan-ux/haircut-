import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RedeemShopJoinCodeResult } from '@quickcut/shared';
import { AppText, Button, Card, ErrorBanner, Screen, useTheme } from '@quickcut/ui';
import { JoinShopCodeForm } from '../../components/JoinShopCodeModal';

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
          Join your shop
        </AppText>
        <AppText variant="body" color="secondary" align="center" style={styles.subtitle}>
          Your account ({email}) isn&apos;t linked to a barbershop yet. Enter the one-time code from
          your shop owner.
        </AppText>

        {stationError ? (
          <View style={styles.fullWidth}>
            <ErrorBanner message={stationError} onRetry={onRetry} />
          </View>
        ) : null}

        <Card style={styles.joinCard}>
          <JoinShopCodeForm hasCurrentShop={false} onSuccess={onShopSwitchSuccess} />
        </Card>

        <Card muted style={styles.userIdCard}>
          <AppText variant="micro" color="accent" weight="700" style={styles.userIdLabel}>
            YOUR STAFF USER ID (FALLBACK)
          </AppText>
          <AppText variant="caption" weight="600" selectable align="center">
            {userId}
          </AppText>
          <AppText variant="micro" color="muted" align="center">
            Or share this User ID with your shop owner to link your chair manually
          </AppText>
        </Card>

        <Button
          label="Log Out"
          variant="outline"
          icon="log-out-outline"
          onPress={onSignOut}
          style={styles.logoutBtn}
        />
      </View>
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
  joinCard: {
    width: '100%',
    maxWidth: 420
  },
  userIdCard: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    gap: 6
  },
  userIdLabel: {
    letterSpacing: 0.8
  },
  logoutBtn: {
    marginTop: 4
  }
});
