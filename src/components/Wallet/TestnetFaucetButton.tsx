import { Droplets } from 'lucide-react';
import React, { useState } from 'react';

import { isTestnetNetwork } from '@/lib/blockchain/network';

/** XLM credited by the Stellar Friendbot per request. */
export const FRIENDBOT_FUNDING_XLM = 10_000;

interface Props {
  /** Calls Friendbot for the selected wallet and refreshes its balance. */
  onFund: () => Promise<void>;
  disabled?: boolean;
}

type Status = 'idle' | 'funding' | 'funded' | 'error';

/**
 * Development/QA helper: funds the selected testnet account through Friendbot.
 * Renders nothing when NEXT_PUBLIC_STELLAR_NETWORK selects mainnet ("mainnet"
 * or "public"), so production builds never show it.
 */
export default function TestnetFaucetButton({ onFund, disabled = false }: Props) {
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);

  if (!isTestnetNetwork()) return null;

  const handleFund = async () => {
    setStatus('funding');
    setError(null);
    try {
      await onFund();
      setStatus('funded');
    } catch (err) {
      setStatus('error');
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Friendbot is unavailable right now. Please try again later.',
      );
    }
  };

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={handleFund}
        disabled={disabled || status === 'funding'}
        className="inline-flex items-center gap-2 rounded-lg border border-yellow-300 bg-yellow-50 px-3 py-2 text-sm font-medium text-yellow-800 hover:bg-yellow-100 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <Droplets size={16} aria-hidden="true" />
        {status === 'funding' ? 'Funding…' : 'Fund with Testnet XLM'}
      </button>
      <p className="mt-1 text-xs text-gray-500">
        Requests {FRIENDBOT_FUNDING_XLM.toLocaleString('en-US')} XLM from the Stellar Friendbot. Testnet only.
      </p>
      {status === 'funded' && (
        <p role="status" className="mt-2 text-sm text-green-700">
          Funded with {FRIENDBOT_FUNDING_XLM.toLocaleString('en-US')} testnet XLM. Balance updated.
        </p>
      )}
      {status === 'error' && error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
