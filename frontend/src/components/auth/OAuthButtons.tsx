'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type OAuthProvider = 'google' | 'apple';

type OAuthError = {
  provider: OAuthProvider;
  code: 'cancelled' | 'failed';
  message: string;
};

const isStandalonePWA = (): boolean => {
  if (typeof window === 'undefined') return false;
  const navigatorWithStandalone = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    navigatorWithStandalone.standalone === true
  );
};

const getRedirectUri = (): string => {
  const origin = window.location.origin;
  // Register both web and standalone PWA redirect URIs in the OAuth provider
  // dashboards. The callback route handles both contexts.
  return `${origin}/auth/callback`;
};

const isCancelledError = (error: unknown): boolean => {
  if (!error) return false;
  const message = typeof error === 'string' ? error : (error as { message?: string }).message ?? '';
  const code = (error as { code?: string }).code ?? '';
  return (
    code === 'access_denied' ||
    code === 'user_cancelled' ||
    /cancel|denied|closed/i.test(message)
  );
};

export default function OAuthButtons() {
  const [loadingProvider, setLoadingProvider] = useState<OAuthProvider | null>(null);
  const [error, setError] = useState<OAuthError | null>(null);

  const handleOAuth = async (provider: OAuthProvider) => {
    setError(null);
    setLoadingProvider(provider);

    try {
      const supabase = createClient();
      const redirectTo = getRedirectUri();

      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
          // Skip the browser redirect check inside installed PWAs where the
          // system browser handles the OAuth flow and returns to the app.
          skipBrowserRedirect: false,
          queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
        },
      });

      if (oauthError) {
        throw oauthError;
      }
    } catch (err) {
      const cancelled = isCancelledError(err);
      setError({
        provider,
        code: cancelled ? 'cancelled' : 'failed',
        message: cancelled
          ? `${provider === 'google' ? 'Google' : 'Apple'} sign-in was cancelled.`
          : `${provider === 'google' ? 'Google' : 'Apple'} sign-in failed. Please try again.`,
      });
    } finally {
      setLoadingProvider(null);
    }
  };

  const standalone = isStandalonePWA();

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => handleOAuth('google')}
        disabled={loadingProvider !== null}
        aria-busy={loadingProvider === 'google'}
        className="flex items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
      >
        {loadingProvider === 'google' ? 'Signing in…' : 'Continue with Google'}
      </button>

      <button
        type="button"
        onClick={() => handleOAuth('apple')}
        disabled={loadingProvider !== null}
        aria-busy={loadingProvider === 'apple'}
        className="flex items-center justify-center gap-2 rounded-md border border-gray-300 bg-black px-4 py-2 text-sm font-medium text-white hover:bg-gray-900 disabled:opacity-50"
      >
        {loadingProvider === 'apple' ? 'Signing in…' : 'Continue with Apple'}
      </button>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error.message}
        </p>
      )}

      {standalone && (
        <p className="text-xs text-gray-500">
          Sign-in opens in your system browser and returns to the app.
        </p>
      )}
    </div>
  );
}
