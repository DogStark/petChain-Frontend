import React, { useCallback, useEffect, useMemo, useState } from 'react';

export interface MultisigSigner {
  address: string;
  label?: string;
}

export interface MultisigTransaction {
  id: string;
  description: string;
  amount?: string;
  asset?: string;
  destination?: string;
  signatures: string[];
  requiredSignatures: number;
  status: 'pending' | 'executed' | 'rejected';
  createdAt: string;
}

export interface MultisigWallet {
  id: string;
  address: string;
  threshold: number;
  signers: MultisigSigner[];
  transactions: MultisigTransaction[];
}

export interface MultisigWalletSetupProps {
  wallet?: MultisigWallet | null;
  currentUserAddress?: string;
  onSetup?: (config: { threshold: number; signers: MultisigSigner[] }) => Promise<void> | void;
  onSign?: (transactionId: string) => Promise<void> | void;
  onReject?: (transactionId: string) => Promise<void> | void;
  onRefresh?: () => Promise<void> | void;
}

const isValidStellarAddress = (value: string): boolean => /^G[A-Z2-7]{55}$/.test(value.trim());

const MultisigWalletSetup: React.FC<MultisigWalletSetupProps> = ({
  wallet,
  currentUserAddress,
  onSetup,
  onSign,
  onReject,
  onRefresh,
}) => {
  const [signers, setSigners] = useState<MultisigSigner[]>([]);
  const [signerInput, setSignerInput] = useState('');
  const [threshold, setThreshold] = useState(2);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [busyTxId, setBusyTxId] = useState<string | null>(null);

  useEffect(() => {
    if (wallet) {
      setSigners(wallet.signers);
      setThreshold(wallet.threshold);
    }
  }, [wallet]);

  const addSigner = useCallback(() => {
    const value = signerInput.trim();
    if (!value) return;
    if (signers.some((s) => s.address === value)) {
      setError('This co-signer has already been added.');
      return;
    }
    if (value.startsWith('G') && !isValidStellarAddress(value)) {
      setError('Invalid Stellar address.');
      return;
    }
    setSigners((prev) => [...prev, { address: value }]);
    setSignerInput('');
    setError(null);
  }, [signerInput, signers]);

  const removeSigner = useCallback((address: string) => {
    setSigners((prev) => prev.filter((s) => s.address !== address));
  }, []);

  const handleSetup = useCallback(async () => {
    if (signers.length < 2) {
      setError('Add at least two co-signers.');
      return;
    }
    if (threshold < 1 || threshold > signers.length) {
      setError(`Threshold must be between 1 and ${signers.length}.`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSetup?.({ threshold, signers });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to set up multisig wallet.');
    } finally {
      setSubmitting(false);
    }
  }, [signers, threshold, onSetup]);

  const handleSign = useCallback(
    async (txId: string) => {
      setBusyTxId(txId);
      setError(null);
      try {
        await onSign?.(txId);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to sign transaction.');
      } finally {
        setBusyTxId(null);
      }
    },
    [onSign],
  );

  const handleReject = useCallback(
    async (txId: string) => {
      setBusyTxId(txId);
      setError(null);
      try {
        await onReject?.(txId);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to reject transaction.');
      } finally {
        setBusyTxId(null);
      }
    },
    [onReject],
  );

  const pendingTransactions = useMemo(
    () => (wallet?.transactions ?? []).filter((tx) => tx.status === 'pending'),
    [wallet],
  );

  if (!wallet) {
    return (
      <div className="multisig-wallet-setup">
        <h2>Set up Multi-Signature Wallet</h2>
        <p>Configure an M-of-N wallet by adding co-signers by Stellar address or username.</p>

        <div className="multisig-signer-input">
          <input
            type="text"
            value={signerInput}
            onChange={(e) => setSignerInput(e.target.value)}
            placeholder="Stellar address (G...) or username"
            aria-label="Co-signer address or username"
          />
          <button type="button" onClick={addSigner}>
            Add co-signer
          </button>
        </div>

        {signers.length > 0 && (
          <ul className="multisig-signer-list">
            {signers.map((signer) => (
              <li key={signer.address}>
                <span>{signer.label ?? signer.address}</span>
                <button type="button" onClick={() => removeSigner(signer.address)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="multisig-threshold">
          <label>
            Required signatures (M):
            <input
              type="number"
              min={1}
              max={Math.max(signers.length, 1)}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
            />
          </label>
          <span>
            {threshold}-of-{signers.length || 0}
          </span>
        </div>

        {error && <p className="multisig-error">{error}</p>}

        <button type="button" onClick={handleSetup} disabled={submitting}>
          {submitting ? 'Creating...' : 'Create multisig wallet'}
        </button>
      </div>
    );
  }

  return (
    <div className="multisig-wallet">
      <h2>Multi-Signature Wallet</h2>
      <p>
        {wallet.threshold}-of-{wallet.signers.length} wallet at {wallet.address}
      </p>

      <section className="multisig-pending-transactions">
        <h3>Pending transactions</h3>
        {pendingTransactions.length === 0 ? (
          <p>No pending multisig transactions.</p>
        ) : (
          <ul>
            {pendingTransactions.map((tx) => {
              const hasSigned = currentUserAddress ? tx.signatures.includes(currentUserAddress) : false;
              const isBusy = busyTxId === tx.id;
              return (
                <li key={tx.id} className="multisig-transaction">
                  <div>
                    <strong>{tx.description}</strong>
                    {tx.amount && (
                      <span>
                        {' '}
                        {tx.amount} {tx.asset ?? ''}
                      </span>
                    )}
                    {tx.destination && <span> to {tx.destination}</span>}
                  </div>
                  <div className="multisig-signature-count">
                    Signatures: {tx.signatures.length} / {tx.requiredSignatures}
                  </div>
                  <div className="multisig-transaction-actions">
                    <button
                      type="button"
                      onClick={() => handleSign(tx.id)}
                      disabled={isBusy || hasSigned}
                    >
                      {hasSigned ? 'Signed' : 'Sign'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReject(tx.id)}
                      disabled={isBusy}
                    >
                      Reject
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {error && <p className="multisig-error">{error}</p>}

      {onRefresh && (
        <button type="button" onClick={() => onRefresh()}>
          Refresh
        </button>
      )}
    </div>
  );
};

export default MultisigWalletSetup;
