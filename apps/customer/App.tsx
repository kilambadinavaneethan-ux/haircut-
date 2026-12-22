import React from 'react';
import { reportTrimlyAppError, TrimlyErrorBoundary } from '@quickcut/ui';
import { ensureCustomerSupabaseStorage } from './src/services/supabaseStorage';
import { AppProviders } from './src/app/AppProviders';
import { RootNavigator } from './src/app/RootNavigator';

export interface CustomerAppProps {
  onBack?: () => void;
}

export default function CustomerApp({ onBack }: CustomerAppProps) {
  ensureCustomerSupabaseStorage();
  return (
    <TrimlyErrorBoundary
      appName="Trimly"
      onReportError={(err, stack) => reportTrimlyAppError('customer', 'app_root', err, { stack })}
    >
      <AppProviders>
        <RootNavigator onBack={onBack} />
      </AppProviders>
    </TrimlyErrorBoundary>
  );
}
