'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type CookieCategory = 'necessary' | 'analytics' | 'marketing';

export interface CookieConsentChoices {
  necessary: true;
  analytics: boolean;
  marketing: boolean;
}

export interface CookieConsentRecord {
  timestamp: string;
  choices: CookieConsentChoices;
}

interface CookieConsentContextValue {
  consent: CookieConsentRecord | null;
  hasConsent: boolean;
  isBannerOpen: boolean;
  openBanner: () => void;
  closeBanner: () => void;
  acceptAll: () => void;
  rejectAll: () => void;
  saveChoices: (choices: Partial<Pick<CookieConsentChoices, 'analytics' | 'marketing'>>) => void;
}

const STORAGE_KEY = 'cookie-consent';
const CONSENT_VERSION = 1;

const CookieConsentContext = createContext<CookieConsentContextValue | undefined>(undefined);

function readStoredConsent(): CookieConsentRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.choices) return null;
    if (parsed.version !== CONSENT_VERSION) return null;
    return {
      timestamp: typeof parsed.timestamp === 'string' ? parsed.timestamp : new Date().toISOString(),
      choices: {
        necessary: true,
        analytics: Boolean(parsed.choices.analytics),
        marketing: Boolean(parsed.choices.marketing),
      },
    };
  } catch {
    return null;
  }
}

function persistConsent(record: CookieConsentRecord): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: CONSENT_VERSION, ...record }),
    );
  } catch {
    // Storage may be unavailable (private mode, quota); consent still applies in-memory.
  }
}

function applyConsentToRuntime(choices: CookieConsentChoices): void {
  if (typeof window === 'undefined') return;
  // Expose the current consent so analytics/marketing integrations can gate on it.
  (window as unknown as { __cookieConsent?: CookieConsentChoices }).__cookieConsent = choices;
  window.dispatchEvent(
    new CustomEvent('cookie-consent-change', { detail: choices }),
  );
}

export function CookieConsentProvider({ children }: { children: React.ReactNode }) {
  const [consent, setConsent] = useState<CookieConsentRecord | null>(null);
  const [isBannerOpen, setIsBannerOpen] = useState(false);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    const stored = readStoredConsent();
    if (stored) {
      setConsent(stored);
      applyConsentToRuntime(stored.choices);
    } else {
      setIsBannerOpen(true);
    }
    setInitialized(true);
  }, []);

  const commit = useCallback((choices: CookieConsentChoices) => {
    const record: CookieConsentRecord = {
      timestamp: new Date().toISOString(),
      choices,
    };
    persistConsent(record);
    applyConsentToRuntime(choices);
    setConsent(record);
    setIsBannerOpen(false);
  }, []);

  const acceptAll = useCallback(() => {
    commit({ necessary: true, analytics: true, marketing: true });
  }, [commit]);

  const rejectAll = useCallback(() => {
    commit({ necessary: true, analytics: false, marketing: false });
  }, [commit]);

  const saveChoices = useCallback(
    (choices: Partial<Pick<CookieConsentChoices, 'analytics' | 'marketing'>>) => {
      commit({
        necessary: true,
        analytics: Boolean(choices.analytics),
        marketing: Boolean(choices.marketing),
      });
    },
    [commit],
  );

  const openBanner = useCallback(() => setIsBannerOpen(true), []);
  const closeBanner = useCallback(() => setIsBannerOpen(false), []);

  const value = useMemo<CookieConsentContextValue>(
    () => ({
      consent,
      hasConsent: consent !== null,
      isBannerOpen: initialized && isBannerOpen,
      openBanner,
      closeBanner,
      acceptAll,
      rejectAll,
      saveChoices,
    }),
    [consent, initialized, isBannerOpen, openBanner, closeBanner, acceptAll, rejectAll, saveChoices],
  );

  return (
    <CookieConsentContext.Provider value={value}>{children}</CookieConsentContext.Provider>
  );
}

export function useCookieConsent(): CookieConsentContextValue {
  const ctx = useContext(CookieConsentContext);
  if (!ctx) {
    throw new Error('useCookieConsent must be used within a CookieConsentProvider');
  }
  return ctx;
}

export default CookieConsentContext;
