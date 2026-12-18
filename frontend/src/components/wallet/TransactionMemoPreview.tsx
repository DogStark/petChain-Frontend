import React, { useId, useState } from 'react';

export interface TransactionMemoPreviewProps {
  /** Memo text that will be attached to the Stellar transaction. */
  memo: string;
  /** Called only after the user has explicitly confirmed a non-empty memo. */
  onConfirm: () => void;
  /** Called when the user declines or cancels. */
  onCancel?: () => void;
  /** Disables the confirm action while a backend decision is pending. */
  disabled?: boolean;
}

/**
 * Displays which memo fields are public on the Stellar ledger and gates
 * signing behind explicit confirmation whenever the memo is non-empty.
 *
 * Authorization and consent decisions remain owned by the backend; this
 * component only surfaces information and collects the user's confirmation.
 */
export const TransactionMemoPreview: React.FC<TransactionMemoPreviewProps> = ({
  memo,
  onConfirm,
  onCancel,
  disabled = false,
}) => {
  const headingId = useId();
  const memoId = useId();
  const [confirmed, setConfirmed] = useState(false);

  const trimmedMemo = memo.trim();
  const hasMemo = trimmedMemo.length > 0;

  const handleConfirm = () => {
    if (hasMemo && !confirmed) {
      return;
    }
    onConfirm();
  };

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-lg border border-amber-300 bg-amber-50 p-4"
    >
      <h2 id={headingId} className="text-base font-semibold text-amber-900">
        Transaction memo privacy preview
      </h2>

      <p className="mt-2 text-sm text-amber-900">
        On the Stellar ledger, the transaction memo is <strong>public</strong>.
        The memo type and memo value are visible to anyone who can read the
        ledger, including the memo text, memo ID, memo hash, or memo return
        hash you attach. Do not include secrets, personal data, or anything you
        would not want permanently recorded on-chain.
      </p>

      <dl className="mt-3 text-sm text-amber-900">
        <div className="flex gap-2">
          <dt className="font-medium">Memo type:</dt>
          <dd>Public on the Stellar ledger</dd>
        </div>
        <div className="flex gap-2">
          <dt className="font-medium">Memo value:</dt>
          <dd>Public on the Stellar ledger</dd>
        </div>
      </dl>

      {hasMemo ? (
        <div className="mt-3">
          <p id={memoId} className="text-sm text-amber-900">
            This transaction includes a non-empty memo that will be publicly
            visible on-chain:
          </p>
          <pre
            aria-labelledby={memoId}
            className="mt-1 overflow-x-auto rounded bg-white p-2 text-sm text-amber-950"
          >
            {trimmedMemo}
          </pre>

          <label className="mt-3 flex items-start gap-2 text-sm text-amber-900">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              disabled={disabled}
              className="mt-0.5"
            />
            <span>
              I understand this memo will be public on the Stellar ledger and I
              confirm I want to include it.
            </span>
          </label>
        </div>
      ) : (
        <p className="mt-3 text-sm text-amber-900">
          No memo is attached. Nothing extra will be published with this
          transaction.
        </p>
      )}

      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={handleConfirm}
          disabled={disabled || (hasMemo && !confirmed)}
          className="rounded bg-amber-700 px-3 py-1.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {hasMemo ? 'Confirm and sign' : 'Sign transaction'}
        </button>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            disabled={disabled}
            className="rounded border border-amber-700 px-3 py-1.5 text-sm font-medium text-amber-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>
        ) : null}
      </div>
    </section>
  );
};

export default TransactionMemoPreview;
