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

export interface OwnerMobileAppProps {
  onBack?: () => void;
}

export default function OwnerMobileApp({ onBack }: OwnerMobileAppProps) {
  if (getTrimlyEnvValidation().valid) {
    configurePersistentAppSupabaseClient(getStorageNamespace('owner'));
  }
  return (
    <TrimlyErrorBoundary
      appName="Trimly Partner"
      onReportError={(err, stack) => reportTrimlyAppError('owner', 'app_root', err, { stack })}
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
