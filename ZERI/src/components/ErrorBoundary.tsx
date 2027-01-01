import { dt } from '@/src/lib/dt';
import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, Home, WifiOff } from 'lucide-react';
import { BrandMark } from './BrandLogo';

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  autoReloading: boolean;
}

const CHUNK_RELOAD_KEY = 'zeri_eb_chunk_reload_at';

function isChunkOrDeployError(error: Error | null | undefined): boolean {
  const msg = String(error?.message || error?.name || '');
  return (
    /ChunkLoadError/i.test(msg) ||
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /Unable to preload CSS/i.test(msg) ||
    /Loading chunk .* failed/i.test(msg)
  );
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      autoReloading: false,
    };
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, autoReloading: false };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an unhandled runtime error:', error, errorInfo);

    // Auto-recover seamlessly after a fresh deploy replaces lazy chunk hashes
    if (isChunkOrDeployError(error)) {
      try {
        const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
        if (!Number.isFinite(last) || Date.now() - last > 15_000) {
          sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
          this.setState({ autoReloading: true });
          window.location.reload();
        }
      } catch {
        // sessionStorage unavailable
      }
    }
  }

  private handleReload = () => {
    try {
      sessionStorage.removeItem(CHUNK_RELOAD_KEY);
    } catch {
      // ignore
    }
    window.location.reload();
  };

  private handleGoHome = () => {
    window.location.assign('/');
  };

  private handleOpenOffline = () => {
    window.location.assign('/offline.html');
  };

  public render() {
    if (this.state.hasError) {
      const isChunk = isChunkOrDeployError(this.state.error);
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

      return (
        <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900 flex flex-col items-center justify-center p-5 text-slate-900 dark:text-white">
          <div className="w-full max-w-md rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-7 sm:p-8 shadow-[0_20px_60px_rgba(15,23,42,0.08)] dark:shadow-none text-center space-y-6">
            <div className="flex items-center justify-center gap-2.5">
              <BrandMark className="h-8 w-8" />
              <span className="text-sm font-black tracking-tight text-slate-900 dark:text-white">
                Zëri i Qytetarëve
              </span>
            </div>

            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-800/60 text-rose-600 dark:text-rose-400">
              {isOffline ? <WifiOff className="h-7 w-7" /> : <AlertTriangle className="h-7 w-7" />}
            </div>

            <div className="space-y-2">
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                {this.state.autoReloading
                  ? dt('Po përditësohet versioni i ri...')
                  : isOffline
                    ? dt('Lidhja me internet u ndërpre')
                    : isChunk
                      ? dt('Platforma u përditësua')
                      : dt('Ndodhi një ndërprerje teknike')}
              </h1>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {this.state.autoReloading
                  ? dt('Po ringarkojmë automatikisht faqen me versionin më të fundit.')
                  : isOffline
                    ? dt('Pajisja juaj është pa rrjet. Mund të provoni ringarkimin ose të hapni Kuizin, Lojën dhe Shënimet Offline.')
                    : isChunk
                      ? dt('Është publikuar një përditësim i ri i Zërit të Qytetarëve. Klikoni Ringarko për të vazhduar pa problem.')
                      : dt('Faqja hasi në një gabim të përkohshëm. Klikoni Ringarko ose kthehuni në Ballinë.')}
              </p>
            </div>

            {import.meta.env.DEV && this.state.error?.message && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 p-3.5 text-left">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  {dt('Detajet teknike (DEV)')}
                </p>
                <p className="font-mono text-xs text-slate-700 dark:text-slate-300 break-words whitespace-pre-wrap leading-relaxed">
                  {this.state.error.message}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-900 dark:bg-blue-600 px-4 py-3 text-xs font-black text-white hover:bg-slate-800 dark:hover:bg-blue-700 transition-colors cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" />
                {dt('Ringarko')}
              </button>
              <button
                type="button"
                onClick={this.handleGoHome}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-xs font-black text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <Home className="h-4 w-4" />
                {dt('Ballina')}
              </button>
            </div>

            <button
              type="button"
              onClick={this.handleOpenOffline}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-blue-200/80 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/30 px-4 py-2.5 text-xs font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-950/50 transition-colors cursor-pointer"
            >
              <WifiOff className="h-3.5 w-3.5" />
              {dt('Hap Kuizin, Lojën & Shënimet Offline')}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
