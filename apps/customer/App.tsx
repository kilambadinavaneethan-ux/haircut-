import React from 'react';
import { getTrimlyEnvValidation } from '@quickcut/shared';
import {
  EnvironmentGuard,
  reportTrimlyAppError,
  TrimlyErrorBoundary,
  TrimlyPopupProvider
} from '@quickcut/ui';
import { ensureCustomerSupabaseStorage } from './src/services/supabaseStorage';
import { AppProviders } from './src/app/AppProviders';
import { RootNavigator } from './src/app/RootNavigator';

export interface CustomerAppProps {
  onBack?: () => void;
}

export default function CustomerApp({ onBack }: CustomerAppProps) {
  if (getTrimlyEnvValidation().valid) {
    ensureCustomerSupabaseStorage();
  }
  return (
    <TrimlyErrorBoundary
      appName="Trimly"
      onReportError={(err, stack) => reportTrimlyAppError('customer', 'app_root', err, { stack })}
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
