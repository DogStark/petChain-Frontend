'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

type CoSigner = {
  id: string;
  address: string;
  username?: string;
};

type MultisigConfig = {
  threshold: number;
  coSigners: CoSigner[];
};

type PendingMultisigTx = {
  id: string;
  description: string;
  amount: string;
  asset: string;
  destination: string;
  signatures: string[];
  requiredSignatures: number;
  status: 'pending' | 'executed' | 'rejected';
  createdAt: string;
};

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? '';

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    throw new Error(`Request failed: ${res.status}`);
  }
  return (await res.json()) as T;
}

export default function WalletPage() {
  const [config, setConfig] = useState<MultisigConfig | null>(null);
  const [pendingTxs, setPendingTxs] = useState<PendingMultisigTx[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Setup form state
  const [threshold, setThreshold] = useState(2);
  const [coSignerInput, setCoSignerInput] = useState('');
  const [coSigners, setCoSigners] = useState<CoSigner[]>([]);
  const [savingConfig, setSavingConfig] = useState(false);

  const loadWallet = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cfg, txs] = await Promise.all([
        apiFetch<MultisigConfig | null>('/api/wallet/multisig'),
        apiFetch<PendingMultisigTx[]>('/api/wallet/multisig/transactions'),
      ]);
      setConfig(cfg);
      setPendingTxs(txs);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load multisig wallet');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  const addCoSigner = () => {
    const value = coSignerInput.trim();
    if (!value) return;
    if (coSigners.some((c) => c.address === value || c.username === value)) return;
    const isUsername = value.startsWith('@');
    setCoSigners((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${prev.length}`,
        address: isUsername ? '' : value,
        username: isUsername ? value.slice(1) : undefined,
      },
    ]);
    setCoSignerInput('');
  };

  const removeCoSigner = (id: string) => {
    setCoSigners((prev) => prev.filter((c) => c.id !== id));
  };

  const canSaveConfig = useMemo(() => {
    return coSigners.length >= 2 && threshold >= 1 && threshold <= coSigners.length;
  }, [coSigners.length, threshold]);

  const saveConfig = async () => {
    if (!canSaveConfig) return;
    setSavingConfig(true);
    setError(null);
    try {
      const saved = await apiFetch<MultisigConfig>('/api/wallet/multisig', {
        method: 'POST',
        body: JSON.stringify({ threshold, coSigners }),
      });
      setConfig(saved);
      setCoSigners([]);
      setThreshold(2);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save multisig configuration');
    } finally {
      setSavingConfig(false);
    }
  };

  const signTransaction = async (txId: string) => {
    setError(null);
    try {
      const updated = await apiFetch<PendingMultisigTx>(
        `/api/wallet/multisig/transactions/${txId}/sign`,
        { method: 'POST' },
      );
      setPendingTxs((prev) => prev.map((tx) => (tx.id === txId ? updated : tx)));
      // Backend executes automatically once M signatures are collected.
      if (updated.status === 'executed') {
        await loadWallet();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to sign transaction');
    }
  };

  const rejectTransaction = async (txId: string) => {
    setError(null);
    try {
      const updated = await apiFetch<PendingMultisigTx>(
        `/api/wallet/multisig/transactions/${txId}/reject`,
        { method: 'POST' },
      );
      setPendingTxs((prev) => prev.map((tx) => (tx.id === txId ? updated : tx)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to reject transaction');
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <p className="text-sm text-gray-500">Loading multisig wallet…</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl space-y-8 p-6">
      <header>
        <h1 className="text-2xl font-semibold">Multi-signature Wallet</h1>
        <p className="text-sm text-gray-500">
          Manage co-owned wallets and approve transactions together.
        </p>
      </header>

      {error && (
        <div className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <section className="space-y-4 rounded border p-4">
        <h2 className="text-lg font-medium">Wallet Setup</h2>

        {config ? (
          <div className="space-y-2 text-sm">
            <p>
              <span className="font-medium">Threshold:</span> {config.threshold} of{' '}
              {config.coSigners.length} signatures required
            </p>
            <ul className="list-disc pl-5">
              {config.coSigners.map((c) => (
                <li key={c.id}>{c.username ? `@${c.username}` : c.address}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <label htmlFor="threshold" className="text-sm font-medium">
                Required signatures (M)
              </label>
              <input
                id="threshold"
                type="number"
                min={1}
                max={Math.max(coSigners.length, 1)}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                className="w-20 rounded border px-2 py-1 text-sm"
              />
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Stellar address or @username"
                value={coSignerInput}
                onChange={(e) => setCoSignerInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCoSigner();
                  }
                }}
                className="flex-1 rounded border px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={addCoSigner}
                className="rounded border px-3 py-2 text-sm"
              >
                Add co-signer
              </button>
            </div>

            {coSigners.length > 0 && (
              <ul className="space-y-1 text-sm">
                {coSigners.map((c) => (
                  <li key={c.id} className="flex items-center justify-between">
                    <span>{c.username ? `@${c.username}` : c.address}</span>
                    <button
                      type="button"
                      onClick={() => removeCoSigner(c.id)}
                      className="text-xs text-red-600"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              disabled={!canSaveConfig || savingConfig}
              onClick={saveConfig}
              className="rounded bg-black px-4 py-2 text-sm text-white disabled:opacity-50"
            >
              {savingConfig ? 'Saving…' : 'Create multisig wallet'}
            </button>
          </div>
        )}
      </section>

      <section className="space-y-4 rounded border p-4">
        <h2 className="text-lg font-medium">Pending Transactions</h2>

        {pendingTxs.length === 0 ? (
          <p className="text-sm text-gray-500">No pending multisig transactions.</p>
        ) : (
          <ul className="space-y-3">
            {pendingTxs.map((tx) => {
              const sigCount = tx.signatures.length;
              const isPending = tx.status === 'pending';
              return (
                <li key={tx.id} className="rounded border p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{tx.description}</span>
                    <span className="text-xs text-gray-500">
                      {sigCount}/{tx.requiredSignatures} signatures
                    </span>
                  </div>
                  <p className="text-gray-600">
                    {tx.amount} {tx.asset} → {tx.destination}
                  </p>
                  <p className="text-xs text-gray-400">
                    Status: {tx.status} · Created {new Date(tx.createdAt).toLocaleString()}
                  </p>
                  {isPending && (
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => signTransaction(tx.id)}
                        className="rounded bg-black px-3 py-1 text-xs text-white"
                      >
                        Sign
                      </button>
                      <button
                        type="button"
                        onClick={() => rejectTransaction(tx.id)}
                        className="rounded border px-3 py-1 text-xs"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
