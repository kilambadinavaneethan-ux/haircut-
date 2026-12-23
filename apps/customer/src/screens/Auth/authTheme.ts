/**
 * Official Trimly Customer Authentication Design System Tokens.
 * Sampled directly from the official attached Trimly logo images:
 *   - Image 1 (transparent): #E1B768 gold on pure alpha
 *   - Image 2 (original):    #371A14 dark chocolate background, #E2B768 gold mark
 *
 * Customer App only — does not alter Owner, Staff, Admin, or shared @quickcut/ui themes.
 */
import type { ImageSourcePropType } from 'react-native';

export const TRIMLY_AUTH_LOGO_TRANSPARENT: ImageSourcePropType = require('../../../assets/branding/trimly-logo-transparent.png');
export const TRIMLY_AUTH_LOGO_ORIGINAL: ImageSourcePropType = require('../../../assets/branding/trimly-logo-original.png');

export const AUTH_COLORS = {
  darkChocolate: '#371A14',
  darkChocolateWarm: '#391C15',
  deepBrown: '#28130F',
  espressoSoft: '#4A261D',
  premiumGold: '#E2B768',
  softGold: '#F1D39A',
  goldMuted: 'rgba(226, 183, 104, 0.28)',
  goldSubtle: 'rgba(226, 183, 104, 0.14)',
  creamBg: '#FBF8F2',
  creamSurface: '#F3EDE1',
  creamTabBg: '#EFE7D8',
  white: '#FFFFFF',
  primaryText: '#241B17',
  secondaryText: '#786D65',
  mutedText: '#9C9087',
  borderNeutral: '#E4DACB',
  borderStrong: '#D3C4AF',
  successGreen: '#287A47',
  successBg: '#ECF7F0',
  successBorder: '#B9E2C7',
  errorRed: '#BC3535',
  errorBg: '#FDF0F0',
  errorBorder: '#F2C1C1',
  warningAmber: '#B7791F'
} as const;

export const AUTH_TIMINGS = {
  splashBgMs: 250,
  splashLogoRevealMs: 700,
  splashBrandMs: 450,
  splashTaglineMs: 400,
  splashTransitionMs: 500,
  buttonPressMs: 115,
  inputTransitionMs: 175,
  tabSwitchMs: 270,
  panelEntranceMs: 400,
  successCheckMs: 380,
  pageTransitionMs: 340
} as const;

export const AUTH_COPY = {
  brandName: 'Trimly',
  splashTagline: 'Less waiting. More styling.',
  signInTitle: 'Welcome back!',
  signInSubtitle: 'Your next great look is just a tap away.',
  signUpTitle: 'Create your account',
  signUpSubtitle: 'Discover salons. Skip queues. Look your best.',
  forgotTitle: 'Forgot your password?',
  forgotSubtitle: "Enter your email and we'll send you a secure recovery link.",
  forgotNeutralConfirmation:
    "If an account exists for this email, you'll receive a password reset link shortly."
} as const;

export type PasswordStrengthLevel = 0 | 1 | 2 | 3 | 4;

export interface PasswordStrengthResult {
  level: PasswordStrengthLevel;
  label: '' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  color: string;
}

export function computePasswordStrength(password: string): PasswordStrengthResult {
  if (!password) {
    return { level: 0, label: '', color: AUTH_COLORS.borderNeutral };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score += 1;

  const level = Math.max(1, Math.min(4, score)) as PasswordStrengthLevel;
  switch (level) {
    case 1:
      return { level: 1, label: 'Weak', color: AUTH_COLORS.errorRed };
    case 2:
      return { level: 2, label: 'Fair', color: AUTH_COLORS.warningAmber };
    case 3:
      return { level: 3, label: 'Good', color: '#B88928' };
    case 4:
    default:
      return { level: 4, label: 'Strong', color: AUTH_COLORS.successGreen };
  }
}

export type AuthGenderOption = 'male' | 'female' | 'other' | 'prefer_not_to_say';

export const AUTH_GENDER_OPTIONS: ReadonlyArray<{
  value: AuthGenderOption;
  label: string;
  icon: 'male-outline' | 'female-outline' | 'transgender-outline' | 'remove-circle-outline';
}> = [
  { value: 'male', label: 'Male', icon: 'male-outline' },
  { value: 'female', label: 'Female', icon: 'female-outline' },
  { value: 'other', label: 'Other', icon: 'transgender-outline' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say', icon: 'remove-circle-outline' }
];
