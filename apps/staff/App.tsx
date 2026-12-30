import React from 'react';
import { getStorageNamespace, getTrimlyEnvValidation } from '@quickcut/shared';
import {
  configurePersistentAppSupabaseClient,
  EnvironmentGuard,
  reportTrimlyAppError,
  TrimlyErrorBoundary,
  TrimlyPopupProvider
} from '@quickcut/ui';
import { AppProviders } from './src/app/AppProviders';
import { RootNavigator } from './src/app/RootNavigator';

export interface StaffAppProps {
  onBack?: () => void;
}

export default function StaffApp({ onBack }: StaffAppProps) {
  if (getTrimlyEnvValidation().valid) {
    configurePersistentAppSupabaseClient(getStorageNamespace('staff'));
  }
  return (
    <TrimlyErrorBoundary
      appName="Trimmly Staff"
      onReportError={(err, stack) => reportTrimlyAppError('staff', 'app_root', err, { stack })}
    >
      <EnvironmentGuard>
        <AppProviders>
          <TrimlyPopupProvider>
            <RootNavigator onBack={onBack} />
          </TrimlyPopupProvider>
        </AppProviders>
      </EnvironmentGuard>
    </TrimlyErrorBoundary>
  );
}
