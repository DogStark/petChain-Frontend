// OAuth helpers for web and installed PWA contexts (Android Chrome / iOS Safari).
// System browsers handle redirects differently when the app runs in standalone
// mode, so redirect URIs and error handling are normalized here.

export type OAuthProvider = 'google' | 'apple';

export type OAuthContext = 'web' | 'standalone';

export type OAuthErrorCode =
  | 'cancelled'
  | 'popup_blocked'
  | 'redirect_failed'
  | 'provider_error'
  | 'unknown';

export class OAuthError extends Error {
  code: OAuthErrorCode;
  provider: OAuthProvider;

  constructor(code: OAuthErrorCode, provider: OAuthProvider, message?: string) {
    super(message ?? `OAuth failed (${provider}): ${code}`);
    this.name = 'OAuthError';
    this.code = code;
    this.provider = provider;
  }
}

/** Detect whether the app is running as an installed PWA (standalone display mode). */
export function getOAuthContext(): OAuthContext {
  if (typeof window === 'undefined') return 'web';
  const standaloneMedia =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  // iOS Safari exposes navigator.standalone when launched from the home screen.
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standaloneMedia || iosStandalone ? 'standalone' : 'web';
}

/**
 * Build the redirect URI for a provider, accounting for the current context.
 * Both the web and standalone PWA redirect URIs must be registered with the
 * OAuth provider (Google Cloud Console / Apple Developer).
 */
export function getOAuthRedirectUri(provider: OAuthProvider): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const context = getOAuthContext();
  const path = provider === 'apple' ? '/auth/apple/callback' : '/auth/google/callback';
  const params = new URLSearchParams({ context });
  return `${origin}${path}?${params.toString()}`;
}

/**
 * Start an OAuth flow. In standalone PWA contexts we use a full-page redirect
 * (system browser) instead of a popup, since popups are unreliable or blocked
 * inside installed PWAs on Android Chrome and iOS Safari.
 */
export function startOAuth(provider: OAuthProvider, authorizeUrl: string): void {
  const context = getOAuthContext();
  const url = new URL(authorizeUrl);
  url.searchParams.set('redirect_uri', getOAuthRedirectUri(provider));

  if (context === 'standalone') {
    // Full-page redirect handled by the system browser.
    window.location.assign(url.toString());
    return;
  }

  const popup = window.open(url.toString(), '_blank', 'noopener,noreferrer');
  if (!popup) {
    throw new OAuthError('popup_blocked', provider);
  }
}

/** Normalize provider/redirect errors into a consistent OAuthError. */
export function normalizeOAuthError(
  provider: OAuthProvider,
  error: unknown
): OAuthError {
  if (error instanceof OAuthError) return error;

  const raw =
    typeof error === 'string'
      ? error
      : error && typeof error === 'object' && 'error' in error
        ? String((error as { error: unknown }).error)
        : '';

  const lower = raw.toLowerCase();
  if (lower.includes('access_denied') || lower.includes('cancel')) {
    return new OAuthError('cancelled', provider, 'Sign-in was cancelled.');
  }
  if (lower.includes('popup')) {
    return new OAuthError('popup_blocked', provider, 'Popup was blocked. Please try again.');
  }
  if (lower.includes('redirect')) {
    return new OAuthError('redirect_failed', provider, 'Redirect failed. Please try again.');
  }
  if (raw) {
    return new OAuthError('provider_error', provider, raw);
  }
  return new OAuthError('unknown', provider);
}
