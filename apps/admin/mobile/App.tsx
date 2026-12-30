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

interface AdminMobileAppProps {
  onBack?: () => void;
}

export default function AdminMobileApp({ onBack }: AdminMobileAppProps) {
  if (getTrimlyEnvValidation().valid) {
    configurePersistentAppSupabaseClient(getStorageNamespace('admin'));
  }
  return (
    <TrimlyErrorBoundary
      appName="Trimmly Admin"
      onReportError={(err, stack) => reportTrimlyAppError('admin', 'app_root', err, { stack })}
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
