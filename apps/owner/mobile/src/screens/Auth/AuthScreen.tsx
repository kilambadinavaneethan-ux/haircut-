import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type SalonType } from '@quickcut/shared';
import {
  AppText,
  Button,
  Card,
  ErrorBanner,
  Input,
  Screen,
  SegmentedControl,
  useTheme
} from '@quickcut/ui';
import type { AuthSignUpPayload, LatLngPoint } from '../../services/ownerAuthService';
import { AuthShopStep } from './AuthShopStep';

declare const __DEV__: boolean | undefined;

export interface AuthScreenProps {
  loggingIn: boolean;
  authError: string | null;
  onClearError: () => void;
  onBack?: () => void;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignUp: (payload: AuthSignUpPayload) => Promise<void>;
}

const AUTH_MODES = [
  { key: 'signin' as const, label: 'Sign In' },
  { key: 'signup' as const, label: 'Create Shop' }
];

export function AuthScreen({
  loggingIn,
  authError,
  onClearError,
  onBack,
  onSignIn,
  onSignUp
}: AuthScreenProps) {
  const theme = useTheme();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');

  const [shopName, setShopName] = useState('');
  const [salonType, setSalonType] = useState<SalonType | null>(null);
  const [shopAddress, setShopAddress] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [openingTime, setOpeningTime] = useState('09:00:00');
  const [closingTime, setClosingTime] = useState('21:00:00');
  const [shopLocation, setShopLocation] = useState<LatLngPoint | null>(null);
  const [showLocationPicker, setShowLocationPicker] = useState(true);

  const isSignUp = mode === 'signup';

  const handleSubmit = async () => {
    if (isSignUp) {
      await onSignUp({
        email,
        password,
        fullName,
        phone,
        shopName,
        salonType,
        shopAddress,
        shopPhone,
        openingTime,
        closingTime,
        location: showLocationPicker ? shopLocation : null
      });
    } else {
      await onSignIn(email, password);
    }
  };

  const handleQuickTestLogin = () => {
    const devEmail = 'owner.alex@quickcut.com';
    const devPassword = 'Password123!';
    setEmail(devEmail);
    setPassword(devPassword);
    setMode('signin');
    onClearError();
    void onSignIn(devEmail, devPassword);
  };

  return (
    <Screen scroll paddingHorizontal={theme.spacing.lg} paddingTop={theme.spacing.lg}>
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

      <View style={styles.header}>
        <View
          style={[
            styles.logoCircle,
            {
              backgroundColor: theme.colors.ink,
              borderColor: theme.colors.accent
            },
            theme.shadows.md
          ]}
        >
          <Ionicons name="storefront-outline" size={28} color={theme.colors.accent} />
        </View>
        <AppText variant="title" weight="800">
          QuickCut Shop Owner
        </AppText>
        <AppText variant="caption" color="secondary" align="center">
          Salon Management, Live Queue & Revenue
        </AppText>
      </View>

      <Card style={styles.card}>
        <SegmentedControl
          options={AUTH_MODES}
          value={mode}
          onChange={next => {
            setMode(next);
            onClearError();
          }}
        />

        <View style={styles.titleBlock}>
          <AppText variant="heading" weight="800">
            {isSignUp ? 'Register Owner & Barbershop' : 'Shop Owner Sign In'}
          </AppText>
          <AppText variant="caption" color="secondary">
            {isSignUp
              ? 'Create your owner account and list your barbershop to manage queues, staff, and earnings.'
              : 'Sign in to manage your live customer queue, staff barbers, services, and shop location.'}
          </AppText>
        </View>

        {authError ? <ErrorBanner message={authError} /> : null}

        <View style={styles.formGap}>
          <AppText variant="micro" color="accent" weight="800" style={styles.sectionLabel}>
            1. OWNER ACCOUNT DETAILS
          </AppText>

          {isSignUp ? (
            <>
              <Input
                label="Owner Full Name"
                placeholder="Vikram Malhotra"
                value={fullName}
                onChangeText={setFullName}
                editable={!loggingIn}
                leftIcon="person-outline"
              />
              <Input
                label="Phone Number"
                placeholder="+91 98765 12345"
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                editable={!loggingIn}
                leftIcon="call-outline"
              />
            </>
          ) : null}

          <Input
            label="Owner Email"
            placeholder="owner@quickcut.com"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            editable={!loggingIn}
            leftIcon="mail-outline"
          />

          <Input
            label="Password"
            placeholder="Enter password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            editable={!loggingIn}
            leftIcon="lock-closed-outline"
          />

          {isSignUp ? (
            <AuthShopStep
              shopName={shopName}
              onChangeShopName={setShopName}
              salonType={salonType}
              onChangeSalonType={setSalonType}
              shopAddress={shopAddress}
              onChangeShopAddress={setShopAddress}
              shopPhone={shopPhone}
              onChangeShopPhone={setShopPhone}
              openingTime={openingTime}
              onChangeOpeningTime={setOpeningTime}
              closingTime={closingTime}
              onChangeClosingTime={setClosingTime}
              shopLocation={shopLocation}
              onChangeLocation={setShopLocation}
              showLocationPicker={showLocationPicker}
              onToggleLocationPicker={setShowLocationPicker}
              loggingIn={loggingIn}
            />
          ) : null}

          <Button
            label={isSignUp ? 'Create Account & Shop' : 'Sign In'}
            variant="primary"
            size="lg"
            loading={loggingIn}
            fullWidth
            onPress={handleSubmit}
          />

          {__DEV__ && !isSignUp ? (
            <Button
              label="Quick Test Login (owner.alex)"
              variant="outline"
              size="sm"
              icon="flash-outline"
              disabled={loggingIn}
              onPress={handleQuickTestLogin}
            />
          ) : null}
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  backRow: {
    alignSelf: 'flex-start',
    marginBottom: 8
  },
  header: {
    alignItems: 'center',
    gap: 5,
    marginBottom: 18
  },
  logoCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6
  },
  card: {
    gap: 14,
    padding: 18
  },
  titleBlock: {
    gap: 3
  },
  formGap: {
    gap: 12
  },
  sectionLabel: {
    letterSpacing: 0.7
  }
});
