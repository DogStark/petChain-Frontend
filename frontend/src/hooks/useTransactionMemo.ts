import { useCallback, useMemo, useState } from 'react';

export interface MemoPrivacyField {
  field: string;
  visibility: 'public' | 'private';
  description: string;
}

export interface MemoPrivacyPreview {
  hasMemo: boolean;
  memo: string;
  fields: MemoPrivacyField[];
  requiresConfirmation: boolean;
}

export interface UseTransactionMemoResult {
  memo: string;
  setMemo: (value: string) => void;
  preview: MemoPrivacyPreview;
  confirmed: boolean;
  setConfirmed: (value: boolean) => void;
  canSign: boolean;
  reset: () => void;
}

const PUBLIC_MEMO_FIELDS: MemoPrivacyField[] = [
  {
    field: 'memo',
    visibility: 'public',
    description:
      'The memo value is written to the Stellar ledger and is publicly visible to anyone who can read the transaction.',
  },
  {
    field: 'memo type',
    visibility: 'public',
    description:
      'The memo type (text, id, hash, or return) is also recorded on the ledger and is publicly visible.',
  },
];

/**
 * Manages the transaction memo and its privacy preview.
 *
 * The frontend only surfaces which memo fields are public on the Stellar
 * ledger and collects explicit user confirmation before signing a transaction
 * with a non-empty memo. Authorization and consent decisions remain owned by
 * the backend.
 */
export function useTransactionMemo(initialMemo = ''): UseTransactionMemoResult {
  const [memo, setMemoState] = useState(initialMemo);
  const [confirmed, setConfirmed] = useState(false);

  const setMemo = useCallback((value: string) => {
    setMemoState(value);
    // Any change to the memo invalidates a previous confirmation.
    setConfirmed(false);
  }, []);

  const preview = useMemo<MemoPrivacyPreview>(() => {
    const hasMemo = memo.trim().length > 0;
    return {
      hasMemo,
      memo,
      fields: PUBLIC_MEMO_FIELDS,
      requiresConfirmation: hasMemo,
    };
  }, [memo]);

  const canSign = !preview.requiresConfirmation || confirmed;

  const reset = useCallback(() => {
    setMemoState('');
    setConfirmed(false);
  }, []);

  return {
    memo,
    setMemo,
    preview,
    confirmed,
    setConfirmed,
    canSign,
    reset,
  };
}

export default useTransactionMemo;
