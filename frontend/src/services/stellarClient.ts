/**
 * Stellar client helpers.
 *
 * Memo privacy note: on the Stellar ledger, the transaction memo is stored in
 * plaintext and is publicly visible to anyone inspecting the ledger. The
 * frontend surfaces this information and collects explicit user confirmation
 * before signing a transaction with a non-empty memo. Authorization and consent
 * decisions remain owned by the backend.
 */

export type MemoType = 'text' | 'id' | 'hash' | 'return';

export interface TransactionMemo {
  type: MemoType;
  value: string;
}

export interface MemoPrivacyPreview {
  /** Whether the memo will be publicly visible on the Stellar ledger. */
  isPublic: boolean;
  /** Human-readable explanation of which memo fields are public. */
  explanation: string;
  /** Whether explicit confirmation is required before signing. */
  requiresConfirmation: boolean;
  /** The memo fields that are exposed publicly, if any. */
  publicFields: Array<{ field: string; value: string }>;
}

export interface SignTransactionOptions {
  /** Memo attached to the transaction, if any. */
  memo?: TransactionMemo | null;
  /**
   * Explicit confirmation collected from the user. Required when the memo is
   * non-empty. The backend remains the source of truth for consent decisions.
   */
  memoConfirmed?: boolean;
}

export class MemoConfirmationRequiredError extends Error {
  constructor() {
    super(
      'A non-empty transaction memo is publicly visible on the Stellar ledger. Explicit confirmation is required before signing.',
    );
    this.name = 'MemoConfirmationRequiredError';
  }
}

const PUBLIC_MEMO_EXPLANATION =
  'The transaction memo is stored in plaintext on the Stellar ledger and is publicly visible to anyone. Do not include sensitive or personal information.';

/**
 * Returns whether a memo has any content that would be published on-chain.
 */
export function hasNonEmptyMemo(memo?: TransactionMemo | null): boolean {
  if (!memo) {
    return false;
  }
  return typeof memo.value === 'string' && memo.value.trim().length > 0;
}

/**
 * Builds a privacy preview describing which memo fields are public on the
 * Stellar ledger. Used by the UI to inform the user before signing.
 */
export function getMemoPrivacyPreview(
  memo?: TransactionMemo | null,
): MemoPrivacyPreview {
  if (!hasNonEmptyMemo(memo)) {
    return {
      isPublic: false,
      explanation:
        'No memo is attached. Nothing extra will be published on the Stellar ledger.',
      requiresConfirmation: false,
      publicFields: [],
    };
  }

  const safeMemo = memo as TransactionMemo;
  return {
    isPublic: true,
    explanation: PUBLIC_MEMO_EXPLANATION,
    requiresConfirmation: true,
    publicFields: [
      { field: 'memo.type', value: safeMemo.type },
      { field: 'memo.value', value: safeMemo.value },
    ],
  };
}

/**
 * Validates that the user has confirmed a non-empty memo before signing.
 * Throws MemoConfirmationRequiredError when confirmation is missing.
 */
export function assertMemoConfirmed(
  memo?: TransactionMemo | null,
  memoConfirmed?: boolean,
): void {
  if (hasNonEmptyMemo(memo) && memoConfirmed !== true) {
    throw new MemoConfirmationRequiredError();
  }
}

/**
 * Signs a transaction via the wallet. Enforces the memo privacy confirmation
 * gate for non-empty memos while allowing the empty-memo path without friction.
 *
 * The actual signing and any backend-owned authorization/consent checks are
 * delegated to the provided signer.
 */
export async function signTransactionWithMemoGate(
  signer: (options: SignTransactionOptions) => Promise<string>,
  options: SignTransactionOptions = {},
): Promise<string> {
  assertMemoConfirmed(options.memo, options.memoConfirmed);
  return signer(options);
}
