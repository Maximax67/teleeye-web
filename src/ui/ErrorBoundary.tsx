import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from './Button';

interface State {
  error: Error | null;
}

/** Last line of defence: a render error shows a way out instead of a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled UI error', error, info.componentStack);
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="bg-canvas text-ink grid h-full place-items-center p-6">
        <div className="flex max-w-md flex-col items-center gap-3 text-center">
          <span className="bg-danger/12 text-danger grid size-14 place-items-center rounded-full">
            <AlertTriangle size={28} />
          </span>
          <h1 className="text-xl font-semibold">Something broke</h1>
          <p className="text-ink-muted text-sm">
            The page hit an unexpected error. Your messages are safe on the server; reloading
            usually fixes this.
          </p>
          <pre className="bg-subtle text-ink-muted max-h-32 w-full overflow-auto rounded-lg p-2 text-left text-xs whitespace-pre-wrap">
            {error.message}
          </pre>
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => window.location.reload()}>
              Reload
            </Button>
            <Button onClick={() => this.setState({ error: null })}>Try to continue</Button>
          </div>
        </div>
      </div>
    );
  }
}
