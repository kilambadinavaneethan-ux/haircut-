import {
  CustomerGender,
  getSupabaseClient,
  normalizeIndianMobile,
  ReferralValidationResult,
  validateReferralCode,
  withAuthTimeout
} from '@quickcut/shared';
import { ensureCustomerSupabaseStorage } from './supabaseStorage';

function getCustomerClient() {
  ensureCustomerSupabaseStorage();
  return getSupabaseClient();
}

export interface SessionUser {
  id: string;
  email: string;
}

export interface SignUpCustomerParams {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  gender?: CustomerGender | null;
  referralCode?: string | null;
}

export interface SignUpCustomerResult {
  user: SessionUser | null;
  needsEmailConfirmation: boolean;
  needsManualSignIn: boolean;
  alreadyExists: boolean;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const supabase = getCustomerClient();
  const {
    data: { session }
  } = await supabase.auth.getSession();
  if (!session?.user) return null;
  return { id: session.user.id, email: session.user.email || '' };
}

export function subscribeToAuthChanges(
  onUserChange: (user: SessionUser | null) => void
): () => void {
  const supabase = getCustomerClient();
  const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
    if (session?.user) {
      onUserChange({ id: session.user.id, email: session.user.email || '' });
    } else {
      onUserChange(null);
    }
  });
  return () => {
    authListener.subscription.unsubscribe();
  };
}

export async function signInWithEmail(email: string, password: string): Promise<SessionUser> {
  const supabase = getCustomerClient();
  const { data, error } = await withAuthTimeout(
    supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    })
  );

  if (error) throw error;
  if (!data.user) {
    throw new Error('Authentication failed');
  }
  return { id: data.user.id, email: data.user.email || '' };
}

export async function signUpCustomerAccount(
  params: SignUpCustomerParams
): Promise<SignUpCustomerResult> {
  const supabase = getCustomerClient();
  const trimmedEmail = params.email.trim();
  const normalizedPhone = params.phone?.trim() ? normalizeIndianMobile(params.phone) : null;
  if (params.gender !== 'male' && params.gender !== 'female') {
    throw new Error('Please select your gender.');
  }

  const { data, error } = await withAuthTimeout(
    supabase.auth.signUp({
      email: trimmedEmail,
      password: params.password,
      options: {
        data: {
          full_name: params.fullName.trim(),
          phone: normalizedPhone,
          gender: params.gender ?? null,
          role: 'customer',
          referral_code: params.referralCode || null
        }
      }
    })
  );

  if (error) throw error;

  if (data.session?.user) {
    return {
      user: { id: data.session.user.id, email: data.session.user.email || '' },
      needsEmailConfirmation: false,
      needsManualSignIn: false,
      alreadyExists: false
    };
  }

  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return {
      user: null,
      needsEmailConfirmation: false,
      needsManualSignIn: false,
      alreadyExists: true
    };
  }

  const { data: signInData, error: signInError } = await withAuthTimeout(
    supabase.auth.signInWithPassword({
      email: trimmedEmail,
      password: params.password
    })
  );

  if (signInData?.session?.user) {
    return {
      user: {
        id: signInData.session.user.id,
        email: signInData.session.user.email || ''
      },
      needsEmailConfirmation: false,
      needsManualSignIn: false,
      alreadyExists: false
    };
  }

  if (signInError) {
    const msg = signInError.message.toLowerCase();
    if (msg.includes('email not confirmed')) {
      return {
        user: null,
        needsEmailConfirmation: true,
        needsManualSignIn: true,
        alreadyExists: false
      };
    }
    if (!msg.includes('invalid login credentials')) {
      throw signInError;
    }
  }

  if (data.user) {
    return {
      user: null,
      needsEmailConfirmation: !data.user.email_confirmed_at,
      needsManualSignIn: true,
      alreadyExists: false
    };
  }

  return {
    user: null,
    needsEmailConfirmation: false,
    needsManualSignIn: false,
    alreadyExists: false
  };
}

export async function sendPasswordResetEmail(email: string): Promise<void> {
  const supabase = getCustomerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
  if (error) throw error;
}

export async function signOutSession(): Promise<void> {
  const supabase = getCustomerClient();
  await supabase.auth.signOut();
}

export function setAuthAutoRefreshActive(active: boolean): void {
  const supabase = getCustomerClient();
  if (active) {
    supabase.auth.startAutoRefresh();
  } else {
    supabase.auth.stopAutoRefresh();
  }
}

export async function validateCustomerReferral(code: string): Promise<ReferralValidationResult> {
  return validateReferralCode(code);
}
