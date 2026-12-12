import { configurePersistentAppSupabaseClient, createExpoSupabaseStorage } from '@quickcut/ui';

const CUSTOMER_APP_NAMESPACE = 'quickcut-customer';

export const customerSupabaseStorage = createExpoSupabaseStorage(CUSTOMER_APP_NAMESPACE);

export function ensureCustomerSupabaseStorage(): void {
  configurePersistentAppSupabaseClient(CUSTOMER_APP_NAMESPACE);
}
