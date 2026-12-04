import { getSupabaseClient } from '../supabase/client';
import { ApplyReferralResult, ReferralValidationResult } from '../types/models';

/**
 * Validates a referral code against staff barbers, shop owners, and profiles via Supabase RPC.
 */
export async function validateReferralCode(code: string): Promise<ReferralValidationResult> {
  const trimmed = (code || '').trim().toUpperCase();
  if (!trimmed) {
    return { valid: false, message: 'Please enter a referral code.' };
  }

  const supabase = getSupabaseClient();

  try {
    const { data, error } = await (supabase.rpc as any)('validate_referral_code', {
      p_code: trimmed
    });

    if (!error && data) {
      return data as ReferralValidationResult;
    }

    return {
      valid: false,
      message:
        error?.message || 'Referral code not found. Please verify with your barber or shop owner.'
    };
  } catch (err) {
    console.warn('validate_referral_code RPC error:', err);
    return {
      valid: false,
      message: 'Could not verify referral code. Please try again.'
    };
  }
}

/**
 * Applies a referral code to the currently authenticated user's profile via Supabase RPC.
 */
export async function applyMyReferral(code: string): Promise<ApplyReferralResult> {
  const trimmed = (code || '').trim().toUpperCase();
  if (!trimmed) {
    return {
      success: false,
      error: 'INVALID_INPUT',
      message: 'Please enter a referral code.'
    };
  }

  const supabase = getSupabaseClient();

  try {
    const { data, error } = await (supabase.rpc as any)('apply_my_referral', {
      p_code: trimmed
    });

    if (error) {
      return {
        success: false,
        error: 'RPC_ERROR',
        message: error.message || 'Could not apply referral code.'
      };
    }

    return (
      (data as ApplyReferralResult) || {
        success: false,
        error: 'EMPTY_RESPONSE',
        message: 'No response from server.'
      }
    );
  } catch (err: unknown) {
    console.warn('apply_my_referral RPC error:', err);
    return {
      success: false,
      error: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : 'Could not apply referral code.'
    };
  }
}
