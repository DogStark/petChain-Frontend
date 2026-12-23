import { UserCheck } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';

import {
  endImpersonation,
  getImpersonationState,
  IMPERSONATION_CHANGED_EVENT,
  impersonationNavigation,
  type ImpersonationState,
} from '@/lib/impersonation';

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Persistent banner shown on every page while an admin is impersonating a
 * user (#1645). Shows who is being impersonated, counts down to the automatic
 * 30-minute end, and lets the admin end the session at any time.
 */
export default function ImpersonationBanner() {
  const [state, setState] = useState<ImpersonationState | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [ending, setEnding] = useState(false);

  useEffect(() => {
    const sync = () => setState(getImpersonationState());
    sync();
    window.addEventListener(IMPERSONATION_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(IMPERSONATION_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const end = useCallback(async () => {
    setEnding(true);
    try {
      await endImpersonation();
    } finally {
      setEnding(false);
      impersonationNavigation.go('/admin/impersonation');
    }
  }, []);

  useEffect(() => {
    if (!state) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [state]);

  const remainingMs = state ? new Date(state.expiresAt).getTime() - now : 0;

  // Automatic end after 30 minutes.
  useEffect(() => {
    if (state && remainingMs <= 0 && !ending) void end();
  }, [state, remainingMs, ending, end]);

  if (!state) return null;

  const who = state.targetUser.name ? `${state.targetUser.name} (${state.targetUser.email})` : state.targetUser.email;

  return (
    <div
      role="alert"
      aria-live="polite"
      className="sticky top-0 z-[1000] flex flex-wrap items-center justify-center gap-3 bg-amber-500 px-4 py-2 text-sm font-medium text-black shadow"
    >
      <UserCheck size={16} aria-hidden="true" />
      <span>
        Impersonating <strong>{who}</strong>. Actions are logged under your admin account.
      </span>
      <span aria-label="Time remaining">Ends in {formatRemaining(remainingMs)}</span>
      <button
        type="button"
        onClick={end}
        disabled={ending}
        className="rounded bg-black px-3 py-1 text-xs font-semibold text-white disabled:opacity-60"
      >
        {ending ? 'Ending…' : 'End session'}
      </button>
    </div>
  );
}
