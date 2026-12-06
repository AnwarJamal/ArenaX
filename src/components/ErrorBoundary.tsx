import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ArenaX ErrorBoundary caught:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-background text-on-background flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-lg bg-surface-container border-2 border-error shadow-[6px_6px_0_0] shadow-magenta p-6 flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-6 h-6 text-error shrink-0" aria-hidden="true" />
              <h1 className="font-headline text-headline-md text-on-surface">
                ArenaX Workspace Error
              </h1>
            </div>
            <p className="font-body text-body-md text-on-surface-variant break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="self-start inline-flex items-center gap-2 px-4 py-2 rounded bg-volt text-on-volt border-2 border-on-volt font-label text-label-md cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
