import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppText, Button, Card, ThemeProvider, useTheme } from '@quickcut/ui';
import { AnimationProvider } from '../components/animations';
import { SmartNavigationProvider } from '../components/navigation';
import { customerDarkTheme, customerLightTheme } from '../theme/customerTheme';

interface AppProvidersProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

function ErrorFallback({ message, onReset }: { message: string | null; onReset: () => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.errorContainer, { backgroundColor: theme.colors.background }]}>
      <Card style={styles.errorCard}>
        <AppText variant="heading" weight="800" align="center">
          Something went wrong
        </AppText>
        <AppText variant="caption" color="secondary" align="center">
          {message || 'Trimmly hit an unexpected error.'}
        </AppText>
        <Button label="Try Again" variant="primary" onPress={onReset} />
      </Card>
    </View>
  );
}

class CustomerErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : 'Unexpected application error';
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: unknown) {
    console.error('[Trimmly Customer] Uncaught UI error:', error);
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: null });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return <ErrorFallback message={this.state.errorMessage} onReset={this.handleReset} />;
  }
}

export function AppProviders({ children }: AppProvidersProps) {
  return (
    <SafeAreaProvider>
      <ThemeProvider
        defaultPreference="system"
        customLightTheme={customerLightTheme}
        customDarkTheme={customerDarkTheme}
        storageNamespace="trimly-customer-display"
        forceEnglish
      >
        <CustomerErrorBoundary>
          <AnimationProvider>
            <SmartNavigationProvider>{children}</SmartNavigationProvider>
          </AnimationProvider>
        </CustomerErrorBoundary>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    padding: 24
  },
  errorCard: {
    gap: 12,
    alignItems: 'center'
  }
});
