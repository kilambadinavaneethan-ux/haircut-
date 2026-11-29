import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ownerTheme } from '../theme';
import { LatLngPoint, LocationPicker } from '../components/LocationPicker';

export interface AuthSignUpPayload {
  email: string;
  password: string;
  fullName: string;
  phone: string;
  shopName: string;
  shopAddress: string;
  shopPhone: string;
  openingTime: string;
  closingTime: string;
  location: LatLngPoint | null;
}

export interface AuthScreenProps {
  loggingIn: boolean;
  authError: string | null;
  onClearError: () => void;
  onBack?: () => void;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignUp: (payload: AuthSignUpPayload) => Promise<void>;
}

export function AuthScreen({
  loggingIn,
  authError,
  onClearError,
  onBack,
  onSignIn,
  onSignUp
}: AuthScreenProps) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');

  const [shopName, setShopName] = useState('');
  const [shopAddress, setShopAddress] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [openingTime] = useState('09:00:00');
  const [closingTime] = useState('21:00:00');
  const [shopLocation, setShopLocation] = useState<LatLngPoint | null>(null);
  const [showLocationPicker, setShowLocationPicker] = useState(true);

  const handleSubmit = async () => {
    if (isSignUp) {
      await onSignUp({
        email,
        password,
        fullName,
        phone,
        shopName,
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

  const handleFillSeedOwner = () => {
    setEmail('owner.alex@quickcut.com');
    setPassword('Password123!');
    setIsSignUp(false);
    onClearError();
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {onBack ? (
          <TouchableOpacity
            style={styles.backBtn}
            onPress={onBack}
            activeOpacity={0.75}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="arrow-back" size={16} color={ownerTheme.accent} />
            <Text style={styles.backBtnText}>Back to All Apps</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.header}>
          <View style={styles.logoCircle}>
            <Ionicons
              name="storefront-outline"
              size={30}
              color={ownerTheme.accent}
            />
          </View>
          <Text style={styles.title}>QuickCut Shop Owner</Text>
          <Text style={styles.subtitle}>
            Salon Management, Live Queue & Revenue
          </Text>
        </View>

        <View style={styles.card}>
          {/* Mode Switcher */}
          <View style={styles.modeRow}>
            <TouchableOpacity
              style={[styles.modeTab, !isSignUp && styles.modeTabActive]}
              onPress={() => {
                setIsSignUp(false);
                onClearError();
              }}
              activeOpacity={0.85}
            >
              <Text
                style={[
                  styles.modeTabText,
                  !isSignUp && styles.modeTabTextActive
                ]}
              >
                Sign In
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modeTab, isSignUp && styles.modeTabActive]}
              onPress={() => {
                setIsSignUp(true);
                onClearError();
              }}
              activeOpacity={0.85}
            >
              <Text
                style={[
                  styles.modeTabText,
                  isSignUp && styles.modeTabTextActive
                ]}
              >
                Create Account & Shop
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.cardTitle}>
            {isSignUp ? 'Register Owner & Barbershop' : 'Shop Owner Sign In'}
          </Text>
          <Text style={styles.cardInfo}>
            {isSignUp
              ? 'Create your owner account and list your barbershop to manage queues, staff, and earnings.'
              : 'Sign in to manage your live customer queue, staff barbers, services, and shop location.'}
          </Text>

          {authError ? (
            <View style={styles.errorBox}>
              <Ionicons
                name="alert-circle-outline"
                size={16}
                color={ownerTheme.danger}
              />
              <Text style={styles.errorText}>{authError}</Text>
            </View>
          ) : null}

          <Text style={styles.sectionLabel}>1. OWNER ACCOUNT DETAILS</Text>

          {isSignUp ? (
            <>
              <Text style={styles.fieldLabel}>Owner Full Name</Text>
              <TextInput
                style={styles.input}
                placeholder="Vikram Malhotra"
                placeholderTextColor={ownerTheme.textMuted}
                value={fullName}
                onChangeText={setFullName}
                editable={!loggingIn}
              />

              <Text style={styles.fieldLabel}>Phone Number</Text>
              <TextInput
                style={styles.input}
                placeholder="+91 98765 12345"
                placeholderTextColor={ownerTheme.textMuted}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                editable={!loggingIn}
              />
            </>
          ) : null}

          <Text style={styles.fieldLabel}>Owner Email</Text>
          <TextInput
            style={styles.input}
            placeholder="owner@quickcut.com"
            placeholderTextColor={ownerTheme.textMuted}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            editable={!loggingIn}
          />

          <Text style={styles.fieldLabel}>Password</Text>
          <TextInput
            style={styles.input}
            placeholder="••••••••••••"
            placeholderTextColor={ownerTheme.textMuted}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            editable={!loggingIn}
          />

          {isSignUp ? (
            <>
              <Text style={[styles.sectionLabel, styles.sectionSpaced]}>
                2. YOUR BARBERSHOP DETAILS
              </Text>

              <Text style={styles.fieldLabel}>Barbershop Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Malhotra Fades & Shaves"
                placeholderTextColor={ownerTheme.textMuted}
                value={shopName}
                onChangeText={setShopName}
                editable={!loggingIn}
              />

              <Text style={styles.fieldLabel}>Shop Address *</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Shop 4, 100ft Road, Indiranagar"
                placeholderTextColor={ownerTheme.textMuted}
                value={shopAddress}
                onChangeText={setShopAddress}
                editable={!loggingIn}
              />

              <Text style={styles.fieldLabel}>Shop Contact Phone (Optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="+91 80 4111 2222"
                placeholderTextColor={ownerTheme.textMuted}
                value={shopPhone}
                onChangeText={setShopPhone}
                keyboardType="phone-pad"
                editable={!loggingIn}
              />

              <View style={styles.locationHeader}>
                <Text style={styles.fieldLabel}>
                  Shop Map Location (Optional)
                </Text>
                {!showLocationPicker ? (
                  <TouchableOpacity
                    onPress={() => setShowLocationPicker(true)}
                  >
                    <Text style={styles.reopenLink}>Set pin on map</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {showLocationPicker ? (
                <View style={styles.locationWrap}>
                  <LocationPicker
                    value={shopLocation}
                    onChange={setShopLocation}
                    allowSkip
                    onSkip={() => {
                      setShopLocation(null);
                      setShowLocationPicker(false);
                    }}
                    mapHeight={170}
                  />
                </View>
              ) : (
                <Text style={styles.skippedHint}>
                  Skipped for now — you can set your shop pin later in Profile.
                </Text>
              )}
            </>
          ) : null}

          <TouchableOpacity
            style={[styles.submitBtn, loggingIn && styles.btnDisabled]}
            onPress={handleSubmit}
            disabled={loggingIn}
            activeOpacity={0.85}
          >
            {loggingIn ? (
              <ActivityIndicator
                size="small"
                color={ownerTheme.accentText}
              />
            ) : (
              <Text style={styles.submitBtnText}>
                {isSignUp
                  ? 'Create Account & Register Shop'
                  : 'Sign In as Owner'}
              </Text>
            )}
          </TouchableOpacity>

          {!isSignUp && __DEV__ ? (
            <TouchableOpacity
              style={styles.seedBtn}
              onPress={handleFillSeedOwner}
              activeOpacity={0.85}
            >
              <Ionicons
                name="flash-outline"
                size={15}
                color={ownerTheme.accent}
              />
              <Text style={styles.seedBtnText}>
                Fill Seed Owner (Alex Rivera)
              </Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={styles.switchLink}
            onPress={() => {
              setIsSignUp((prev) => !prev);
              onClearError();
            }}
          >
            <Text style={styles.switchLinkText}>
              {isSignUp
                ? 'Already have an owner account? Sign In'
                : 'New shop owner? Create Account & Shop'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: ownerTheme.background
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 36
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: ownerTheme.radii.sm,
    backgroundColor: ownerTheme.accentSoft,
    borderWidth: 1,
    borderColor: ownerTheme.accentBorder,
    marginBottom: 14
  },
  backBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.accent
  },
  header: {
    alignItems: 'center',
    marginBottom: 18
  },
  logoCircle: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: ownerTheme.surface,
    borderWidth: 2,
    borderColor: ownerTheme.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10
  },
  title: {
    fontSize: 23,
    fontWeight: '800',
    color: ownerTheme.textPrimary
  },
  subtitle: {
    fontSize: 12,
    color: ownerTheme.textSecondary,
    marginTop: 4
  },
  card: {
    backgroundColor: ownerTheme.surface,
    borderRadius: ownerTheme.radii.xl,
    borderWidth: 1,
    borderColor: ownerTheme.border,
    padding: 18
  },
  modeRow: {
    flexDirection: 'row',
    backgroundColor: ownerTheme.background,
    borderRadius: ownerTheme.radii.md,
    padding: 4,
    borderWidth: 1,
    borderColor: ownerTheme.borderSubtle,
    marginBottom: 16
  },
  modeTab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: ownerTheme.radii.sm,
    alignItems: 'center'
  },
  modeTabActive: {
    backgroundColor: ownerTheme.accent
  },
  modeTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.textSecondary
  },
  modeTabTextActive: {
    color: ownerTheme.accentText,
    fontWeight: '800'
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: ownerTheme.textPrimary,
    marginBottom: 4
  },
  cardInfo: {
    fontSize: 12,
    color: ownerTheme.textSecondary,
    lineHeight: 17,
    marginBottom: 14
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.dangerBg,
    borderWidth: 1,
    borderColor: ownerTheme.dangerBorder,
    marginBottom: 12
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: ownerTheme.danger
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: ownerTheme.accent,
    letterSpacing: 0.6,
    marginBottom: 10
  },
  sectionSpaced: {
    marginTop: 10
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: ownerTheme.textSecondary,
    marginBottom: 5
  },
  input: {
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.borderStrong,
    borderRadius: ownerTheme.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: ownerTheme.textPrimary,
    marginBottom: 12
  },
  locationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4
  },
  reopenLink: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.accent
  },
  locationWrap: {
    marginBottom: 12
  },
  skippedHint: {
    fontSize: 12,
    color: ownerTheme.textMuted,
    marginBottom: 12
  },
  submitBtn: {
    backgroundColor: ownerTheme.accent,
    borderRadius: ownerTheme.radii.md,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6
  },
  btnDisabled: {
    opacity: 0.6
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: ownerTheme.accentText
  },
  seedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    paddingVertical: 11,
    borderRadius: ownerTheme.radii.md,
    backgroundColor: ownerTheme.background,
    borderWidth: 1,
    borderColor: ownerTheme.accentBorder
  },
  seedBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: ownerTheme.accent
  },
  switchLink: {
    marginTop: 16,
    alignItems: 'center'
  },
  switchLinkText: {
    fontSize: 12,
    fontWeight: '600',
    color: ownerTheme.textSecondary
  }
});
