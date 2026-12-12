import React from 'react';
import { ensureCustomerSupabaseStorage } from './src/services/supabaseStorage';
import { AppProviders } from './src/app/AppProviders';
import { RootNavigator } from './src/app/RootNavigator';

export interface CustomerAppProps {
  onBack?: () => void;
}

export default function CustomerApp({ onBack }: CustomerAppProps) {
  ensureCustomerSupabaseStorage();
  return (
    <AppProviders>
      <RootNavigator onBack={onBack} />
    </AppProviders>
  );
}
