import React from 'react';
import {
  configurePersistentAppSupabaseClient,
  reportTrimlyAppError,
  TrimlyErrorBoundary
} from '@quickcut/ui';
import { AppProviders } from './src/app/AppProviders';
import { RootNavigator } from './src/app/RootNavigator';

interface AdminMobileAppProps {
  onBack?: () => void;
}

export default function AdminMobileApp({ onBack }: AdminMobileAppProps) {
  configurePersistentAppSupabaseClient('quickcut-admin');
  return (
    <TrimlyErrorBoundary
      appName="Trimly Admin"
      onReportError={(err, stack) => reportTrimlyAppError('admin', 'app_root', err, { stack })}
    >
      <AppProviders>
        <RootNavigator onBack={onBack} />
      </AppProviders>
    </TrimlyErrorBoundary>
  );
}
