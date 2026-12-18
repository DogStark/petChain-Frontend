import { useEffect, useState } from 'react';

const INSTALL_PROMPT_DISMISSED_KEY = 'pwa-install-prompt-dismissed-at';
const INSTALL_PROMPT_VISIT_COUNT_KEY = 'pwa-install-prompt-visit-count';
const INSTALL_PROMPT_INSTALLED_KEY = 'pwa-install-prompt-installed';
const DISMISS_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function detectPlatform(): 'ios' | 'android' | 'desktop' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Mac') && 'ontouchend' in document);
  if (isIOS) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

function getInstallInstructions(platform: 'ios' | 'android' | 'desktop'): string[] {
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

export default function Settings() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);
  const [installed, setInstalled] = useState(false);
  const platform = detectPlatform();
  const instructions = getInstallInstructions(platform);

  useEffect(() => {
    if (isStandalone() || localStorage.getItem(INSTALL_PROMPT_INSTALLED_KEY) === 'true') {
      setInstalled(true);
      return;
    }

    const visitCount = Number(localStorage.getItem(INSTALL_PROMPT_VISIT_COUNT_KEY) || '0') + 1;
    localStorage.setItem(INSTALL_PROMPT_VISIT_COUNT_KEY, String(visitCount));

    const dismissedAt = Number(localStorage.getItem(INSTALL_PROMPT_DISMISSED_KEY) || '0');
    const canShow = visitCount >= 2 && (!dismissedAt || Date.now() - dismissedAt >= DISMISS_DURATION_MS);

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      if (canShow) setShowInstallPrompt(true);
    };

    const handleAppInstalled = () => {
      localStorage.setItem(INSTALL_PROMPT_INSTALLED_KEY, 'true');
      setInstalled(true);
      setShowInstallPrompt(false);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    if (canShow && platform !== 'desktop') {
      setShowInstallPrompt(true);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [platform]);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      localStorage.setItem(INSTALL_PROMPT_INSTALLED_KEY, 'true');
      setInstalled(true);
    }
    setDeferredPrompt(null);
    setShowInstallPrompt(false);
  };

  const handleDismiss = () => {
    localStorage.setItem(INSTALL_PROMPT_DISMISSED_KEY, String(Date.now()));
    setShowInstallPrompt(false);
  };

  return (
    <div className="settings-page">
      <h1>Settings</h1>

      <section className="settings-section">
        <h2>Add to Home Screen</h2>
        {installed ? (
          <p>The app is installed on your device.</p>
        ) : (
          <>
            <p>Install this app for quick access from your home screen.</p>
            <ol>
              {instructions.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {deferredPrompt && (
              <button type="button" onClick={handleInstall}>
                Install App
              </button>
            )}
          </>
        )}
      </section>

      {showInstallPrompt && !installed && (
        <div className="pwa-install-prompt" role="dialog" aria-label="Install app">
          <p>Install this app to your home screen for quick access.</p>
          <ol>
            {instructions.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <div className="pwa-install-prompt-actions">
            {deferredPrompt && (
              <button type="button" onClick={handleInstall}>
                Install
              </button>
            )}
            <button type="button" onClick={handleDismiss}>
              Dismiss
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
