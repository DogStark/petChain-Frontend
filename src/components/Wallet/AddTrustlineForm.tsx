import { Plus } from 'lucide-react';
import React, { useState } from 'react';

interface Props {
  /** Signs and submits a change_trust operation for the selected wallet. */
  onAddTrustline: (pin: string, assetCode: string, issuer: string) => Promise<unknown>;
  disabled?: boolean;
}

const ISSUER_RE = /^G[A-Z2-7]{55}$/;

/** Lets the user add a trustline so the wallet can hold a new asset (#1650). */
export default function AddTrustlineForm({ onAddTrustline, disabled = false }: Props) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [issuer, setIssuer] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatus(null);
    const assetCode = code.trim().toUpperCase();
    const issuerKey = issuer.trim().toUpperCase();
    if (!/^[A-Z0-9]{1,12}$/.test(assetCode)) {
      setError('Asset code must be 1–12 letters or digits.');
      return;
    }
    if (!ISSUER_RE.test(issuerKey)) {
      setError('Issuer must be a valid Stellar public key starting with G.');
      return;
    }
    if (!pin) {
      setError('Enter your wallet PIN to sign the trustline.');
      return;
    }
    setSubmitting(true);
    try {
      await onAddTrustline(pin, assetCode, issuerKey);
      setStatus(`Trustline for ${assetCode} added.`);
      setCode('');
      setIssuer('');
      setPin('');
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Adding the trustline failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={disabled}
          className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50"
        >
          <Plus size={16} aria-hidden="true" /> Add asset (trustline)
        </button>
      ) : (
        <form onSubmit={submit} aria-label="Add trustline" className="space-y-3 text-sm">
          <h3 className="font-semibold text-gray-900">Add a trustline</h3>
          <p className="text-gray-500">
            A trustline lets this wallet hold an asset such as USDC. It reserves 0.5 XLM until removed.
          </p>
          <label className="block">
            <span className="font-medium text-gray-700">Asset code</span>
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="USDC" maxLength={12} className="mt-1 w-full rounded border px-3 py-2" />
          </label>
          <label className="block">
            <span className="font-medium text-gray-700">Issuer</span>
            <input value={issuer} onChange={(e) => setIssuer(e.target.value)} placeholder="G..." className="mt-1 w-full rounded border px-3 py-2 font-mono text-xs" />
          </label>
          <label className="block">
            <span className="font-medium text-gray-700">Wallet PIN</span>
            <input type="password" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="off" className="mt-1 w-full rounded border px-3 py-2" />
          </label>
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
          {status && (
            <p role="status" className="text-green-700">
              {status}
            </p>
          )}
          <div className="flex gap-2">
            <button type="submit" disabled={submitting || disabled} className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white disabled:opacity-60">
              {submitting ? 'Adding…' : 'Add trustline'}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg border px-3 py-1.5">
              Close
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
