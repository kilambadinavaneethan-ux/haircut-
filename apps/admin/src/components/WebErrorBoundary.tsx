import React from 'react';

interface WebErrorBoundaryProps {
  appName: string;
  children: React.ReactNode;
}

interface WebErrorBoundaryState {
  hasError: boolean;
}

export class WebErrorBoundary extends React.Component<
  WebErrorBoundaryProps,
  WebErrorBoundaryState
> {
  state: WebErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): WebErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Log diagnostics without exposing sensitive stack traces to end users
    console.error(`[${this.props.appName}] Render error:`, error.message, info.componentStack);
  }

  private handleRetry = () => {
    this.setState({ hasError: false });
  };

  private handleReload = () => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <main
          role="alert"
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            backgroundColor: '#FAF7F2',
            color: '#1C1713',
            fontFamily:
              "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 440,
              backgroundColor: '#FFFFFF',
              border: '1px solid #E2D6C5',
              borderRadius: 16,
              padding: '32px 24px',
              textAlign: 'center',
              boxShadow: '0 10px 25px rgba(59, 33, 24, 0.08)'
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 14,
                backgroundColor: '#3B2118',
                border: '1px solid #E4BA68',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 16
              }}
            >
              <img
                src="/trimly-logo-transparent.png"
                alt="Trimmly"
                style={{ width: 38, height: 38, objectFit: 'contain' }}
              />
            </div>
            <h1 style={{ fontSize: 22, fontWeight: 800, marginBottom: 8, color: '#3B2118' }}>
              Something went wrong
            </h1>
            <p
              style={{
                fontSize: 14,
                lineHeight: 1.5,
                color: '#55483D',
                marginBottom: 24
              }}
            >
              {this.props.appName} encountered an unexpected issue. Your saved data is safe. You
              can retry or reload the page.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={this.handleRetry}
                style={{
                  padding: '10px 18px',
                  borderRadius: 8,
                  backgroundColor: '#3B2118',
                  color: '#FFFFFF',
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: 'none'
                }}
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                style={{
                  padding: '10px 18px',
                  borderRadius: 8,
                  backgroundColor: '#F3ECE2',
                  color: '#3B2118',
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: '1px solid #E2D6C5'
                }}
              >
                Reload Page
              </button>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
