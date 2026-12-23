import { customerSupabaseStorage } from '../../services/supabaseStorage';

const ONBOARDING_KEY_PREFIX = 'trimly-customer-onboarding-v1:';

export async function hasCompletedCustomerOnboarding(userId: string): Promise<boolean> {
  if (!userId) return true;
  try {
    const val = await customerSupabaseStorage.getItem(`${ONBOARDING_KEY_PREFIX}${userId}`);
    return val === 'done';
  } catch {
    return true;
  }
}

export async function markCustomerOnboardingCompleted(userId: string): Promise<void> {
  if (!userId) return;
  try {
    await customerSupabaseStorage.setItem(`${ONBOARDING_KEY_PREFIX}${userId}`, 'done');
  } catch {
    // Non-fatal
  }
}
