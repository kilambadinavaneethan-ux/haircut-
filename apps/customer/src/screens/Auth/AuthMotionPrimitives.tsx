import { useTheme } from '@quickcut/ui';
import { useResponsiveLayout } from '@quickcut/ui';
import React, {
  ComponentRef,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState
} from 'react';
import {
  Animated,
  Easing,
  Image,
  type KeyboardTypeOptions,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  TouchableOpacity,
  Vibration,
  View
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { FocusableInputHandle, IoniconName } from '@quickcut/ui';
import {
  AUTH_LIGHT,
  AUTH_DARK,
  type AuthPalette,
  AUTH_TIMINGS,
  computePasswordStrength,
  TRIMLY_AUTH_LOGO_TRANSPARENT
} from './authTheme';

export function triggerLightHaptic(enabled: boolean): void {
  if (!enabled) return;
  try {
    if (Platform.OS === 'android' || Platform.OS === 'ios') {
      Vibration.vibrate(12);
    }
  } catch {
    // Safe fallback when vibration is unavailable
  }
}

/* -------------------------------------------------------------------------- */
/* Original Trimmly Golden T-Scissors Brand Mark + Constrained Light Sweep     */
/* -------------------------------------------------------------------------- */

interface CustomerBrandMarkProps {
  size: number;
  sweepActive?: boolean;
  reducedMotion?: boolean;
}

export function CustomerBrandMark({
  size,
  sweepActive = false,
  reducedMotion = false
}: CustomerBrandMarkProps) {
  const { styles } = useAuthStyles();
  const sweepAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!sweepActive || reducedMotion) {
      sweepAnim.setValue(0);
      return;
    }
    sweepAnim.setValue(0);
    const anim = Animated.timing(sweepAnim, {
      toValue: 1,
      duration: 350,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true
    });
    anim.start();
    return () => anim.stop();
  }, [reducedMotion, sweepActive, sweepAnim]);

  const sweepTranslateX = sweepAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-size * 1.15, size * 1.15]
  });

  const sweepOpacity = sweepAnim.interpolate({
    inputRange: [0, 0.25, 0.75, 1],
    outputRange: [0, 0.42, 0.32, 0]
  });

  return (
    <View style={[styles.brandMarkWrap, { width: size, height: size }]}>
      <Image
        source={TRIMLY_AUTH_LOGO_TRANSPARENT}
        style={{ width: size, height: size }}
        resizeMode="contain"
        accessibilityRole="image"
        accessibilityLabel="Trimmly"
      />
      {sweepActive && !reducedMotion ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.lightSweep,
            {
              width: Math.max(24, Math.round(size * 0.28)),
              height: size * 1.35,
              opacity: sweepOpacity,
              transform: [{ translateX: sweepTranslateX }, { rotate: '22deg' }]
            }
          ]}
        />
      ) : null}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Animated Segmented Control (Sign In / Sign Up)                             */
/* -------------------------------------------------------------------------- */

export type AuthTabMode = 'signin' | 'signup';

interface AuthSegmentedTabsProps {
  mode: AuthTabMode;
  onChangeMode: (next: AuthTabMode) => void;
  reducedMotion?: boolean;
  disabled?: boolean;
}

export function AuthSegmentedTabs({
  mode,
  onChangeMode,
  reducedMotion = false,
  disabled = false
}: AuthSegmentedTabsProps) {
  const { styles } = useAuthStyles();
  const [trackWidth, setTrackWidth] = useState(0);
  const slideAnim = useRef(new Animated.Value(mode === 'signin' ? 0 : 1)).current;

  useEffect(() => {
    if (reducedMotion) {
      slideAnim.setValue(mode === 'signin' ? 0 : 1);
      return;
    }
    Animated.timing(slideAnim, {
      toValue: mode === 'signin' ? 0 : 1,
      duration: AUTH_TIMINGS.tabSwitchMs,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true
    }).start();
  }, [mode, reducedMotion, slideAnim]);

  const innerWidth = Math.max(0, trackWidth - 8);
  const pillWidth = innerWidth / 2;
  const translateX = slideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, pillWidth]
  });

  const handleSelect = (next: AuthTabMode) => {
    if (disabled || next === mode) return;
    triggerLightHaptic(!reducedMotion);
    onChangeMode(next);
  };

  return (
    <View
      style={styles.segmentTrack}
      onLayout={e => setTrackWidth(e.nativeEvent.layout.width)}
      accessibilityRole="tablist"
    >
      {pillWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.segmentIndicator,
            {
              width: pillWidth,
              transform: [{ translateX }]
            }
          ]}
        />
      ) : null}

      <TouchableOpacity
        style={styles.segmentBtn}
        activeOpacity={0.85}
        disabled={disabled}
        accessibilityRole="tab"
        accessibilityState={{ selected: mode === 'signin' }}
        onPress={() => handleSelect('signin')}
      >
        <Text
          style={[
            styles.segmentText,
            mode === 'signin' ? styles.segmentTextActive : styles.segmentTextInactive
          ]}
        >
          Sign In
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.segmentBtn}
        activeOpacity={0.85}
        disabled={disabled}
        accessibilityRole="tab"
        accessibilityState={{ selected: mode === 'signup' }}
        onPress={() => handleSelect('signup')}
      >
        <Text
          style={[
            styles.segmentText,
            mode === 'signup' ? styles.segmentTextActive : styles.segmentTextInactive
          ]}
        >
          Sign Up
        </Text>
      </TouchableOpacity>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Floating Label Input Field                                                 */
/* -------------------------------------------------------------------------- */

interface FloatingLabelInputProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  leftIcon: IoniconName;
  errorText?: string;
  helperText?: string;
  isPassword?: boolean;
  prefixText?: string;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoCorrect?: boolean;
  autoComplete?: TextInputProps['autoComplete'];
  textContentType?: TextInputProps['textContentType'];
  returnKeyType?: TextInputProps['returnKeyType'];
  onSubmitEditing?: () => void;
  editable?: boolean;
  reducedMotion?: boolean;
  onWrapperLayout?: (e: LayoutChangeEvent) => void;
  rightSlot?: React.ReactNode;
}

export const FloatingLabelInput = forwardRef<FocusableInputHandle, FloatingLabelInputProps>(
  function FloatingLabelInput(
    {
      label,
      value,
      onChangeText,
      leftIcon,
      errorText,
      helperText,
      isPassword = false,
      prefixText,
      keyboardType = 'default',
      autoCapitalize = 'none',
      autoCorrect = false,
      autoComplete,
      textContentType,
      returnKeyType = 'next',
      onSubmitEditing,
      editable = true,
      reducedMotion = false,
      onWrapperLayout,
      rightSlot
    },
    ref
  ) {
    const { styles, palette } = useAuthStyles();
    const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
    const [focused, setFocused] = useState(false);
    const [secure, setSecure] = useState(isPassword);
    const isFloating = focused || value.length > 0 || Boolean(prefixText);
    const labelAnim = useRef(new Animated.Value(isFloating ? 1 : 0)).current;

    useImperativeHandle(ref, () => ({
      focus: () => inputRef.current?.focus(),
      blur: () => inputRef.current?.blur()
    }));

    useEffect(() => {
      if (reducedMotion) {
        labelAnim.setValue(isFloating ? 1 : 0);
        return;
      }
      Animated.timing(labelAnim, {
        toValue: isFloating ? 1 : 0,
        duration: AUTH_TIMINGS.inputTransitionMs,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true
      }).start();
    }, [isFloating, labelAnim, reducedMotion]);

    const hasError = Boolean(errorText);
    const borderColor = hasError
      ? palette.errorRed
      : focused
        ? palette.link
        : palette.borderNeutral;
    const bgColor = hasError ? palette.errorBg : palette.field;

    const labelTranslateY = labelAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [0, -16]
    });
    const { stack, fontScale } = useResponsiveLayout();
    const staticLabel = stack || fontScale > 1.1;
    const labelScale = labelAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [1, 0.8]
    });

    return (
      <View style={styles.fieldWrap} onLayout={onWrapperLayout}>
        <Pressable
          onPress={() => inputRef.current?.focus()}
          style={[
            styles.inputShell,
            {
              borderColor,
              backgroundColor: bgColor,
              borderWidth: focused || hasError ? 1.5 : 1.1
            }
          ]}
        >
          <Ionicons
            name={leftIcon}
            size={19}
            color={hasError ? palette.errorRed : focused ? palette.link : palette.secondaryText}
            style={styles.leftIcon}
          />

          <View style={styles.inputBody}>
            <Animated.Text
              numberOfLines={staticLabel ? undefined : 1}
              style={[
                staticLabel ? styles.staticLabel : styles.floatingLabel,
                {
                  color: hasError
                    ? palette.errorRed
                    : focused
                      ? palette.link
                      : palette.secondaryText,
                  transform: staticLabel
                    ? []
                    : [{ translateY: labelTranslateY }, { scale: labelScale }]
                }
              ]}
            >
              {label}
            </Animated.Text>

            <View style={styles.inputRow}>
              {prefixText ? <Text style={styles.prefixText}>{prefixText}</Text> : null}
              <TextInput
                ref={inputRef}
                value={value}
                onChangeText={onChangeText}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                secureTextEntry={isPassword ? secure : false}
                keyboardType={keyboardType}
                autoCapitalize={autoCapitalize}
                autoCorrect={autoCorrect}
                autoComplete={autoComplete}
                textContentType={textContentType}
                returnKeyType={returnKeyType}
                onSubmitEditing={onSubmitEditing}
                editable={editable}
                accessibilityLabel={label}
                placeholderTextColor={palette.mutedText}
                selectionColor={palette.link}
                style={[styles.textInput, prefixText ? { paddingLeft: 4 } : null]}
              />
            </View>
          </View>

          {isPassword ? (
            <TouchableOpacity
              onPress={() => setSecure(prev => !prev)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel={secure ? 'Show password' : 'Hide password'}
              style={styles.rightBtn}
            >
              <Ionicons
                name={secure ? 'eye-outline' : 'eye-off-outline'}
                size={20}
                color={palette.secondaryText}
              />
            </TouchableOpacity>
          ) : rightSlot ? (
            <View style={styles.rightBtn}>{rightSlot}</View>
          ) : null}
        </Pressable>

        {errorText ? (
          <View style={styles.inlineMsgRow}>
            <Ionicons name="alert-circle-outline" size={14} color={palette.errorRed} />
            <Text style={styles.inlineErrorText}>{errorText}</Text>
          </View>
        ) : helperText ? (
          <Text style={styles.inlineHelperText}>{helperText}</Text>
        ) : null}
      </View>
    );
  }
);

/* -------------------------------------------------------------------------- */
/* Password Strength & Match Feedback                                         */
/* -------------------------------------------------------------------------- */

export function PasswordStrengthMeter({ password }: { password: string }) {
  const { styles, palette } = useAuthStyles();
  const strength = computePasswordStrength(password);
  if (!password) return null;

  return (
    <View style={styles.strengthWrap} accessibilityLiveRegion="polite">
      <View style={styles.strengthBars}>
        {[1, 2, 3, 4].map(seg => (
          <View
            key={seg}
            style={[
              styles.strengthBar,
              {
                backgroundColor: seg <= strength.level ? strength.color : palette.borderNeutral
              }
            ]}
          />
        ))}
      </View>
      <Text style={[styles.strengthLabel, { color: strength.color }]}>{strength.label}</Text>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* Animated Primary Submit Button (Scale -> Gold Logo Loader -> Checkmark)    */
/* -------------------------------------------------------------------------- */

interface AuthSubmitButtonProps {
  label: string;
  loadingLabel: string;
  state: 'idle' | 'loading' | 'success';
  onPress: () => void;
  disabled?: boolean;
  reducedMotion?: boolean;
}

export function AuthSubmitButton({
  label,
  loadingLabel,
  state,
  onPress,
  disabled = false,
  reducedMotion = false
}: AuthSubmitButtonProps) {
  const { styles, palette } = useAuthStyles();
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const spinAnim = useRef(new Animated.Value(0)).current;
  const checkScale = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (state !== 'loading' || reducedMotion) {
      spinAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(spinAnim, {
        toValue: 1,
        duration: 1050,
        easing: Easing.linear,
        useNativeDriver: true
      })
    );
    loop.start();
    return () => loop.stop();
  }, [reducedMotion, spinAnim, state]);

  useEffect(() => {
    if (state === 'success') {
      if (reducedMotion) {
        checkScale.setValue(1);
      } else {
        checkScale.setValue(0.4);
        Animated.spring(checkScale, {
          toValue: 1,
          friction: 6,
          tension: 120,
          useNativeDriver: true
        }).start();
      }
    } else {
      checkScale.setValue(0);
    }
  }, [checkScale, reducedMotion, state]);

  const handlePressIn = () => {
    if (reducedMotion) return;
    Animated.timing(scaleAnim, {
      toValue: 0.975,
      duration: AUTH_TIMINGS.buttonPressMs,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true
    }).start();
  };

  const handlePressOut = () => {
    if (reducedMotion) return;
    Animated.timing(scaleAnim, {
      toValue: 1,
      duration: AUTH_TIMINGS.buttonPressMs,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true
    }).start();
  };

  const rotate = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg']
  });

  const isBusy = state === 'loading' || state === 'success';
  const btnBg = state === 'success' ? palette.successGreen : palette.action;

  return (
    <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled || isBusy}
        accessibilityRole="button"
        accessibilityState={{ busy: state === 'loading', disabled: disabled || isBusy }}
        style={[
          styles.submitBtn,
          { backgroundColor: btnBg, opacity: disabled && !isBusy ? 0.6 : 1 }
        ]}
      >
        {state === 'loading' ? (
          <View style={styles.submitInner}>
            <View style={styles.loaderRingHost}>
              <Animated.View style={[styles.loaderRing, { transform: [{ rotate }] }]} />
              <Image
                source={TRIMLY_AUTH_LOGO_TRANSPARENT}
                style={styles.loaderMiniLogo}
                resizeMode="contain"
              />
            </View>
            <Text style={styles.submitText}>{loadingLabel}</Text>
          </View>
        ) : state === 'success' ? (
          <Animated.View style={[styles.submitInner, { transform: [{ scale: checkScale }] }]}>
            <Ionicons name="checkmark-circle" size={22} color={palette.onAction} />
            <Text style={styles.submitText}>Welcome to Trimmly</Text>
          </Animated.View>
        ) : (
          <View style={styles.submitInner}>
            <Text style={styles.submitText}>{label}</Text>
            <Ionicons name="arrow-forward" size={18} color={palette.onAction} />
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

/* -------------------------------------------------------------------------- */
/* Social Authentication Buttons (Official Styling, Conditional Apple)        */
/* -------------------------------------------------------------------------- */

interface SocialAuthButtonsProps {
  onGooglePress?: () => void;
  onApplePress?: () => void;
  disabled?: boolean;
}

export function SocialAuthButtons({
  onGooglePress,
  onApplePress,
  disabled = false
}: SocialAuthButtonsProps) {
  const { styles, palette } = useAuthStyles();
  if (!onGooglePress && !onApplePress) return null;

  return (
    <View style={styles.socialSection}>
      <View style={styles.dividerRow}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerLabel}>Or continue with</Text>
        <View style={styles.dividerLine} />
      </View>

      <View style={styles.socialStack}>
        {onGooglePress ? (
          <TouchableOpacity
            onPress={onGooglePress}
            disabled={disabled}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="Continue with Google"
            style={[styles.googleBtn, disabled ? { opacity: 0.6 } : null]}
          >
            <View style={styles.googleBadge}>
              <Text style={styles.googleG}>G</Text>
            </View>
            <Text style={styles.googleText}>Continue with Google</Text>
          </TouchableOpacity>
        ) : null}

        {onApplePress ? (
          <TouchableOpacity
            onPress={onApplePress}
            disabled={disabled}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="Continue with Apple"
            style={[styles.appleBtn, disabled ? { opacity: 0.6 } : null]}
          >
            <Ionicons name="logo-apple" size={20} color={palette.white} />
            <Text style={styles.appleText}>Continue with Apple</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const createStyles = (palette: AuthPalette) =>
  StyleSheet.create({
    brandMarkWrap: {
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden'
    },
    lightSweep: {
      position: 'absolute',
      backgroundColor: 'rgba(255, 244, 214, 0.35)',
      borderRadius: 12
    },
    segmentTrack: {
      flexDirection: 'row',
      backgroundColor: palette.creamTabBg,
      borderRadius: 16,
      padding: 4,
      minHeight: 48,
      position: 'relative',
      marginBottom: 18
    },
    segmentIndicator: {
      position: 'absolute',
      top: 4,
      bottom: 4,
      left: 4,
      backgroundColor: palette.action,
      borderRadius: 12,
      shadowColor: '#28130F',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.14,
      shadowRadius: 5,
      elevation: 2
    },
    segmentBtn: {
      minHeight: 48,
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1
    },
    segmentText: {
      flexShrink: 1,
      textAlign: 'center',
      paddingVertical: 6,
      fontSize: 14,
      fontWeight: '700',
      letterSpacing: 0.2
    },
    segmentTextActive: {
      color: palette.onAction
    },
    segmentTextInactive: {
      color: palette.link
    },
    fieldWrap: {
      marginBottom: 13
    },
    inputShell: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      borderRadius: 16,
      paddingHorizontal: 14
    },
    leftIcon: {
      marginRight: 10
    },
    inputBody: {
      flex: 1,
      justifyContent: 'center',
      paddingTop: 12,
      paddingBottom: 4
    },
    staticLabel: { fontSize: 12, fontWeight: '600' },
    floatingLabel: {
      position: 'absolute',
      left: 0,
      top: 18,
      fontSize: 14,
      fontWeight: '600',
      transformOrigin: 'left center'
    },
    inputRow: {
      flexDirection: 'row',
      alignItems: 'center'
    },
    prefixText: {
      fontSize: 15,
      fontWeight: '700',
      color: palette.primaryText,
      paddingTop: 4,
      marginRight: 2
    },
    textInput: {
      flex: 1,
      fontSize: 15,
      fontWeight: '500',
      color: palette.primaryText,
      paddingTop: 4,
      paddingBottom: 2,
      paddingHorizontal: 0,
      minHeight: 28
    },
    rightBtn: {
      marginLeft: 8,
      minWidth: 48,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center'
    },
    inlineMsgRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginTop: 5,
      marginLeft: 4
    },
    inlineErrorText: {
      fontSize: 12,
      fontWeight: '600',
      color: palette.errorRed,
      flex: 1
    },
    inlineHelperText: {
      fontSize: 11.5,
      color: palette.secondaryText,
      marginTop: 4,
      marginLeft: 4
    },
    strengthWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: -6,
      marginBottom: 12,
      paddingHorizontal: 4
    },
    strengthBars: {
      flex: 1,
      flexDirection: 'row',
      gap: 5
    },
    strengthBar: {
      flex: 1,
      height: 4,
      borderRadius: 2
    },
    strengthLabel: {
      fontSize: 11.5,
      fontWeight: '700',
      minWidth: 44,
      textAlign: 'right'
    },
    submitBtn: {
      minHeight: 56,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#28130F',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.2,
      shadowRadius: 12,
      elevation: 4
    },
    submitInner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9
    },
    submitText: {
      flexShrink: 1,
      textAlign: 'center',
      paddingVertical: 6,
      fontSize: 16,
      fontWeight: '700',
      color: palette.onAction,
      letterSpacing: 0.25
    },
    loaderRingHost: {
      width: 26,
      height: 26,
      alignItems: 'center',
      justifyContent: 'center'
    },
    loaderRing: {
      position: 'absolute',
      width: 26,
      height: 26,
      borderRadius: 13,
      borderWidth: 2,
      borderColor: 'rgba(226, 183, 104, 0.24)',
      borderTopColor: palette.premiumGold
    },
    loaderMiniLogo: {
      width: 14,
      height: 14
    },
    socialSection: {
      marginTop: 18
    },
    dividerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginBottom: 14
    },
    dividerLine: {
      flex: 1,
      height: 1,
      backgroundColor: palette.borderNeutral
    },
    dividerLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: palette.secondaryText
    },
    socialStack: {
      gap: 10
    },
    googleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      minHeight: 52,
      borderRadius: 15,
      backgroundColor: palette.field,
      borderWidth: 1,
      borderColor: palette.borderStrong,
      shadowColor: '#241B17',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.05,
      shadowRadius: 3,
      elevation: 1
    },
    googleBadge: {
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: '#F6F8FC',
      alignItems: 'center',
      justifyContent: 'center'
    },
    googleG: {
      fontSize: 14,
      fontWeight: '900',
      color: '#4285F4'
    },
    googleText: {
      flexShrink: 1,
      textAlign: 'center',
      paddingVertical: 6,
      fontSize: 14.5,
      fontWeight: '700',
      color: palette.primaryText
    },
    appleBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      minHeight: 52,
      borderRadius: 15,
      backgroundColor: '#141414'
    },
    appleText: {
      flexShrink: 1,
      textAlign: 'center',
      paddingVertical: 6,
      fontSize: 14.5,
      fontWeight: '700',
      color: palette.white
    }
  });

const lightStyles = createStyles(AUTH_LIGHT);
const darkStyles = createStyles(AUTH_DARK);
function useAuthStyles() {
  const dark = useTheme().mode === 'dark';
  return { styles: dark ? darkStyles : lightStyles, palette: dark ? AUTH_DARK : AUTH_LIGHT };
}
