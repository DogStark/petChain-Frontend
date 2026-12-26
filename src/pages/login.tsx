import { useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import Image from 'next/image';
import { useAuth } from '../contexts/AuthContext';
import TwoFactorVerify from '../components/Settings/TwoFactorVerify';
import { TouchInput, TouchButton } from '../components/TouchUI';
import { isSafeRedirectPath } from '../utils/validation';
import { GetServerSideProps } from 'next';

export const dynamic = 'force-dynamic';

/**
 * Normalize a post-authentication redirect target to a same-origin
 * application path. Returns null when the value is not a safe target.
 *
 * Rejects external URLs, protocol-relative URLs, backslash/encoded bypass
 * payloads, and javascript:/data: schemes. Preserves safe deep links
 * (path + query + hash) after normalization.
 */
export function normalizeRedirectTarget(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;

  let value = raw.trim();
  if (!value) return null;

  // Decode percent-encoded payloads (possibly multiple layers) so that
  // encoded open-redirect attempts are evaluated on their real value.
  for (let i = 0; i < 3; i++) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(value);
    } catch {
      return null;
    }
    if (decoded === value) break;
    value = decoded;
  }

  value = value.trim();
  if (!value) return null;

  // Reject control characters and whitespace that can smuggle schemes.
  if (/[\u0000-\u001f\u007f\s]/.test(value)) return null;

  // Reject backslashes (browsers treat them as slashes in some contexts).
  if (value.includes('\\')) return null;

  // Must be an absolute application path.
  if (!value.startsWith('/')) return null;

  // Reject protocol-relative URLs (//evil.com) and their variants.
  if (value.startsWith('//')) return null;

  // Reject any scheme-like prefix (javascript:, data:, http:, etc.).
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null;

  // Resolve against a fixed origin to normalize dot segments and confirm
  // the result stays same-origin.
  let resolved: URL;
  try {
    resolved = new URL(value, 'https://app.local');
  } catch {
    return null;
  }
  if (resolved.origin !== 'https://app.local') return null;

  const normalized = `${resolved.pathname}${resolved.search}${resolved.hash}`;
  if (!normalized.startsWith('/') || normalized.startsWith('//')) return null;

  return normalized;
}

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show2FA, setShow2FA] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const { login, loginWith2FA, recoverWith2FA } = useAuth();
  const router = useRouter();

  // Surface the reason when the session ended unexpectedly (e.g. the token
  // refresh failed and the API layer redirected here). Derived during render
  // so no effect is needed to sync the query string into state.
  const queryError = Array.isArray(router.query.error) ? router.query.error[0] : router.query.error;
  const displayError =
    error || (queryError === 'session_expired' ? 'Your session has expired. Please sign in again.' : '');

  const getRedirectTarget = () => {
    const next = router.query.next;
    const candidate = Array.isArray(next) ? next[0] : next;
    const normalized = normalizeRedirectTarget(candidate);
    if (normalized && isSafeRedirectPath(normalized)) return normalized;
    return '/dashboard';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Prevent double-submit
    if (isLoading) return;
    setIsLoading(true);
    setError('');

    try {
      await login(email, password);
      router.push(getRedirectTarget());
    } catch (err) {
      if (err instanceof Error && err.message === '2FA_REQUIRED') {
        setShow2FA(true);
      } else {
        setError('Invalid email or password. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handle2FAVerify = async (token: string) => {
    await loginWith2FA(email, password, token);
    router.push(getRedirectTarget());
  };

  const handle2FARecover = async (backupCode: string) => {
    await recoverWith2FA(email, password, backupCode);
    router.push(getRedirectTarget());
  };

  if (show2FA) {
    return (
      <main id="main-content" className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4">
        <TwoFactorVerify
          email={email}
          password={password}
          onVerify={handle2FAVerify}
          onRecover={handle2FARecover}
          onCancel={() => setShow2FA(false)}
        />
      </main>
    );
  }

  return (
    <main id="main-content" className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-50 px-4 py-12">
      <div className="w-full max-w-sm space-y-8">
        {/* Logo */}
        <div className="flex flex-col items-center gap-3">
          <Image
            src="/PETCHAIN.jpeg"
            alt="PetChain"
            width={64}
            height={64}
            className="rounded-2xl shadow-md"
          />
          <h1 className="text-2xl font-bold text-gray-900">Sign in to PetChain</h1>
          <p className="text-sm text-gray-700">
            No account?{' '}
            <Link href="/register" className="font-semibold text-blue-700 hover:text-blue-800 underline">
              Create one
            </Link>
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-5"
        >
          <TouchInput
            label="Email address"
            fieldType="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
            autoFocus
          />

          <TouchInput
            label="Password"
            fieldType="password"
            showPasswordToggle
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
          />

          {displayError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 flex items-start gap-2"
            >
              <svg className="w-4 h-4 mt-0.5 shrink-0" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2a10 10 0 100 20A10 10 0 0012 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
              </svg>
              {displayError}
            </div>
          )}

          <div className="flex justify-end">
            <Link
              href="/forgot-password"
              className="text-sm text-blue-700 hover:text-blue-800 font-medium min-h-[44px] flex items-center underline"
            >
              Forgot password?
            </Link>
          </div>

          <TouchButton type="submit" fullWidth loading={isLoading} haptic="medium" size="lg">
            Sign in
          </TouchButton>
        </form>
      </div>
    </main>
  );
}

export const getServerSideProps: GetServerSideProps = async () => {
  return {
    props: {},
  };
};
