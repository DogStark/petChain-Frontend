'use client';

import { useState } from 'react';

export interface AbuseReportPayload {
  reportedUserId: string;
  reason: string;
  description: string;
  screenshot?: File | null;
}

interface AbuseReportFormProps {
  reportedUserId: string;
  reportedUserName?: string;
  onSubmitted?: () => void;
  onCancel?: () => void;
}

const REPORT_REASONS = [
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'spam', label: 'Spam or scam' },
  { value: 'impersonation', label: 'Impersonation' },
  { value: 'inappropriate_content', label: 'Inappropriate content' },
  { value: 'animal_abuse', label: 'Animal abuse or neglect' },
  { value: 'other', label: 'Other' },
];

export default function AbuseReportForm({
  reportedUserId,
  reportedUserName,
  onSubmitted,
  onCancel,
}: AbuseReportFormProps) {
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!reason) {
      setError('Please select a reason for the report.');
      return;
    }
    if (!description.trim()) {
      setError('Please describe the issue.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('reportedUserId', reportedUserId);
      formData.append('reason', reason);
      formData.append('description', description.trim());
      if (screenshot) {
        formData.append('screenshot', screenshot);
      }

      const res = await fetch('/api/abuse-reports', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || 'Failed to submit report.');
      }

      setSubmitted(true);
      onSubmitted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">
        <p className="font-medium">Report received</p>
        <p className="mt-1">
          Thank you. Your report has been sent to our moderation team and will be reviewed.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <h3 className="text-base font-semibold text-gray-900">
          Report {reportedUserName ? reportedUserName : 'user'}
        </h3>
        <p className="mt-1 text-sm text-gray-600">
          Reports are confidential and reviewed by our admin team.
        </p>
      </div>

      <div>
        <label htmlFor="abuse-reason" className="block text-sm font-medium text-gray-700">
          Reason
        </label>
        <select
          id="abuse-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          required
        >
          <option value="">Select a reason</option>
          {REPORT_REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="abuse-description" className="block text-sm font-medium text-gray-700">
          Description
        </label>
        <textarea
          id="abuse-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={4}
          className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          placeholder="Describe what happened..."
          required
        />
      </div>

      <div>
        <label htmlFor="abuse-screenshot" className="block text-sm font-medium text-gray-700">
          Screenshot <span className="font-normal text-gray-500">(optional)</span>
        </label>
        <input
          id="abuse-screenshot"
          type="file"
          accept="image/*"
          onChange={(e) => setScreenshot(e.target.files?.[0] ?? null)}
          className="mt-1 block w-full text-sm text-gray-700 file:mr-3 file:rounded-md file:border-0 file:bg-gray-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-gray-700 hover:file:bg-gray-200"
        />
      </div>

      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}

      <div className="flex items-center justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            disabled={submitting}
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
          disabled={submitting}
        >
          {submitting ? 'Submitting...' : 'Submit report'}
        </button>
      </div>
    </form>
  );
}
