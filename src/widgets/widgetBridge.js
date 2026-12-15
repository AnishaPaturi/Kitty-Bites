import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Keyboard } from '@capacitor/keyboard';
import { Network } from '@capacitor/network';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { formatDateKey } from '../lib/dateUtils.js';

export const WEB_WIDGET_MIRROR_KEY = 'kitty-bites-widget-snapshot-v1';

export const KittyWidgetsPlugin = registerPlugin('KittyWidgets');

export function isNativeApp() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function getNativePlatform() {
  try {
    return Capacitor.getPlatform();
  } catch {
    return 'web';
  }
}

/**
 * Atomically publish the current widget snapshot to native shared storage
 * (Android private encrypted/shared widget store + iOS App Group container)
 * and trigger home-screen widget timeline refreshes.
 */
export async function publishWidgetSnapshot(snapshot) {
  const json = JSON.stringify(snapshot);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(WEB_WIDGET_MIRROR_KEY, json);
    } catch {
      // Ignore storage quota issues in web mirror
    }
  }
  if (!isNativeApp()) return { ok: true, platform: 'web' };
  try {
    return await KittyWidgetsPlugin.saveSnapshot({ json });
  } catch {
    return { ok: false, platform: getNativePlatform() };
  }
}

/**
 * Clear widget snapshots and pending actions immediately on sign-out / account switch / data wipe.
 */
export async function clearWidgetSnapshot(signedOutSnapshot = null) {
  if (typeof localStorage !== 'undefined') {
    try {
      if (signedOutSnapshot) {
        localStorage.setItem(WEB_WIDGET_MIRROR_KEY, JSON.stringify(signedOutSnapshot));
      } else {
        localStorage.removeItem(WEB_WIDGET_MIRROR_KEY);
      }
    } catch {
      // ignore
    }
  }
  if (!isNativeApp()) return { ok: true, platform: 'web' };
  try {
    return await KittyWidgetsPlugin.clearSnapshot({
      json: signedOutSnapshot ? JSON.stringify(signedOutSnapshot) : ''
    });
  } catch {
    return { ok: false, platform: getNativePlatform() };
  }
}

export async function requestWidgetRefresh() {
  if (!isNativeApp()) return { ok: true, platform: 'web' };
  try {
    return await KittyWidgetsPlugin.refreshAllWidgets();
  } catch {
    return { ok: false, platform: getNativePlatform() };
  }
}

export async function consumePendingNativeDeepLink() {
  if (!isNativeApp()) return null;
  try {
    const res = await KittyWidgetsPlugin.consumePendingDeepLink();
    return res?.url || null;
  } catch {
    return null;
  }
}

/**
 * Initialize Capacitor native UI, lifecycle listeners, deep-link listeners,
 * network state listener, and local midnight rollover watcher.
 */
export function initializeNativeAppShell({ onDeepLink, onAppResume, onNetworkChange, onDateRollover }) {
  const cleanups = [];
  let lastKnownDate = formatDateKey(new Date());

  const checkRollover = () => {
    const nowStr = formatDateKey(new Date());
    if (nowStr !== lastKnownDate) {
      lastKnownDate = nowStr;
      onDateRollover?.(nowStr);
    }
  };

  // Check local midnight rollover once per minute while foregrounded
  const rolloverTimer = setInterval(checkRollover, 60_000);
  cleanups.push(() => clearInterval(rolloverTimer));

  // Web visibility fallback (also useful in PWA)
  if (typeof document !== 'undefined') {
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        checkRollover();
        onAppResume?.();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    cleanups.push(() => document.removeEventListener('visibilitychange', onVis));
  }

  if (isNativeApp()) {
    StatusBar.setBackgroundColor({ color: '#F8C8DC' }).catch(() => {});
    StatusBar.setStyle({ style: Style.Light }).catch(() => {});
    SplashScreen.hide().catch(() => {});
    Keyboard.setAccessoryBarVisible({ isVisible: true }).catch(() => {});

    // Handle cold start launch URL + pending widget tap URL
    CapApp.getLaunchUrl()
      .then((res) => {
        if (res?.url) onDeepLink?.(res.url);
      })
      .catch(() => {});

    consumePendingNativeDeepLink()
      .then((url) => {
        if (url) onDeepLink?.(url);
      })
      .catch(() => {});

    const urlSubPromise = CapApp.addListener('appUrlOpen', (event) => {
      if (event?.url) onDeepLink?.(event.url);
    });
    cleanups.push(() => {
      urlSubPromise.then((h) => h.remove()).catch(() => {});
    });

    const stateSubPromise = CapApp.addListener('appStateChange', (state) => {
      if (state?.isActive) {
        checkRollover();
        consumePendingNativeDeepLink()
          .then((url) => {
            if (url) onDeepLink?.(url);
          })
          .catch(() => {});
        onAppResume?.();
      }
    });
    cleanups.push(() => {
      stateSubPromise.then((h) => h.remove()).catch(() => {});
    });

    const netSubPromise = Network.addListener('networkStatusChange', (status) => {
      onNetworkChange?.(Boolean(status?.connected));
    });
    cleanups.push(() => {
      netSubPromise.then((h) => h.remove()).catch(() => {});
    });
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}
