import { reportDiagnosticEvent } from './diagnostics';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export interface PwaInstallState {
  canPromptInstall: boolean;
  isStandalone: boolean;
  isInstalled: boolean;
  isIos: boolean;
  isSwReady: boolean;
  currentVersion: string;
  serverVersion: string | null;
  versionStatus: 'checking' | 'current' | 'update-available' | 'error';
}

const DISMISS_STORAGE_KEY = 'eshragh_pwa_banner_dismissed_until';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let initialized = false;
let versionCheckPromise: Promise<void> | null = null;
let currentState: PwaInstallState = computeInitialState();
const listeners = new Set<() => void>();

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mq = window.matchMedia?.('(display-mode: standalone)')?.matches;
  const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return Boolean(mq || iosStandalone);
}

function detectIos(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  const isIphoneIpad = /iPhone|iPad|iPod/i.test(ua);
  const isIpadOs =
    window.navigator.platform === 'MacIntel' &&
    typeof window.navigator.maxTouchPoints === 'number' &&
    window.navigator.maxTouchPoints > 1;
  return isIphoneIpad || isIpadOs;
}

function computeInitialState(): PwaInstallState {
  const standalone = detectStandalone();
  return {
    canPromptInstall: false,
    isStandalone: standalone,
    isInstalled: standalone,
    isIos: detectIos(),
    isSwReady: false,
    currentVersion:
      typeof __APP_VERSION__ === 'undefined' ? 'development' : __APP_VERSION__,
    serverVersion: null,
    versionStatus: 'checking',
  };
}

function emit(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  }
}

function updateState(patch: Partial<PwaInstallState>): void {
  currentState = { ...currentState, ...patch };
  emit();
}

export function getPwaState(): PwaInstallState {
  return currentState;
}

export function subscribePwaState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function checkForServerBuild(): Promise<void> {
  if (versionCheckPromise) return versionCheckPromise;
  reportDiagnosticEvent('pwa.version.check.started', {
    route: '/api/app-version',
  });

  const check = (async () => {
    let httpStatus: number | undefined;
    try {
      const response = await fetch('/api/app-version', {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
      httpStatus = response.status;
      if (!response.ok) throw new Error('Version endpoint request failed.');
      const result = (await response.json()) as {
        version?: unknown;
        buildId?: unknown;
      };
      if (
        typeof result.version !== 'string' ||
        !/^mb_\d{3}\.\d{2}\.\d+$/.test(result.version) ||
        typeof result.buildId !== 'string' ||
        !/^[A-Za-z0-9._-]{1,128}$/.test(result.buildId)
      ) {
        throw new Error('Version endpoint response is invalid.');
      }

      updateState({
        serverVersion: result.version,
        versionStatus:
          result.version ===
          (typeof __APP_VERSION__ === 'undefined'
            ? 'development'
            : __APP_VERSION__)
            ? 'current'
            : 'update-available',
      });
      reportDiagnosticEvent('pwa.version.check.succeeded', {
        route: '/api/app-version',
        httpStatus,
      });
    } catch (error) {
      updateState({ serverVersion: null, versionStatus: 'error' });
      reportDiagnosticEvent('pwa.version.check.failed', {
        route: '/api/app-version',
        httpStatus,
        errorName: error instanceof Error ? error.name : 'VersionCheckError',
      });
    }
  })();

  versionCheckPromise = check.finally(() => {
    versionCheckPromise = null;
  });
  return versionCheckPromise;
}

export function isPwaBannerDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const until = Number(raw);
    return Number.isFinite(until) && Date.now() < until;
  } catch {
    return false;
  }
}

export function dismissPwaBanner(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now() + DISMISS_COOLDOWN_MS));
  } catch {
    // ignore storage errors
  }
}

export function initPwaSupport(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  updateState({
    isStandalone: detectStandalone(),
    isInstalled: detectStandalone(),
    isIos: detectIos(),
  });
  void checkForServerBuild();

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    updateState({ canPromptInstall: true });
  });

  window.addEventListener('appinstalled', () => {
    reportDiagnosticEvent('pwa.installed');
    deferredPrompt = null;
    updateState({
      canPromptInstall: false,
      isInstalled: true,
      isStandalone: true,
    });
  });

  const displayMq = window.matchMedia?.('(display-mode: standalone)');
  if (displayMq?.addEventListener) {
    displayMq.addEventListener('change', (e) => {
      if (e.matches) {
        updateState({ isStandalone: true, isInstalled: true, canPromptInstall: false });
      }
    });
  }

  // Register Service Worker
  if ('serviceWorker' in navigator) {
    let hasControlledPage = Boolean(navigator.serviceWorker.controller);
    let isReloadingForUpdate = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hasControlledPage) {
        hasControlledPage = true;
        return;
      }
      if (isReloadingForUpdate) return;
      isReloadingForUpdate = true;
      reportDiagnosticEvent('pwa.sw.controller_changed');
      window.location.reload();
    });

    window.addEventListener('load', () => {
      void checkForServerBuild().then(() => {
        reportDiagnosticEvent('pwa.sw.register.started');
        void navigator.serviceWorker
          .register(
            `/sw.js?build=${encodeURIComponent(
              typeof __APP_BUILD_ID__ === 'undefined'
                ? 'development'
                : __APP_BUILD_ID__
            )}`,
            {
            scope: '/',
          })
          .then((reg) => {
            reportDiagnosticEvent('pwa.sw.register.succeeded');
            updateState({ isSwReady: true });
            reg.addEventListener('updatefound', () => {
              reportDiagnosticEvent('pwa.update.found');
              const nextWorker = reg.installing;
              if (!nextWorker) return;
              nextWorker.addEventListener('statechange', () => {
                if (
                  nextWorker.state === 'installed' &&
                  navigator.serviceWorker.controller
                ) {
                  nextWorker.postMessage({ type: 'SKIP_WAITING' });
                }
              });
            });

            const checkForUpdate = () => {
              if (document.visibilityState !== 'visible') return;
              void checkForServerBuild();
              reportDiagnosticEvent('pwa.update.check.started');
              void reg
                .update()
                .then(() => reportDiagnosticEvent('pwa.update.check.succeeded'))
                .catch((error: unknown) => {
                  console.error('PWA update check failed.', error);
                  reportDiagnosticEvent('pwa.update.check.failed', {
                    errorName: error instanceof Error ? error.name : 'UpdateError',
                  });
                });
            };
            window.addEventListener('focus', checkForUpdate);
            document.addEventListener('visibilitychange', checkForUpdate);
            window.setInterval(checkForUpdate, 15 * 60 * 1000);
          })
          .catch((error: unknown) => {
            console.error('PWA service worker registration failed.', error);
            reportDiagnosticEvent('pwa.sw.register.failed', {
              errorName: error instanceof Error ? error.name : 'ServiceWorkerError',
            });
          });
      });
    });
  } else {
    reportDiagnosticEvent('pwa.sw.unsupported');
  }
}

export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) {
    reportDiagnosticEvent('pwa.install_prompt.unavailable');
    return 'unavailable';
  }
  reportDiagnosticEvent('pwa.install_prompt.started');
  try {
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      deferredPrompt = null;
      updateState({ canPromptInstall: false, isInstalled: true });
      reportDiagnosticEvent('pwa.install_prompt.accepted');
      return 'accepted';
    }
    reportDiagnosticEvent('pwa.install_prompt.dismissed');
    return 'dismissed';
  } catch (error) {
    reportDiagnosticEvent('pwa.install_prompt.failed', {
      errorName: error instanceof Error ? error.name : 'InstallPromptError',
    });
    return 'unavailable';
  }
}
