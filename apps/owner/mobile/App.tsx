import React from 'react';
import { AppProviders } from './src/app/AppProviders';
import { RootNavigator } from './src/app/RootNavigator';

export interface OwnerMobileAppProps {
  onBack?: () => void;
}

export default function OwnerMobileApp({ onBack }: OwnerMobileAppProps) {
  return (
    <AppProviders>
      <RootNavigator onBack={onBack} />
    </AppProviders>
  );
}
