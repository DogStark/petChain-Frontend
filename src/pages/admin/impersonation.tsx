import axios from 'axios';
import Head from 'next/head';
import React, { useState } from 'react';

import { getImpersonationState, impersonationNavigation, startImpersonation } from '@/lib/impersonation';

/** Support tool: start viewing the app as a specific user (#1645). */
export default function AdminImpersonationPage() {
  const [user, setUser] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!user.trim()) {
      setError('Enter a user ID or email.');
      return;
    }
    setSubmitting(true);
    try {
      await startImpersonation(user.trim(), reason.trim() || undefined);
      impersonationNavigation.go('/dashboard');
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? (err.response?.data as { message?: string } | undefined)?.message
        : err instanceof Error
          ? err.message
          : undefined;
      setError(message || 'Could not start the impersonation session.');
    } finally {
      setSubmitting(false);
    }
  };

  const active = typeof window !== 'undefined' ? getImpersonationState() : null;

  return (
    <>
      <Head>
        <title>Impersonate user — PetChain Admin</title>
      </Head>
      <main className="mx-auto max-w-lg p-6">
        <h1 className="text-2xl font-bold">Impersonate a user</h1>
        <p className="mt-2 text-sm text-gray-600">
          View PetChain as a user to reproduce a reported issue without their credentials. Sessions end
          automatically after 30 minutes, and everything you do is logged under your admin account. Super-admins can
          impersonate admins; regular admins cannot.
        </p>

        {active ? (
          <p role="status" className="mt-6 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            You are already impersonating {active.targetUser.email}. End that session from the banner first.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4" aria-label="Start impersonation">
            <label className="block text-sm">
              <span className="font-medium">User ID or email</span>
              <input
                value={user}
                onChange={(e) => setUser(e.target.value)}
                className="mt-1 w-full rounded border px-3 py-2"
                autoComplete="off"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">Reason (support ticket, etc.)</span>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
                className="mt-1 w-full rounded border px-3 py-2"
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {submitting ? 'Starting…' : 'Start impersonation'}
            </button>
          </form>
        )}
      </main>
    </>
  );
}
