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
}

const DISMISS_STORAGE_KEY = 'eshragh_pwa_banner_dismissed_until';
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let initialized = false;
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

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    updateState({ canPromptInstall: true });
  });

  window.addEventListener('appinstalled', () => {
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
      window.location.reload();
    });

    window.addEventListener('load', () => {
      void navigator.serviceWorker
        .register(`/sw.js?build=${encodeURIComponent(__APP_BUILD_ID__)}`, {
          scope: '/',
        })
        .then((reg) => {
          updateState({ isSwReady: true });
          reg.addEventListener('updatefound', () => {
            const nextWorker = reg.installing;
            if (!nextWorker) return;
            nextWorker.addEventListener('statechange', () => {
              if (nextWorker.state === 'installed' && navigator.serviceWorker.controller) {
                nextWorker.postMessage({ type: 'SKIP_WAITING' });
              }
            });
          });

          const checkForUpdate = () => {
            if (document.visibilityState !== 'visible') return;
            void reg.update().catch((error: unknown) => {
              console.error('PWA update check failed.', error);
            });
          };
          window.addEventListener('focus', checkForUpdate);
          document.addEventListener('visibilitychange', checkForUpdate);
          window.setInterval(checkForUpdate, 15 * 60 * 1000);
        })
        .catch((error: unknown) => {
          console.error('PWA service worker registration failed.', error);
        });
    });
  }
}

export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  try {
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      deferredPrompt = null;
      updateState({ canPromptInstall: false, isInstalled: true });
      return 'accepted';
    }
    return 'dismissed';
  } catch {
    return 'unavailable';
  }
}
