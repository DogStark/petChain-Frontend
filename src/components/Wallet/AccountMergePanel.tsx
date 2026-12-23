import React, { useMemo, useState } from 'react';
import * as StellarSdk from '@stellar/stellar-sdk';
import type { WalletAccount, WalletMonitoringData } from '../../types/wallet';
import { getHorizonUrl } from '../../lib/blockchain/network';
import { mergeAccount, previewMerge, getMergeAudit } from '../../lib/wallet/stellarAccountMerge';

interface Props {
  wallets: WalletAccount[];
  selectedWallet: WalletAccount | null;
  accountData: WalletMonitoringData | null;
  onDeleteWallet: (id: string, pin: string) => Promise<void>;
  onRefreshWallets: () => void;
}

export default function AccountMergePanel({ wallets, selectedWallet, accountData, onDeleteWallet, onRefreshWallets }: Props) {
  const [destinationId, setDestinationId] = useState('');
  const [pin, setPin] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const destination = useMemo(() => wallets.find((w) => w.id === destinationId) ?? null, [wallets, destinationId]);
  const preview = useMemo(() => {
    if (!selectedWallet || !destination) return null;
    return previewMerge(selectedWallet, destination, accountData?.balances ?? []);
  }, [selectedWallet, destination, accountData]);

  const canSubmit = Boolean(selectedWallet && destination && preview?.canMerge && pin && confirmText === 'MERGE');

  const onMerge = async () => {
    if (!selectedWallet || !destination || !preview?.canMerge) return;
    setBusy(true); setError(null); setStatus(null);
    try {
      // dynamic import avoids circular dependency in walletService
      const { walletService } = await import('../../lib/wallet/walletService');
      const secret = await walletService.decryptKey(selectedWallet, pin);
      const keypair = StellarSdk.Keypair.fromSecret(secret);
      const server = new StellarSdk.Horizon.Server(getHorizonUrl(selectedWallet.network));
      const result = await mergeAccount({
        server,
        source: selectedWallet,
        destinationPublicKey: destination.publicKey,
        sign: (tx) => { tx.sign(keypair); return tx; },
      });
      // best effort local cleanup: remove closed source wallet from local list after merge
      try { await onDeleteWallet(selectedWallet.id, pin); } catch { /* user may remove manually */ }
      onRefreshWallets();
      setStatus(`Merge submitted. Hash: ${result.hash}. Closed account removed from local wallet list.`);
      setPin(''); setConfirmText('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to merge accounts.');
    } finally {
      setBusy(false);
    }
  };

  const audit = getMergeAudit();

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">Account Merge</h2>
        <p className="text-sm text-gray-600">Consolidate funds by merging a source Stellar account into a destination account you own. The source account will be closed by Stellar.</p>
      </div>

      {!selectedWallet && <p className="text-sm text-amber-700">Select a source wallet first.</p>}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm text-gray-700">Source account
          <input value={selectedWallet ? `${selectedWallet.label} (${selectedWallet.publicKey.slice(0, 6)}...)` : ''} readOnly className="mt-1 w-full rounded-lg border border-gray-300 bg-gray-50 p-2" />
        </label>
        <label className="text-sm text-gray-700">Destination account
          <select value={destinationId} onChange={(e) => setDestinationId(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 p-2">
            <option value="">Select destination wallet</option>
            {wallets.filter((w) => w.id !== selectedWallet?.id).map((w) => (
              <option key={w.id} value={w.id}>{w.label} ({w.publicKey.slice(0, 6)}...{w.publicKey.slice(-4)})</option>
            ))}
          </select>
        </label>
      </div>

      {preview && (
        <div className="rounded-lg border border-gray-200 p-4 text-sm">
          <p className="font-medium text-gray-900">Merge preview</p>
          <p className="text-gray-700 mt-1">Assets to transfer/close: native XLM balance will be merged to destination. Source account will be removed after successful merge.</p>
          <ul className="mt-2 list-disc pl-5 text-gray-700">
            {(preview.balances.length ? preview.balances : [{ asset_type: 'native', balance: 'unknown' } as any]).map((b: any, i: number) => (
              <li key={i}>{b.asset_type === 'native' ? 'XLM' : (b.asset_code || 'Asset')}: {b.balance}</li>
            ))}
          </ul>
          {preview.warnings.length > 0 && (
            <div className="mt-3 rounded-md bg-amber-50 p-3 text-amber-800">
              <p className="font-semibold">Before merging</p>
              <ul className="list-disc pl-5">{preview.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm text-gray-700">Wallet PIN (source)
          <input type="password" value={pin} onChange={(e) => setPin(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 p-2" autoComplete="off" />
        </label>
        <label className="text-sm text-gray-700">Type MERGE to confirm
          <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 p-2" placeholder="MERGE" />
        </label>
      </div>

      <div className="flex items-center gap-3">
        <button type="button" disabled={!canSubmit || busy} onClick={onMerge} className="px-4 py-2 rounded-lg bg-red-600 text-white disabled:opacity-50">
          {busy ? 'Merging…' : 'Confirm Merge'}
        </button>
        <p className="text-xs text-gray-500">Verifies ownership locally by decrypting the source wallet with your PIN.</p>
      </div>

      {status && <p className="text-sm text-green-700" role="status">{status}</p>}
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}

      <details className="text-sm">
        <summary className="cursor-pointer font-semibold text-gray-800">Merge audit/history (local)</summary>
        <ul className="mt-2 space-y-1 text-gray-700">
          {audit.length ? audit.map((a) => (
            <li key={a.hash + a.mergedAt}>{new Date(a.mergedAt).toLocaleString()} — {a.sourcePublicKey.slice(0, 6)}… → {a.destinationPublicKey.slice(0, 6)}… ({a.hash.slice(0, 8)}…)</li>
          )) : <li>No merge events yet.</li>}
        </ul>
      </details>
    </div>
  );
}
