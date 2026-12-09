import React from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
  isPermissionError: boolean;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '', isPermissionError: false };
  }

  static getDerivedStateFromError(error: Error): State {
    const msg = error?.message || 'An unexpected error occurred.';
    const isPerm =
      msg.includes('Missing or insufficient permissions') ||
      msg.includes('PERMISSION_DENIED') ||
      msg.includes('operationType');
    return { hasError: true, errorMessage: msg, isPermissionError: isPerm };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let parsedPath = '';
    try {
      const obj = JSON.parse(this.state.errorMessage);
      if (obj?.path) parsedPath = `${obj.operationType?.toUpperCase?.() || 'ACCESS'} on ${obj.path}`;
    } catch {
      // plain error string
    }

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-lg p-8">
          <div className="flex items-center gap-3 mb-4 text-red-700">
            <ShieldAlert className="w-6 h-6 shrink-0" />
            <h1 className="text-lg font-semibold text-slate-950">
              {this.state.isPermissionError
                ? 'Access Restricted by Security Rules'
                : 'Application Error'}
            </h1>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">
            {this.state.isPermissionError
              ? 'Your current role does not have permission to perform this database operation, or a Row Level Security policy rejected the request.'
              : 'Something interrupted the current view. You can safely reload the workspace to continue.'}
          </p>
          {parsedPath && (
            <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-xs font-mono text-slate-700 mb-5 break-all">
              {parsedPath}
            </div>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-md transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Reload Workspace
          </button>
        </div>
      </div>
    );
  }
}
