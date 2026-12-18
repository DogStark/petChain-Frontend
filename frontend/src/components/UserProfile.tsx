'use client';

import { useState } from 'react';

interface UserProfileProps {
  userId: string;
  displayName: string;
  avatarUrl?: string;
  bio?: string;
  isBlocked?: boolean;
  onBlock?: (userId: string) => Promise<void> | void;
  onUnblock?: (userId: string) => Promise<void> | void;
}

interface AbuseReportPayload {
  reportedUserId: string;
  reason: string;
  description: string;
  screenshot?: File | null;
}

const REPORT_REASONS = [
  'Harassment or bullying',
  'Spam or scam',
  'Inappropriate content',
  'Impersonation',
  'Animal abuse or neglect',
  'Other',
];

export default function UserProfile({
  userId,
  displayName,
  avatarUrl,
  bio,
  isBlocked = false,
  onBlock,
  onUnblock,
}: UserProfileProps) {
  const [blocked, setBlocked] = useState(isBlocked);
  const [blockPending, setBlockPending] = useState(false);
  const [showReportForm, setShowReportForm] = useState(false);
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [reportPending, setReportPending] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSubmitted, setReportSubmitted] = useState(false);

  async function handleToggleBlock() {
    setBlockPending(true);
    try {
      if (blocked) {
        await onUnblock?.(userId);
        setBlocked(false);
      } else {
        await onBlock?.(userId);
        setBlocked(true);
      }
    } finally {
      setBlockPending(false);
    }
  }

  async function handleSubmitReport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReportError(null);

    if (!reason) {
      setReportError('Please select a reason.');
      return;
    }
    if (!description.trim()) {
      setReportError('Please describe the issue.');
      return;
    }

    setReportPending(true);
    try {
      const payload: AbuseReportPayload = {
        reportedUserId: userId,
        reason,
        description: description.trim(),
        screenshot,
      };

      const formData = new FormData();
      formData.append('reportedUserId', payload.reportedUserId);
      formData.append('reason', payload.reason);
      formData.append('description', payload.description);
      if (payload.screenshot) {
        formData.append('screenshot', payload.screenshot);
      }

      const response = await fetch('/api/abuse-reports', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        throw new Error('Failed to submit report');
      }

      setReportSubmitted(true);
      setShowReportForm(false);
      setReason('');
      setDescription('');
      setScreenshot(null);
    } catch {
      setReportError('Could not send your report. Please try again.');
    } finally {
      setReportPending(false);
    }
  }

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
      <div className="flex items-start gap-4">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={displayName}
            className="h-16 w-16 rounded-full object-cover"
          />
        ) : (
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gray-100 text-xl font-semibold text-gray-500">
            {displayName.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-gray-900">{displayName}</h2>
          {bio && <p className="mt-1 text-sm text-gray-600">{bio}</p>}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleToggleBlock}
          disabled={blockPending}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            blocked
              ? 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
              : 'border border-red-300 bg-white text-red-700 hover:bg-red-50'
          } disabled:opacity-50`}
        >
          {blockPending ? 'Updating…' : blocked ? 'Unblock user' : 'Block user'}
        </button>
        <button
          type="button"
          onClick={() => {
            setShowReportForm((prev) => !prev);
            setReportSubmitted(false);
          }}
          className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          {showReportForm ? 'Cancel report' : 'Report abuse'}
        </button>
      </div>

      {blocked && (
        <p className="mt-3 text-sm text-gray-600">
          You have blocked this user. They cannot view or interact with your pets or records.
        </p>
      )}

      {reportSubmitted && (
        <div
          role="status"
          className="mt-4 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800"
        >
          Thank you. Your report has been received and sent to our moderation team.
        </div>
      )}

      {showReportForm && (
        <form onSubmit={handleSubmitReport} className="mt-4 space-y-3 border-t border-gray-200 pt-4">
          <div>
            <label htmlFor="report-reason" className="block text-sm font-medium text-gray-700">
              Reason
            </label>
            <select
              id="report-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select a reason…</option>
              {REPORT_REASONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="report-description" className="block text-sm font-medium text-gray-700">
              Description
            </label>
            <textarea
              id="report-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
              placeholder="Describe what happened…"
            />
          </div>

          <div>
            <label htmlFor="report-screenshot" className="block text-sm font-medium text-gray-700">
              Screenshot (optional)
            </label>
            <input
              id="report-screenshot"
              type="file"
              accept="image/*"
              onChange={(e) => setScreenshot(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-sm text-gray-600"
            />
          </div>

          {reportError && (
            <p role="alert" className="text-sm text-red-600">
              {reportError}
            </p>
          )}

          <button
            type="submit"
            disabled={reportPending}
            className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          >
            {reportPending ? 'Sending…' : 'Submit report'}
          </button>
        </form>
      )}
    </section>
  );
}
