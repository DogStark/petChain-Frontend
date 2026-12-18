import { useCallback, useState } from "react";
import { TransactionBuilder } from "@stellar/stellar-sdk";

export interface SimulationState {
  xdr: string;
  expiresAt?: number;
}

export interface WalletStore {
  simulation: SimulationState | null;
  clearSimulation: () => void;
}

const EXPIRED_MESSAGE = "Transaction expired — please try again";

/**
 * Extracts the max time bound (unix seconds) from a transaction XDR.
 * Returns undefined when the transaction has no timeBounds or no maxTime.
 */
export function getSimulationExpiry(xdr: string): number | undefined {
  try {
    const tx = TransactionBuilder.fromXDR(xdr, "");
    const timeBounds = (tx as { timeBounds?: { maxTime?: string | number } }).timeBounds;
    if (!timeBounds || timeBounds.maxTime === undefined) {
      return undefined;
    }
    const maxTime = Number(timeBounds.maxTime);
    return Number.isFinite(maxTime) && maxTime > 0 ? maxTime : undefined;
  } catch {
    return undefined;
  }
}

export function isSimulationExpired(xdr: string, now: number = Date.now()): boolean {
  const expiry = getSimulationExpiry(xdr);
  if (expiry === undefined) {
    return false;
  }
  return expiry * 1000 <= now;
}

export function useWallet(store: WalletStore) {
  const [error, setError] = useState<string | null>(null);

  const confirmSimulation = useCallback(
    (xdr: string) => {
      if (isSimulationExpired(xdr)) {
        console.warn("[wallet] Simulated transaction expired; clearing stale simulation state.");
        store.clearSimulation();
        setError(EXPIRED_MESSAGE);
        return false;
      }
      setError(null);
      return true;
    },
    [store]
  );

  return {
    error,
    confirmSimulation,
    isSimulationExpired,
  };
}
