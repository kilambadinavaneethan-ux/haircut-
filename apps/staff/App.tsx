import React from 'react';
import {
  configurePersistentAppSupabaseClient,
  reportTrimlyAppError,
  TrimlyErrorBoundary
} from '@quickcut/ui';
import { AppProviders } from './src/app/AppProviders';
import { RootNavigator } from './src/app/RootNavigator';

export interface StaffAppProps {
  onBack?: () => void;
}

export default function StaffApp({ onBack }: StaffAppProps) {
  configurePersistentAppSupabaseClient('quickcut-staff');
  return (
    <TrimlyErrorBoundary
      appName="Trimly Staff"
      onReportError={(err, stack) => reportTrimlyAppError('staff', 'app_root', err, { stack })}
    >
      <AppProviders>
        <RootNavigator onBack={onBack} />
      </AppProviders>
    </TrimlyErrorBoundary>
  );
}
