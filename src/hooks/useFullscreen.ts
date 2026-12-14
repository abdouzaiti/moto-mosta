import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  webkitFullscreenEnabled?: boolean;
}

interface WebkitElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

export function useFullscreen() {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const doc = document as WebkitDocument;
    const syncFs = () => {
      const active = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
      setIsFullscreen(active);
      // Prompt Three.js & responsive HUD to resize cleanly when browser bars collapse/expand
      window.setTimeout(() => window.dispatchEvent(new Event('resize')), 80);
    };

    const standalone =
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    syncFs();

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsStandalone(true);
      setDeferredPrompt(null);
    };

    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const canNativeFullscreen = useCallback((): boolean => {
    const el = document.documentElement as WebkitElement;
    return typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function';
  }, []);

  const enterFullscreen = useCallback(async (): Promise<'entered' | 'ios_guide' | 'unsupported'> => {
    if (isStandalone) return 'entered';

    const el = document.documentElement as WebkitElement;
    try {
      if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen({ navigationUI: 'hide' });
        // Attempt landscape lock on mobile phones when supported (ignored safely if unsupported)
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (type: string) => Promise<void>;
        };
        if (window.innerWidth < 960 && typeof orientation?.lock === 'function') {
          orientation.lock('landscape').catch(() => {});
        }
        return 'entered';
      }
      if (typeof el.webkitRequestFullscreen === 'function') {
        await el.webkitRequestFullscreen();
        return 'entered';
      }
    } catch {
      // Fall through to iOS / standalone guidance if browser blocked or unsupported
    }

    return isIOS ? 'ios_guide' : 'unsupported';
  }, [isIOS, isStandalone]);

  const exitFullscreen = useCallback(async () => {
    const doc = document as WebkitDocument;
    try {
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        await document.exitFullscreen();
      } else if (doc.webkitFullscreenElement && typeof doc.webkitExitFullscreen === 'function') {
        await doc.webkitExitFullscreen();
      }
      const orientation = screen.orientation as ScreenOrientation & { unlock?: () => void };
      if (typeof orientation?.unlock === 'function') {
        orientation.unlock();
      }
    } catch {
      // Ignore safely
    }
  }, []);

  const toggleFullscreen = useCallback(async (): Promise<'entered' | 'exited' | 'ios_guide' | 'unsupported'> => {
    if (isFullscreen) {
      await exitFullscreen();
      return 'exited';
    }
    return enterFullscreen();
  }, [isFullscreen, enterFullscreen, exitFullscreen]);

  const installApp = useCallback(async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsStandalone(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  return {
    isFullscreen,
    isStandalone,
    isIOS,
    canNativeFullscreen: canNativeFullscreen(),
    isInstallable: Boolean(deferredPrompt),
    enterFullscreen,
    exitFullscreen,
    toggleFullscreen,
    installApp,
  };
}
