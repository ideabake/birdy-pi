/**
 * ErrorBoundary
 *
 * Catches render errors below it and shows a plain fallback instead of a blank page.
 * `onReset` (optional) adds a second button, e.g. "Back to Today", alongside Reload.
 * Give it a `key` that changes with the page so moving to another page clears the error.
 */

import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary]', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    const { onReset, resetLabel = 'Back to Today' } = this.props;

    return (
      <div role="alert" className="min-h-[50vh] flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-4">
          <h1 className="text-xl font-semibold text-ink">Something went wrong on this page</h1>
          <p className="text-sm text-ink-2">
            The rest of Birdy is fine. Reloading usually fixes it; if it keeps happening, the
            details are in the browser console.
          </p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-accent text-on-accent hover:bg-accent-strong text-sm font-medium"
            >
              Reload
            </button>
            {onReset && (
              <button
                type="button"
                onClick={() => { this.setState({ error: null }); onReset(); }}
                className="px-4 py-2 rounded-lg border border-line text-ink text-sm font-medium"
              >
                {resetLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
