import React, { useEffect, useState } from 'react';

const VISIT_COUNT_KEY = 'pwa_visit_count';
const DISMISSED_UNTIL_KEY = 'pwa_prompt_dismissed_until';
const INSTALLED_KEY = 'pwa_installed';
const DISMISS_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mq = window.matchMedia?.('(display-mode: standalone)').matches;
  const iosStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return Boolean(mq || iosStandalone);
}

function detectPlatform(): 'android' | 'ios' | 'desktop' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  return 'desktop';
}

function getInstructions(platform: 'android' | 'ios' | 'desktop'): string[] {
  if (platform === 'ios') {
    return [
      'Tap the Share button in Safari.',
      'Scroll down and tap "Add to Home Screen".',
      'Tap "Add" to confirm.',
    ];
  }
  if (platform === 'android') {
    return [
      'Tap the browser menu (three dots).',
      'Select "Install app" or "Add to Home screen".',
      'Confirm to add the shortcut.',
    ];
  }
  return [
    'Click the install icon in the address bar.',
    'Or open the browser menu and choose "Install".',
    'Confirm to install the app.',
  ];
}

interface PWAInstallPromptProps {
  /** When true, renders the guidance inline (e.g. inside Settings). */
  inline?: boolean;
}

const PWAInstallPrompt: React.FC<PWAInstallPromptProps> = ({ inline = false }) => {
  const [visible, setVisible] = useState(false);
  const [platform] = useState<'android' | 'ios' | 'desktop'>(detectPlatform);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (isStandalone() || localStorage.getItem(INSTALLED_KEY) === 'true') {
      setVisible(false);
      return;
    }

    const visits = Number(localStorage.getItem(VISIT_COUNT_KEY) || '0') + 1;
    localStorage.setItem(VISIT_COUNT_KEY, String(visits));

    const dismissedUntil = Number(localStorage.getItem(DISMISSED_UNTIL_KEY) || '0');
    const isDismissed = dismissedUntil > Date.now();

    if (inline) {
      setVisible(true);
    } else if (visits >= 2 && !isDismissed) {
      setVisible(true);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      localStorage.setItem(INSTALLED_KEY, 'true');
      setVisible(false);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [inline]);

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        localStorage.setItem(INSTALLED_KEY, 'true');
        setVisible(false);
      }
      setDeferredPrompt(null);
    }
  };

  const handleDismiss = () => {
    localStorage.setItem(DISMISSED_UNTIL_KEY, String(Date.now() + DISMISS_DURATION_MS));
    setVisible(false);
  };

  if (!visible) return null;

  const instructions = getInstructions(platform);

  return (
    <div
      className={inline ? 'pwa-install-prompt pwa-install-prompt--inline' : 'pwa-install-prompt'}
      role="dialog"
      aria-label="Install app"
    >
      <div className="pwa-install-prompt__content">
        <h3>Install this app</h3>
        <p>Add the app to your home screen for quick access.</p>
        <ol>
          {instructions.map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
        <div className="pwa-install-prompt__actions">
          {deferredPrompt && (
            <button type="button" onClick={handleInstall}>
              Install
            </button>
          )}
          {!inline && (
            <button type="button" onClick={handleDismiss}>
              Dismiss
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default PWAInstallPrompt;
