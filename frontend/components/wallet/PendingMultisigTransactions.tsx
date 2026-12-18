import React, { useCallback, useEffect, useMemo, useState } from 'react';

export interface MultisigSigner {
  address: string;
  username?: string;
  signed?: boolean;
}

export interface PendingMultisigTransaction {
  id: string;
  description?: string;
  amount?: string;
  asset?: string;
  destination?: string;
  threshold: number;
  signatures: MultisigSigner[];
  status: 'pending' | 'executed' | 'rejected';
  createdAt?: string;
  xdr?: string;
}

export interface PendingMultisigTransactionsProps {
  walletAddress: string;
  transactions: PendingMultisigTransaction[];
  onSign: (transactionId: string) => Promise<void> | void;
  onReject: (transactionId: string) => Promise<void> | void;
  onRefresh?: () => Promise<void> | void;
  loading?: boolean;
}

const shortenAddress = (address: string): string => {
  if (!address) return '';
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-6)}`;
};

const formatSigner = (signer: MultisigSigner): string => {
  if (signer.username) return `@${signer.username}`;
  return shortenAddress(signer.address);
};

const PendingMultisigTransactions: React.FC<PendingMultisigTransactionsProps> = ({
  walletAddress,
  transactions,
  onSign,
  onReject,
  onRefresh,
  loading = false,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [walletAddress]);

  const pendingTransactions = useMemo(
    () => transactions.filter((tx) => tx.status === 'pending'),
    [transactions],
  );

  const isSigner = useCallback(
    (tx: PendingMultisigTransaction): boolean =>
      tx.signatures.some((signer) => signer.address === walletAddress),
    [walletAddress],
  );

  const hasSigned = useCallback(
    (tx: PendingMultisigTransaction): boolean =>
      tx.signatures.some(
        (signer) => signer.address === walletAddress && signer.signed,
      ),
    [walletAddress],
  );

  const signatureCount = (tx: PendingMultisigTransaction): number =>
    tx.signatures.filter((signer) => signer.signed).length;

  const handleSign = async (tx: PendingMultisigTransaction) => {
    setError(null);
    setBusyId(tx.id);
    try {
      await onSign(tx.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to sign transaction.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (tx: PendingMultisigTransaction) => {
    setError(null);
    setBusyId(tx.id);
    try {
      await onReject(tx.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to reject transaction.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRefresh = async () => {
    if (!onRefresh) return;
    setError(null);
    try {
      await onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to refresh transactions.',
      );
    }
  };

  return (
    <section className="multisig-pending" aria-label="Pending multisig transactions">
      <header className="multisig-pending__header">
        <h2>Pending Multisig Transactions</h2>
        {onRefresh && (
          <button
            type="button"
            className="multisig-pending__refresh"
            onClick={handleRefresh}
            disabled={loading}
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        )}
      </header>

      {error && (
        <p className="multisig-pending__error" role="alert">
          {error}
        </p>
      )}

      {loading && pendingTransactions.length === 0 && (
        <p className="multisig-pending__empty">Loading pending transactions...</p>
      )}

      {!loading && pendingTransactions.length === 0 && (
        <p className="multisig-pending__empty">
          No pending multisig transactions.
        </p>
      )}

      <ul className="multisig-pending__list">
        {pendingTransactions.map((tx) => {
          const collected = signatureCount(tx);
          const remaining = Math.max(tx.threshold - collected, 0);
          const canSign = isSigner(tx) && !hasSigned(tx);
          const signedByMe = hasSigned(tx);
          const isExpanded = expandedId === tx.id;
          const isBusy = busyId === tx.id;

          return (
            <li key={tx.id} className="multisig-pending__item">
              <div className="multisig-pending__summary">
                <div className="multisig-pending__details">
                  <strong>{tx.description || 'Multisig transaction'}</strong>
                  {tx.amount && (
                    <span className="multisig-pending__amount">
                      {tx.amount} {tx.asset || 'XLM'}
                    </span>
                  )}
                  {tx.destination && (
                    <span className="multisig-pending__destination">
                      To: {shortenAddress(tx.destination)}
                    </span>
                  )}
                </div>

                <div className="multisig-pending__progress">
                  <span className="multisig-pending__count">
                    {collected} of {tx.threshold} signatures
                  </span>
                  {remaining > 0 ? (
                    <span className="multisig-pending__remaining">
                      {remaining} more needed
                    </span>
                  ) : (
                    <span className="multisig-pending__ready">
                      Ready to execute
                    </span>
                  )}
                </div>
              </div>

              <div className="multisig-pending__actions">
                <button
                  type="button"
                  className="multisig-pending__toggle"
                  onClick={() =>
                    setExpandedId(isExpanded ? null : tx.id)
                  }
                  aria-expanded={isExpanded}
                >
                  {isExpanded ? 'Hide details' : 'Review'}
                </button>

                {canSign && (
                  <button
                    type="button"
                    className="multisig-pending__sign"
                    onClick={() => handleSign(tx)}
                    disabled={isBusy}
                  >
                    {isBusy ? 'Signing...' : 'Sign'}
                  </button>
                )}

                {signedByMe && (
                  <span className="multisig-pending__signed">Signed</span>
                )}

                {isSigner(tx) && (
                  <button
                    type="button"
                    className="multisig-pending__reject"
                    onClick={() => handleReject(tx)}
                    disabled={isBusy}
                  >
                    {isBusy ? 'Processing...' : 'Reject'}
                  </button>
                )}
              </div>

              {isExpanded && (
                <div className="multisig-pending__expanded">
                  <dl className="multisig-pending__meta">
                    <dt>Transaction ID</dt>
                    <dd>{tx.id}</dd>
                    {tx.createdAt && (
                      <>
                        <dt>Created</dt>
                        <dd>{new Date(tx.createdAt).toLocaleString()}</dd>
                      </>
                    )}
                    {tx.destination && (
                      <>
                        <dt>Destination</dt>
                        <dd>{tx.destination}</dd>
                      </>
                    )}
                  </dl>

                  <div className="multisig-pending__signers">
                    <h3>Co-signers</h3>
                    <ul>
                      {tx.signatures.map((signer) => (
                        <li
                          key={signer.address}
                          className={
                            signer.signed
                              ? 'multisig-pending__signer multisig-pending__signer--signed'
                              : 'multisig-pending__signer'
                          }
                        >
                          <span>{formatSigner(signer)}</span>
                          <span>
                            {signer.signed ? 'Signed' : 'Awaiting signature'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {tx.xdr && (
                    <details className="multisig-pending__xdr">
                      <summary>Transaction envelope</summary>
                      <pre>{tx.xdr}</pre>
                    </details>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default PendingMultisigTransactions;
