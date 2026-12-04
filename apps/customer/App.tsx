import React from 'react';
import { ensureCustomerSupabaseStorage } from './src/services/supabaseStorage';
import { AppProviders } from './src/app/AppProviders';
import { RootNavigator } from './src/app/RootNavigator';

ensureCustomerSupabaseStorage();

export interface CustomerAppProps {
  onBack?: () => void;
}

export default function CustomerApp({ onBack }: CustomerAppProps) {
  return (
    <AppProviders>
      <RootNavigator onBack={onBack} />
    </AppProviders>
  );
}
