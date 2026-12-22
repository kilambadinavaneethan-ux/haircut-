import { getStorageNamespace } from '@quickcut/shared';
import { configurePersistentAppSupabaseClient, createExpoSupabaseStorage } from '@quickcut/ui';

const CUSTOMER_APP_NAMESPACE = getStorageNamespace('customer');

export const customerSupabaseStorage = createExpoSupabaseStorage(CUSTOMER_APP_NAMESPACE);

export function ensureCustomerSupabaseStorage(): void {
  configurePersistentAppSupabaseClient(CUSTOMER_APP_NAMESPACE);
}
