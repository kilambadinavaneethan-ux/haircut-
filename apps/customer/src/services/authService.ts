import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import {
  CustomerGender,
  extractGoogleAvatarFromAuthUser,
  getSupabaseClient,
  normalizeIndianMobile,
  ReferralValidationResult,
  validateReferralCode,
  withAuthTimeout
} from '@quickcut/shared';
import { ensureCustomerSupabaseStorage } from './supabaseStorage';

WebBrowser.maybeCompleteAuthSession();

function getCustomerClient() {
  ensureCustomerSupabaseStorage();
  return getSupabaseClient();
}

export interface SessionUser {
  id: string;
  email: string;
  googleAvatarUrl?: string | null;
  isGoogleAccount?: boolean;
}

function toSessionUser(user: {
  id: string;
  email?: string | null;
  app_metadata?: Record<string, unknown> | null;
  user_metadata?: Record<string, unknown> | null;
  identities?: Array<{ provider?: string | null }> | null;
}): SessionUser {
  const { isGoogleAccount, googleAvatarUrl } = extractGoogleAvatarFromAuthUser(user);
  return {
    id: user.id,
    email: user.email || '',
    googleAvatarUrl,
    isGoogleAccount
  };
}

export interface SignUpCustomerParams {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  gender?: CustomerGender | 'other' | null;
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
  return toSessionUser(session.user);
}

export function subscribeToAuthChanges(
  onUserChange: (user: SessionUser | null) => void
): () => void {
  const supabase = getCustomerClient();
  const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
    if (session?.user) {
      onUserChange(toSessionUser(session.user));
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
  return toSessionUser(data.user);
}

function parseOAuthCallbackParams(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const queryPart = url.split('?')[1]?.split('#')[0] || '';
  const hashPart = url.split('#')[1] || '';
  for (const segment of [queryPart, hashPart]) {
    if (!segment) continue;
    for (const pair of segment.split('&')) {
      const [k, v] = pair.split('=');
      if (k && v) params[decodeURIComponent(k)] = decodeURIComponent(v);
    }
  }
  return params;
}

export async function signInWithGoogle(): Promise<SessionUser | null> {
  const supabase = getCustomerClient();
  const redirectTo = AuthSession.makeRedirectUri({
    scheme: 'quickcut-customer',
    path: 'auth/callback'
  });

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      queryParams: {
        prompt: 'select_account'
      }
    }
  });

  if (error) throw error;
  if (!data?.url) {
    throw new Error('Unable to start Google Sign-In.');
  }

  const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (res.type !== 'success' || !res.url) {
    return null;
  }

  const parsed = parseOAuthCallbackParams(res.url);
  if (parsed.error_description || parsed.error) {
    throw new Error(parsed.error_description || parsed.error || 'Google Sign-In failed.');
  }

  if (parsed.code) {
    const { data: exchanged, error: exchErr } = await supabase.auth.exchangeCodeForSession(
      parsed.code
    );
    if (exchErr) throw exchErr;
    return exchanged.user ? toSessionUser(exchanged.user) : null;
  }

  if (parsed.access_token && parsed.refresh_token) {
    const { data: sessionData, error: sessionErr } = await supabase.auth.setSession({
      access_token: parsed.access_token,
      refresh_token: parsed.refresh_token
    });
    if (sessionErr) throw sessionErr;
    return sessionData.user ? toSessionUser(sessionData.user) : null;
  }

  const {
    data: { session }
  } = await supabase.auth.getSession();
  return session?.user ? toSessionUser(session.user) : null;
}

export async function signUpCustomerAccount(
  params: SignUpCustomerParams
): Promise<SignUpCustomerResult> {
  const supabase = getCustomerClient();
  const trimmedEmail = params.email.trim();
  const normalizedPhone = params.phone?.trim() ? normalizeIndianMobile(params.phone) : null;
  // Optional gender: preserve exact display choice in metadata and map DB-safe value
  // ('male' | 'female' | 'prefer_not_to_say' | null) compatible with profiles.gender CHECK.
  const dbGender: CustomerGender | null =
    params.gender === 'male' || params.gender === 'female'
      ? params.gender
      : params.gender === 'other' || params.gender === 'prefer_not_to_say'
        ? 'prefer_not_to_say'
        : null;

  const { data, error } = await withAuthTimeout(
    supabase.auth.signUp({
      email: trimmedEmail,
      password: params.password,
      options: {
        data: {
          full_name: params.fullName.trim(),
          phone: normalizedPhone,
          gender: dbGender,
          gender_display: params.gender ?? null,
          role: 'customer',
          referral_code: params.referralCode || null
        }
      }
    })
  );

  if (error) throw error;

  if (data.session?.user) {
    return {
      user: toSessionUser(data.session.user),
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
      user: toSessionUser(signInData.session.user),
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
