import React from 'react';
import { configurePersistentAppSupabaseClient } from '@quickcut/ui';
import { AppProviders } from './src/app/AppProviders';
import { RootNavigator } from './src/app/RootNavigator';

export interface OwnerMobileAppProps {
  onBack?: () => void;
}

export default function OwnerMobileApp({ onBack }: OwnerMobileAppProps) {
  configurePersistentAppSupabaseClient('quickcut-owner');
  return (
    <AppProviders>
      <RootNavigator onBack={onBack} />
    </AppProviders>
  );
}
