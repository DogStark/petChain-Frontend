import { useCallback, useEffect, useState } from 'react';

const VISIT_COUNT_KEY = 'pwa_visit_count';
const DISMISSED_UNTIL_KEY = 'pwa_prompt_dismissed_until';
const INSTALLED_KEY = 'pwa_installed';
const DISMISS_DURATION_MS = 7 * 24 * 60 * 60 * 1000;
const PROMPT_AFTER_VISITS = 2;

export type PWAInstallPlatform = 'chrome-android' | 'safari-ios' | 'desktop-chrome' | 'unknown';

export interface PWAInstallInstructions {
  platform: PWAInstallPlatform;
  title: string;
  steps: string[];
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function readNumber(key: string): number {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeValue(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage failures (private mode, quota, etc.)
  }
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaMatch = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return mediaMatch || iosStandalone;
}

function detectPlatform(): PWAInstallPlatform {
  if (typeof navigator === 'undefined') return 'unknown';
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Mac') && 'ontouchend' in document);
  const isAndroid = /Android/.test(ua);
  const isChrome = /Chrome|CriOS/.test(ua) && !/Edg|OPR/.test(ua);
  const isSafari = /Safari/.test(ua) && !/Chrome|CriOS|Android/.test(ua);

  if (isIOS && isSafari) return 'safari-ios';
  if (isAndroid && isChrome) return 'chrome-android';
  if (isChrome && !isAndroid) return 'desktop-chrome';
  return 'unknown';
}

function getInstructions(platform: PWAInstallPlatform): PWAInstallInstructions {
  switch (platform) {
    case 'chrome-android':
      return {
        platform,
        title: 'Install on Android (Chrome)',
        steps: [
          'Tap the three-dot menu in the top-right corner.',
          'Select "Add to Home screen" or "Install app".',
          'Confirm to add the shortcut to your home screen.',
        ],
      };
    case 'safari-ios':
      return {
        platform,
        title: 'Install on iPhone/iPad (Safari)',
        steps: [
          'Tap the Share button at the bottom of the screen.',
          'Scroll down and tap "Add to Home Screen".',
          'Tap "Add" to confirm.',
        ],
      };
    case 'desktop-chrome':
      return {
        platform,
        title: 'Install on Desktop (Chrome)',
        steps: [
          'Click the install icon in the address bar, or open the three-dot menu.',
          'Select "Install app" or "Add to Home screen".',
          'Confirm to install the app.',
        ],
      };
    default:
      return {
        platform,
        title: 'Add to Home Screen',
        steps: [
          'Open your browser menu.',
          'Look for "Add to Home screen" or "Install app".',
          'Follow the prompts to add the shortcut.',
        ],
      };
  }
}

export interface UsePWAInstallResult {
  canPrompt: boolean;
  isInstalled: boolean;
  platform: PWAInstallPlatform;
  instructions: PWAInstallInstructions;
  promptInstall: () => Promise<void>;
  dismissPrompt: () => void;
}

export function usePWAInstall(): UsePWAInstallResult {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => isStandalone());
  const [visitCount, setVisitCount] = useState<number>(0);
  const [dismissedUntil, setDismissedUntil] = useState<number>(0);
  const [platform] = useState<PWAInstallPlatform>(() => detectPlatform());

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const installed = isStandalone() || window.localStorage.getItem(INSTALLED_KEY) === 'true';
    setIsInstalled(installed);

    const previousVisits = readNumber(VISIT_COUNT_KEY);
    const nextVisits = previousVisits + 1;
    writeValue(VISIT_COUNT_KEY, String(nextVisits));
    setVisitCount(nextVisits);

    setDismissedUntil(readNumber(DISMISSED_UNTIL_KEY));
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      writeValue(INSTALLED_KEY, 'true');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
        writeValue(INSTALLED_KEY, 'true');
      }
    } finally {
      setDeferredPrompt(null);
    }
  }, [deferredPrompt]);

  const dismissPrompt = useCallback(() => {
    const until = Date.now() + DISMISS_DURATION_MS;
    writeValue(DISMISSED_UNTIL_KEY, String(until));
    setDismissedUntil(until);
  }, []);

  const isDismissed = dismissedUntil > Date.now();
  const canPrompt = !isInstalled && visitCount >= PROMPT_AFTER_VISITS && !isDismissed;

  return {
    canPrompt,
    isInstalled,
    platform,
    instructions: getInstructions(platform),
    promptInstall,
    dismissPrompt,
  };
}

export default usePWAInstall;
