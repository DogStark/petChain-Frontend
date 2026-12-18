import React, { useState } from 'react';

interface SharedPetInteractionProps {
  petId: string;
  petName: string;
  ownerId: string;
  ownerName: string;
  onBlock?: (userId: string) => Promise<void> | void;
  onReport?: (payload: AbuseReportPayload) => Promise<void> | void;
}

export interface AbuseReportPayload {
  reportedUserId: string;
  petId: string;
  reason: string;
  description: string;
  screenshot?: File | null;
}

const REPORT_REASONS = [
  'Harassment',
  'Spam',
  'Misuse of shared pet',
  'Inappropriate content',
  'Impersonation',
  'Other',
];

export default function SharedPetInteraction({
  petId,
  petName,
  ownerId,
  ownerName,
  onBlock,
  onReport,
}: SharedPetInteractionProps) {
  const [showReportForm, setShowReportForm] = useState(false);
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleBlock = async () => {
    setError(null);
    try {
      await onBlock?.(ownerId);
      setBlocked(true);
      setConfirmation(`${ownerName} has been blocked.`);
    } catch (err) {
      setError('Unable to block this user. Please try again.');
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!reason) {
      setError('Please select a reason for the report.');
      return;
    }
    if (!description.trim()) {
      setError('Please provide a description of the issue.');
      return;
    }
    setSubmitting(true);
    try {
      await onReport?.({
        reportedUserId: ownerId,
        petId,
        reason,
        description: description.trim(),
        screenshot,
      });
      setShowReportForm(false);
      setReason('');
      setDescription('');
      setScreenshot(null);
      setConfirmation('Your report has been received and sent to the admin queue.');
    } catch (err) {
      setError('Unable to submit report. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (blocked) {
    return (
      <div className="shared-pet-interaction shared-pet-interaction--blocked">
        <p>You have blocked {ownerName}. You can no longer view or interact with their pets or records.</p>
      </div>
    );
  }

  return (
    <div className="shared-pet-interaction">
      <div className="shared-pet-interaction__header">
        <h2>{petName}</h2>
        <p>Shared by {ownerName}</p>
      </div>

      {confirmation && (
        <div className="shared-pet-interaction__confirmation" role="status">
          {confirmation}
        </div>
      )}

      {error && (
        <div className="shared-pet-interaction__error" role="alert">
          {error}
        </div>
      )}

      <div className="shared-pet-interaction__actions">
        <button type="button" onClick={handleBlock}>
          Block {ownerName}
        </button>
        <button type="button" onClick={() => setShowReportForm((v) => !v)}>
          Report abuse
        </button>
      </div>

      {showReportForm && (
        <form className="abuse-report-form" onSubmit={handleSubmitReport}>
          <h3>Report abuse</h3>
          <label>
            Reason
            <select value={reason} onChange={(e) => setReason(e.target.value)} required>
              <option value="">Select a reason</option>
              {REPORT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <label>
            Description
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              required
            />
          </label>
          <label>
            Screenshot (optional)
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setScreenshot(e.target.files?.[0] ?? null)}
            />
          </label>
          <div className="abuse-report-form__actions">
            <button type="submit" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit report'}
            </button>
            <button type="button" onClick={() => setShowReportForm(false)} disabled={submitting}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
