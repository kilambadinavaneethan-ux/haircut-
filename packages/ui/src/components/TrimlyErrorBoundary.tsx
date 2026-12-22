import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from './AppText';
import { Button } from './Button';
import { lightTheme } from '../theme/tokens';

export interface TrimlyErrorBoundaryProps {
  appName: string;
  children: React.ReactNode;
  onReportError?: (error: Error, componentStack?: string) => void;
}

interface TrimlyErrorBoundaryState {
  hasError: boolean;
}

export class TrimlyErrorBoundary extends React.Component<
  TrimlyErrorBoundaryProps,
  TrimlyErrorBoundaryState
> {
  state: TrimlyErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): TrimlyErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    try {
      this.props.onReportError?.(error, info.componentStack ?? undefined);
    } catch {
      // Never allow error reporting to crash recovery UI
    }
  }

  handleRecover = (): void => {
    this.setState({ hasError: false });
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <AppText variant="title" weight="800" align="center" color="ink">
            Something went wrong
          </AppText>
          <AppText variant="body" color="secondary" align="center" style={styles.subtitle}>
            {this.props.appName} encountered an unexpected issue. Your data is safe. Tap below to
            continue.
          </AppText>
          <Button label="Try Again" variant="primary" onPress={this.handleRecover} />
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
    backgroundColor: lightTheme.colors.background
  },
  subtitle: {
    maxWidth: 320
  }
});
