import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'Ocurrió un error inesperado en la aplicación.';
    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && parsed.error) {
        readable = `Error de sincronización en la nube (${parsed.operationType ?? 'operación'} en ${
          parsed.path ?? 'Firestore'
        }): ${parsed.error}`;
      }
    } catch {
      // Keep plain error message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-[#080C12] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#0B111B] border border-red-500/40 rounded-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h1 className="text-base font-semibold text-slate-100">
                  Interrupción temporal en GeoVigía Los Bronces
                </h1>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Se detectó un problema temporal al consultar los datos satelitales o renderizar la vista actual.
                </p>
              </div>
            </div>
            <p className="text-xs font-mono text-red-300 bg-[#080C12] border border-slate-800 rounded-sm p-3 break-words">
              {this.state.message}
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-xs font-medium bg-cyan-600 hover:bg-cyan-500 text-white rounded-md inline-flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Recargar aplicación
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
