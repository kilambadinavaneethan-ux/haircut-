import React from 'react';
import {
  configurePersistentAppSupabaseClient,
  reportTrimlyAppError,
  TrimlyErrorBoundary
} from '@quickcut/ui';
import { AppProviders } from './src/app/AppProviders';
import { RootNavigator } from './src/app/RootNavigator';

export interface OwnerMobileAppProps {
  onBack?: () => void;
}

export default function OwnerMobileApp({ onBack }: OwnerMobileAppProps) {
  configurePersistentAppSupabaseClient('quickcut-owner');
  return (
    <TrimlyErrorBoundary
      appName="Trimly Partner"
      onReportError={(err, stack) => reportTrimlyAppError('owner', 'app_root', err, { stack })}
    >
      <AppProviders>
        <RootNavigator onBack={onBack} />
      </AppProviders>
    </TrimlyErrorBoundary>
  );
}
