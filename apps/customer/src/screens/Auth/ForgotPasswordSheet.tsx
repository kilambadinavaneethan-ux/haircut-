import { useTheme } from '@quickcut/ui';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { mapSupabaseAuthError, validateEmail } from '@quickcut/shared';
import { sendPasswordResetEmail } from '../../services/authService';
import {
  AUTH_LIGHT,
  AUTH_DARK,
  type AuthPalette,
  AUTH_COPY,
  AUTH_TIMINGS,
  TRIMLY_AUTH_LOGO_TRANSPARENT
} from './authTheme';
import { AuthSubmitButton, FloatingLabelInput } from './AuthMotionPrimitives';

interface ForgotPasswordSheetProps {
  visible: boolean;
  initialEmail?: string;
  reducedMotion?: boolean;
  onClose: () => void;
}

const RESEND_COOLDOWN_SECONDS = 60;

export function ForgotPasswordSheet({
  visible,
  initialEmail = '',
  reducedMotion = false,
  onClose
}: ForgotPasswordSheetProps) {
  const { styles, palette } = useAuthStyles();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState(initialEmail);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [btnState, setBtnState] = useState<'idle' | 'loading' | 'success'>('idle');
  const [cooldown, setCooldown] = useState(0);

  const slideAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setEmail(initialEmail);
      setErrorText(null);
      setSent(false);
      setBtnState('idle');
      slideAnim.setValue(reducedMotion ? 1 : 0);
      if (!reducedMotion) {
        Animated.timing(slideAnim, {
          toValue: 1,
          duration: AUTH_TIMINGS.panelEntranceMs,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true
        }).start();
      }
    }
  }, [initialEmail, reducedMotion, slideAnim, visible]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown(prev => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleSendReset = async () => {
    if (btnState === 'loading' || cooldown > 0) return;
    const err = validateEmail(email, 'en');
    if (err) {
      setErrorText(err);
      return;
    }

    setErrorText(null);
    setBtnState('loading');
    try {
      await sendPasswordResetEmail(email.trim());
      setSent(true);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setBtnState('idle');
    } catch (caught: unknown) {
      // Keep error helpful without disclosing whether an account exists
      const raw = caught instanceof Error ? caught.message.toLowerCase() : '';
      if (raw.includes('not found') || raw.includes('no user')) {
        setSent(true);
        setCooldown(RESEND_COOLDOWN_SECONDS);
        setBtnState('idle');
        return;
      }
      setErrorText(mapSupabaseAuthError(caught, { lang: 'en', context: 'signin' }));
      setBtnState('idle');
    }
  };

  const sheetTranslateY = slideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [260, 0]
  });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={styles.backdropTap} onPress={onClose} />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.kavWrap}
        >
          <Animated.View
            style={[
              styles.sheet,
              {
                paddingBottom: Math.max(insets.bottom, 16) + 12,
                transform: [{ translateY: sheetTranslateY }]
              }
            ]}
          >
            <View style={styles.handle} />

            <View style={styles.topRow}>
              <TouchableOpacity
                onPress={onClose}
                style={styles.backBtn}
                accessibilityRole="button"
                accessibilityLabel="Back to Sign In"
              >
                <Ionicons name="arrow-back" size={20} color={palette.link} />
              </TouchableOpacity>
              <View style={styles.logoBadge}>
                <Image
                  source={TRIMLY_AUTH_LOGO_TRANSPARENT}
                  style={styles.logoImg}
                  resizeMode="contain"
                />
              </View>
              <View style={styles.topSpacer} />
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollBody}
            >
              <View style={styles.lockCircle}>
                <Ionicons
                  name={sent ? 'mail-open-outline' : 'lock-closed-outline'}
                  size={28}
                  color={palette.link}
                />
              </View>

              <Text style={styles.heading}>{AUTH_COPY.forgotTitle}</Text>
              <Text style={styles.subtitle}>
                {sent ? AUTH_COPY.forgotNeutralConfirmation : AUTH_COPY.forgotSubtitle}
              </Text>

              {sent ? (
                <View style={styles.sentCard}>
                  <Ionicons name="checkmark-circle" size={20} color={palette.successGreen} />
                  <Text style={styles.sentText}>
                    Check your inbox and spam folder for the recovery link.
                  </Text>
                </View>
              ) : null}

              <FloatingLabelInput
                label="Email address"
                leftIcon="mail-outline"
                value={email}
                onChangeText={val => {
                  setEmail(val);
                  if (errorText) setErrorText(null);
                }}
                errorText={errorText ?? undefined}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="done"
                onSubmitEditing={() => void handleSendReset()}
                reducedMotion={reducedMotion}
              />

              <AuthSubmitButton
                label={cooldown > 0 ? `Resend link in ${cooldown}s` : 'Send Reset Link'}
                loadingLabel="Sending link..."
                state={btnState}
                disabled={cooldown > 0}
                reducedMotion={reducedMotion}
                onPress={() => void handleSendReset()}
              />

              <TouchableOpacity
                onPress={onClose}
                style={styles.returnBtn}
                activeOpacity={0.75}
                accessibilityRole="button"
              >
                <Ionicons name="arrow-back-outline" size={16} color={palette.link} />
                <Text style={styles.returnText}>Return to Sign In</Text>
              </TouchableOpacity>
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const createStyles = (palette: AuthPalette) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(24, 11, 8, 0.56)',
      justifyContent: 'flex-end'
    },
    backdropTap: {
      flex: 1
    },
    kavWrap: {
      justifyContent: 'flex-end'
    },
    sheet: {
      backgroundColor: palette.creamBg,
      borderTopLeftRadius: 34,
      borderTopRightRadius: 34,
      paddingHorizontal: 24,
      paddingTop: 10,
      maxHeight: '88%'
    },
    handle: {
      alignSelf: 'center',
      width: 42,
      height: 4,
      borderRadius: 2,
      backgroundColor: palette.borderStrong,
      marginBottom: 14
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10
    },
    backBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: palette.creamSurface,
      alignItems: 'center',
      justifyContent: 'center'
    },
    logoBadge: {
      width: 42,
      height: 42,
      borderRadius: 14,
      backgroundColor: palette.darkChocolate,
      alignItems: 'center',
      justifyContent: 'center'
    },
    logoImg: {
      width: 28,
      height: 28
    },
    topSpacer: {
      width: 40
    },
    scrollBody: {
      paddingTop: 8,
      paddingBottom: 8
    },
    lockCircle: {
      alignSelf: 'center',
      width: 62,
      height: 62,
      borderRadius: 31,
      backgroundColor: palette.goldSubtle,
      borderWidth: 1,
      borderColor: palette.goldMuted,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16
    },
    heading: {
      fontSize: 23,
      fontWeight: '800',
      color: palette.primaryText,
      textAlign: 'center',
      marginBottom: 8
    },
    subtitle: {
      fontSize: 14,
      lineHeight: 21,
      color: palette.secondaryText,
      textAlign: 'center',
      marginBottom: 20,
      paddingHorizontal: 8
    },
    sentCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: palette.successBg,
      borderWidth: 1,
      borderColor: palette.successBorder,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 12,
      marginBottom: 16
    },
    sentText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '600',
      color: palette.successGreen
    },
    returnBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      marginTop: 18,
      paddingVertical: 10
    },
    returnText: {
      fontSize: 14,
      fontWeight: '700',
      color: palette.link
    }
  });

const lightStyles = createStyles(AUTH_LIGHT);
const darkStyles = createStyles(AUTH_DARK);
function useAuthStyles() {
  const dark = useTheme().mode === 'dark';
  return { styles: dark ? darkStyles : lightStyles, palette: dark ? AUTH_DARK : AUTH_LIGHT };
}
