export type CookieConsentCategory = 'necessary' | 'analytics' | 'marketing';

export interface CookieConsentChoices {
  necessary: true;
  analytics: boolean;
  marketing: boolean;
}

export interface CookieConsentRecord {
  timestamp: string;
  choices: CookieConsentChoices;
  version: number;
}

export const COOKIE_CONSENT_STORAGE_KEY = 'cookie-consent';
export const COOKIE_CONSENT_VERSION = 1;

export const DEFAULT_COOKIE_CONSENT_CHOICES: CookieConsentChoices = {
  necessary: true,
  analytics: false,
  marketing: false,
};

export const ACCEPT_ALL_COOKIE_CONSENT_CHOICES: CookieConsentChoices = {
  necessary: true,
  analytics: true,
  marketing: true,
};

export const REJECT_ALL_COOKIE_CONSENT_CHOICES: CookieConsentChoices = {
  necessary: true,
  analytics: false,
  marketing: false,
};

const isBrowser = (): boolean => typeof window !== 'undefined';

function normalizeChoices(input: Partial<CookieConsentChoices> | null | undefined): CookieConsentChoices {
  return {
    necessary: true,
    analytics: Boolean(input?.analytics),
    marketing: Boolean(input?.marketing),
  };
}

export function getStoredCookieConsent(): CookieConsentRecord | null {
  if (!isBrowser()) return null;

  try {
    const raw = window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<CookieConsentRecord>;
    if (!parsed || typeof parsed !== 'object' || !parsed.choices) return null;

    return {
      timestamp: typeof parsed.timestamp === 'string' ? parsed.timestamp : new Date().toISOString(),
      choices: normalizeChoices(parsed.choices),
      version: typeof parsed.version === 'number' ? parsed.version : COOKIE_CONSENT_VERSION,
    };
  } catch {
    return null;
  }
}

export function hasCookieConsent(): boolean {
  return getStoredCookieConsent() !== null;
}

export function saveCookieConsent(
  choices: Partial<CookieConsentChoices>,
): CookieConsentRecord {
  const record: CookieConsentRecord = {
    timestamp: new Date().toISOString(),
    choices: normalizeChoices(choices),
    version: COOKIE_CONSENT_VERSION,
  };

  if (isBrowser()) {
    try {
      window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(record));
    } catch {
      // Storage may be unavailable (private mode, quota); consent still applies for this session.
    }
    window.dispatchEvent(new CustomEvent('cookie-consent-changed', { detail: record }));
  }

  return record;
}

export function acceptAllCookieConsent(): CookieConsentRecord {
  return saveCookieConsent(ACCEPT_ALL_COOKIE_CONSENT_CHOICES);
}

export function rejectAllCookieConsent(): CookieConsentRecord {
  return saveCookieConsent(REJECT_ALL_COOKIE_CONSENT_CHOICES);
}

export function hasAnalyticsConsent(): boolean {
  return getStoredCookieConsent()?.choices.analytics === true;
}

export function hasMarketingConsent(): boolean {
  return getStoredCookieConsent()?.choices.marketing === true;
}

export function clearCookieConsent(): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(COOKIE_CONSENT_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
  window.dispatchEvent(new CustomEvent('cookie-consent-changed', { detail: null }));
}
