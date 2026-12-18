'use client';

import { useEffect, useState } from 'react';

export type ConsentCategory = 'necessary' | 'analytics' | 'marketing';

export interface ConsentRecord {
  timestamp: string;
  choices: Record<ConsentCategory, boolean>;
}

const CONSENT_STORAGE_KEY = 'cookie-consent';

const DEFAULT_CHOICES: Record<ConsentCategory, boolean> = {
  necessary: true,
  analytics: false,
  marketing: false,
};

function readConsent(): ConsentRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConsentRecord;
    if (!parsed || typeof parsed !== 'object' || !parsed.choices) return null;
    return parsed;
  } catch {
    return null;
  }
}

function applyConsent(choices: Record<ConsentCategory, boolean>) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('cookie-consent-change', { detail: choices })
  );
}

function saveConsent(choices: Record<ConsentCategory, boolean>): ConsentRecord {
  const record: ConsentRecord = {
    timestamp: new Date().toISOString(),
    choices: { ...choices, necessary: true },
  };
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Storage may be unavailable (private mode); consent still applies for this session.
  }
  applyConsent(record.choices);
  return record;
}

export default function Footer() {
  const [consent, setConsent] = useState<ConsentRecord | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [draft, setDraft] = useState<Record<ConsentCategory, boolean>>(DEFAULT_CHOICES);

  useEffect(() => {
    const stored = readConsent();
    setConsent(stored);
    if (stored) {
      setDraft(stored.choices);
      applyConsent(stored.choices);
    } else {
      setShowBanner(true);
    }
  }, []);

  const handleAcceptAll = () => {
    const record = saveConsent({ necessary: true, analytics: true, marketing: true });
    setConsent(record);
    setDraft(record.choices);
    setShowBanner(false);
    setShowSettings(false);
  };

  const handleRejectAll = () => {
    const record = saveConsent({ necessary: true, analytics: false, marketing: false });
    setConsent(record);
    setDraft(record.choices);
    setShowBanner(false);
    setShowSettings(false);
  };

  const handleSaveCustom = () => {
    const record = saveConsent({ ...draft, necessary: true });
    setConsent(record);
    setDraft(record.choices);
    setShowBanner(false);
    setShowSettings(false);
  };

  const openSettings = () => {
    setDraft(consent ? consent.choices : DEFAULT_CHOICES);
    setShowSettings(true);
    setShowBanner(true);
  };

  const toggleCategory = (category: ConsentCategory) => {
    if (category === 'necessary') return;
    setDraft((prev) => ({ ...prev, [category]: !prev[category] }));
  };

  return (
    <>
      <footer className="border-t border-gray-200 bg-white px-4 py-6 text-sm text-gray-600">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 sm:flex-row">
          <span>&copy; {new Date().getFullYear()} All rights reserved.</span>
          <button
            type="button"
            onClick={openSettings}
            className="text-blue-600 underline hover:text-blue-800"
          >
            Privacy Settings
          </button>
        </div>
      </footer>

      {showBanner && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Cookie consent"
          className="fixed inset-x-0 bottom-0 z-50 border-t border-gray-300 bg-white p-4 shadow-lg"
        >
          <div className="mx-auto max-w-6xl">
            <p className="mb-3 text-sm text-gray-700">
              We use cookies and local storage to improve your experience. You can accept all,
              reject optional cookies, or customize your preferences.
            </p>

            {showSettings && (
              <div className="mb-3 space-y-2">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked disabled />
                  <span>Strictly Necessary (always active)</span>
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={draft.analytics}
                    onChange={() => toggleCategory('analytics')}
                  />
                  <span>Analytics</span>
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={draft.marketing}
                    onChange={() => toggleCategory('marketing')}
                  />
                  <span>Marketing</span>
                </label>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleAcceptAll}
                className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Accept All
              </button>
              <button
                type="button"
                onClick={handleRejectAll}
                className="rounded border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Reject All
              </button>
              {showSettings ? (
                <button
                  type="button"
                  onClick={handleSaveCustom}
                  className="rounded border border-blue-600 px-4 py-2 text-sm font-medium text-blue-600 hover:bg-blue-50"
                >
                  Save Preferences
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="rounded border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Customize
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
