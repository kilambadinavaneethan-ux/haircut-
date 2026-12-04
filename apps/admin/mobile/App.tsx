import React from 'react';
import { AppProviders } from './src/app/AppProviders';
import { RootNavigator } from './src/app/RootNavigator';

interface AdminMobileAppProps {
  onBack?: () => void;
}

export default function AdminMobileApp({ onBack }: AdminMobileAppProps) {
  return (
    <AppProviders>
      <RootNavigator onBack={onBack} />
    </AppProviders>
  );
}
