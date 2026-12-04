import React from 'react';
import { AppProviders } from './src/app/AppProviders';
import { RootNavigator } from './src/app/RootNavigator';

export interface StaffAppProps {
  onBack?: () => void;
}

export default function StaffApp({ onBack }: StaffAppProps) {
  return (
    <AppProviders>
      <RootNavigator onBack={onBack} />
    </AppProviders>
  );
}
