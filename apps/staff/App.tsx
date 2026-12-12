import React from 'react';
import { configurePersistentAppSupabaseClient } from '@quickcut/ui';
import { AppProviders } from './src/app/AppProviders';
import { RootNavigator } from './src/app/RootNavigator';

export interface StaffAppProps {
  onBack?: () => void;
}

export default function StaffApp({ onBack }: StaffAppProps) {
  configurePersistentAppSupabaseClient('quickcut-staff');
  return (
    <AppProviders>
      <RootNavigator onBack={onBack} />
    </AppProviders>
  );
}
