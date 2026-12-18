'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

export type ConsentCategory = 'necessary' | 'analytics' | 'marketing';

export interface ConsentChoices {
  necessary: true;
  analytics: boolean;
  marketing: boolean;
}

export interface ConsentRecord {
  timestamp: string;
  choices: ConsentChoices;
  version: number;
}

export const CONSENT_STORAGE_KEY = 'cookie-consent';
const CONSENT_VERSION = 1;

const DEFAULT_CHOICES: ConsentChoices = {
  necessary: true,
  analytics: false,
  marketing: false,
};

export function getStoredConsent(): ConsentRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConsentRecord;
    if (!parsed || parsed.version !== CONSENT_VERSION || !parsed.choices) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function hasConsent(category: Exclude<ConsentCategory, 'necessary'>): boolean {
  const record = getStoredConsent();
  return Boolean(record?.choices?.[category]);
}

function persistConsent(choices: ConsentChoices): ConsentRecord {
  const record: ConsentRecord = {
    timestamp: new Date().toISOString(),
    choices: { ...choices, necessary: true },
    version: CONSENT_VERSION,
  };
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Storage may be unavailable (private mode); consent still applies for this session.
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cookie-consent-updated', { detail: record }));
  }
  return record;
}

interface CategoryRowProps {
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
}

function CategoryRow({ title, description, checked, disabled, onChange }: CategoryRowProps) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <div>
        <p className="text-sm font-medium text-gray-900">{title}</p>
        <p className="text-xs text-gray-600">{description}</p>
      </div>
      <input
        type="checkbox"
        className="mt-1 h-4 w-4 accent-blue-600"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.checked)}
        aria-label={title}
      />
    </div>
  );
}

export default function CookieConsentBanner() {
  const [visible, setVisible] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [choices, setChoices] = useState<ConsentChoices>(DEFAULT_CHOICES);

  useEffect(() => {
    const stored = getStoredConsent();
    if (!stored) {
      setVisible(true);
    } else {
      setChoices(stored.choices);
    }
  }, []);

  const apply = (next: ConsentChoices) => {
    persistConsent(next);
    setChoices(next);
    setVisible(false);
    setCustomizing(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Cookie consent"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-gray-200 bg-white p-4 shadow-lg sm:p-6"
    >
      <div className="mx-auto max-w-4xl">
        <h2 className="text-base font-semibold text-gray-900">We value your privacy</h2>
        <p className="mt-1 text-sm text-gray-600">
          We use cookies and local storage to run the app and, with your permission, to analyze usage and
          personalize marketing. You can accept all, reject optional cookies, or customize your choices.
        </p>

        {customizing && (
          <div className="mt-3 divide-y divide-gray-100 rounded-md border border-gray-200 px-3">
            <CategoryRow
              title="Strictly Necessary"
              description="Required for the app to function and cannot be disabled."
              checked
              disabled
            />
            <CategoryRow
              title="Analytics"
              description="Helps us understand how the app is used."
              checked={choices.analytics}
              onChange={(checked) => setChoices((c) => ({ ...c, analytics: checked }))}
            />
            <CategoryRow
              title="Marketing"
              description="Used to deliver relevant marketing content."
              checked={choices.marketing}
              onChange={(checked) => setChoices((c) => ({ ...c, marketing: checked }))}
            />
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => apply({ necessary: true, analytics: true, marketing: true })}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Accept all
          </button>
          <button
            type="button"
            onClick={() => apply({ necessary: true, analytics: false, marketing: false })}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Reject all
          </button>
          {customizing ? (
            <button
              type="button"
              onClick={() => apply(choices)}
              className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Save choices
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCustomizing(true)}
              className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Customize
            </button>
          )}
          <Link
            href="/privacy-settings"
            className="ml-auto text-sm text-blue-600 underline hover:text-blue-700"
          >
            Privacy Settings
          </Link>
        </div>
      </div>
    </div>
  );
}
