import { getStorageNamespace } from '@quickcut/shared';
import { customerSupabaseStorage } from '../../services/supabaseStorage';

// The native adapter stores filenames directly from the key. Keep the environment
// explicit, independent of account IDs and app versions, including after logout.
const ONBOARDING_KEY = getStorageNamespace('customer') + ':trimly_customer_onboarding_completed_v1';

export function startupRoute(
  authLoading: boolean,
  authenticated: boolean,
  completed: boolean | null
) {
  if (authenticated) return 'customer';
  if (authLoading || completed === null) return 'pending';
  return completed ? 'auth' : 'intro';
}

export function introAuthMode(action: 'skip' | 'start' | 'signin') {
  return action === 'start' ? 'signup' : 'signin';
}

export async function hasCompletedCustomerOnboarding(): Promise<boolean> {
  try {
    const val = await customerSupabaseStorage.getItem(ONBOARDING_KEY);
    return val === 'done';
  } catch {
    // A storage failure must never strand the customer behind the tour.
    return true;
  }
}

export async function markCustomerOnboardingCompleted(): Promise<void> {
  try {
    await customerSupabaseStorage.setItem(ONBOARDING_KEY, 'done');
  } catch {
    // Non-fatal
  }
}
