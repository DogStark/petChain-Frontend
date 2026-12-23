import { useEffect, useState } from 'react';
import { useWalletStore } from '../../store/walletStore';

interface TimeBounds {
  minTime?: number | string;
  maxTime?: number | string;
}

interface TransactionSimulationProps {
  xdr: string;
  timeBounds?: TimeBounds;
  onExpired?: () => void;
}

const EXPIRED_MESSAGE = 'Transaction expired — please try again';

function parseTimeBound(value: number | string | undefined): number | null {
  if (value === undefined || value === null) return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isSimulationExpired(timeBounds?: TimeBounds): boolean {
  const maxTime = parseTimeBound(timeBounds?.maxTime);
  if (maxTime === null || maxTime === 0) return false;
  return Date.now() / 1000 > maxTime;
}

export default function TransactionSimulation({
  xdr,
  timeBounds,
  onExpired,
}: TransactionSimulationProps) {
  const clearSimulation = useWalletStore((state) => state.clearSimulation);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    const checkExpiry = () => {
      if (!isSimulationExpired(timeBounds)) return;
      setExpired(true);
      console.warn('[wallet] Transaction simulation expired', {
        xdr,
        timeBounds,
      });
      clearSimulation?.();
      onExpired?.();
    };

    checkExpiry();
    const interval = window.setInterval(checkExpiry, 1000);
    return () => window.clearInterval(interval);
  }, [xdr, timeBounds, clearSimulation, onExpired]);

  if (expired) {
    return (
      <div role="alert" className="transaction-simulation-expired">
        {EXPIRED_MESSAGE}
      </div>
    );
  }

  return null;
}
