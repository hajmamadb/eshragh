import React from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

const CHUNK_RELOAD_GUARD_KEY = 'eshragh_chunk_reload_at';

export function isChunkLoadError(error: unknown): boolean {
  const msg =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : String(error || '');
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
    msg
  );
}

export function tryAutoReloadOnChunkError(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || '0');
    const now = Date.now();
    // Allow at most one automatic reload per 30 seconds to prevent infinite loops
    if (Number.isFinite(lastReload) && now - lastReload < 30_000) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

export function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    try {
      return await importer();
    } catch (error) {
      if (isChunkLoadError(error) && tryAutoReloadOnChunkError()) {
        // Keep Suspense fallback visible while browser reloads the updated bundle
        return new Promise<{ default: T }>(() => undefined);
      }
      throw error;
    }
  });
}

interface AppErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, isChunkError: false };
  }

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    return {
      hasError: true,
      isChunkError: isChunkLoadError(error),
    };
  }

  componentDidCatch(error: Error): void {
    if (isChunkLoadError(error)) {
      tryAutoReloadOnChunkError();
    }
  }

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        dir="rtl"
        role="alert"
        className="flex min-h-dvh w-full items-center justify-center bg-brand-bg p-4"
      >
        <div className="w-full max-w-md rounded-[18px] border border-ui-border bg-brand-surface p-6 text-center shadow-lg space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="text-base font-bold text-brand-primary">
            {this.state.isChunkError
              ? 'نسخه جدید سامانه منتشر شده است'
              : 'خطای غیرمنتظره در نمایش صفحه'}
          </h1>
          <p className="text-xs leading-6 text-status-gray">
            {this.state.isChunkError
              ? 'برای دریافت فایل‌های به‌روزشده سامانه، صفحه باید یک‌بار بارگذاری مجدد شود.'
              : 'بخش نمایشی این صفحه با خطا مواجه شد. با بارگذاری مجدد مشکل برطرف می‌شود.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-primary px-5 text-xs font-bold text-white hover:opacity-95"
          >
            <RefreshCw className="h-4 w-4" />
            <span>بارگذاری مجدد صفحه</span>
          </button>
        </div>
      </div>
    );
  }
}
