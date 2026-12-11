import React from 'react';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';

export interface ErrorBoundaryProps {
  children: React.ReactNode;
  sectionLabel?: string;
  onReturnHome?: () => void;
  resetKey?: string | number;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'An unexpected error occurred while rendering this section.';
    return {
      hasError: true,
      errorMessage: message,
    };
  }

  componentDidCatch(error: unknown, errorInfo: React.ErrorInfo): void {
    console.error('[ErrorBoundary]', this.props.sectionLabel || 'App', error, errorInfo);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  private handleTryAgain = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleReturnHome = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onReturnHome) {
      this.props.onReturnHome();
    } else if (typeof window !== 'undefined') {
      window.location.assign('/');
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const label = this.props.sectionLabel || 'This page';

    return (
      <div
        role="alert"
        style={{
          maxWidth: 600,
          margin: '48px auto',
          padding: '0 16px',
        }}
      >
        <div
          className="card"
          style={{
            padding: '28px 26px',
            borderLeft: '3px solid var(--gold)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginBottom: 10,
              color: 'var(--gold)',
            }}
          >
            <AlertTriangle size={18} />
            <span className="eyebrow" style={{ color: 'var(--gold)' }}>
              {this.props.sectionLabel ? `${this.props.sectionLabel} · Recovery` : 'Recovery'}
            </span>
          </div>

          <h2 style={{ fontSize: 26, margin: '0 0 10px' }}>
            {label} ran into an unexpected interruption
          </h2>

          <p style={{ fontSize: 15, lineHeight: 1.65, color: 'var(--muted)', marginBottom: 16 }}>
            Your study progress, notes, and highlights remain safely stored on this device. You can
            retry this view or return to the home page.
          </p>

          {this.state.errorMessage && (
            <p
              className="mono"
              style={{
                fontSize: 12,
                color: 'var(--muted)',
                background: 'var(--surface-elevated)',
                padding: '10px 12px',
                borderRadius: 8,
                marginBottom: 20,
                wordBreak: 'break-word',
              }}
            >
              {this.state.errorMessage}
            </p>
          )}

          <div className="chip-row">
            <button type="button" className="btn" onClick={this.handleTryAgain}>
              <RotateCcw size={15} /> Try Again
            </button>
            <button type="button" className="btn secondary" onClick={this.handleReturnHome}>
              <Home size={15} /> Return Home
            </button>
          </div>
        </div>
      </div>
    );
  }
}
