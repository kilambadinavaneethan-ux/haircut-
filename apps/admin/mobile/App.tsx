import React from 'react';
import { configurePersistentAppSupabaseClient } from '@quickcut/ui';
import { AppProviders } from './src/app/AppProviders';
import { RootNavigator } from './src/app/RootNavigator';

interface AdminMobileAppProps {
  onBack?: () => void;
}

export default function AdminMobileApp({ onBack }: AdminMobileAppProps) {
  configurePersistentAppSupabaseClient('quickcut-admin');
  return (
    <AppProviders>
      <RootNavigator onBack={onBack} />
    </AppProviders>
  );
}
