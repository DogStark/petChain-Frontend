import { useCallback, useEffect, useState } from 'react';

export interface StellarFeeEstimate {
  /** Estimated fee in stroops (1 XLM = 10,000,000 stroops). */
  feeStroops: number;
  /** Estimated fee in XLM. */
  feeXlm: number;
  /** Approximate USD equivalent of the fee, if a price is available. */
  feeUsd: number | null;
  /** Whether the fee exceeds 1% of the transaction amount. */
  exceedsOnePercent: boolean;
  /** True while the estimate is being fetched. */
  loading: boolean;
  /** Human-readable fallback message when the fee cannot be fetched. */
  error: string | null;
}

const STROOPS_PER_XLM = 10_000_000;
const FALLBACK_FEE_STROOPS = 100; // Stellar base fee (0.00001 XLM)
const FEE_WARNING_THRESHOLD = 0.01; // 1%

/**
 * Fetches the current Stellar base fee from Horizon and converts it to XLM
 * and an approximate USD equivalent. Falls back to the network base fee with
 * a clear message if the fee cannot be fetched.
 */
export function useStellarFeeEstimate(
  transactionAmountXlm: number,
  horizonUrl: string = 'https://horizon.stellar.org',
): StellarFeeEstimate {
  const [feeStroops, setFeeStroops] = useState<number>(FALLBACK_FEE_STROOPS);
  const [feeUsd, setFeeUsd] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchFee = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const feeRes = await fetch(`${horizonUrl}/fee_stats`);
      if (!feeRes.ok) {
        throw new Error(`Fee stats request failed (${feeRes.status})`);
      }
      const feeData = await feeRes.json();
      const baseFee = Number(feeData?.last_ledger_base_fee ?? feeData?.fee_charged?.mode);
      if (!Number.isFinite(baseFee) || baseFee <= 0) {
        throw new Error('Invalid fee data');
      }
      setFeeStroops(baseFee);

      // Best-effort USD conversion; failure here should not block the fee display.
      try {
        const priceRes = await fetch(
          'https://api.coingecko.com/api/v3/simple/price?ids=stellar&vs_currencies=usd',
        );
        if (priceRes.ok) {
          const priceData = await priceRes.json();
          const xlmUsd = Number(priceData?.stellar?.usd);
          if (Number.isFinite(xlmUsd) && xlmUsd > 0) {
            setFeeUsd((baseFee / STROOPS_PER_XLM) * xlmUsd);
          } else {
            setFeeUsd(null);
          }
        } else {
          setFeeUsd(null);
        }
      } catch {
        setFeeUsd(null);
      }
    } catch {
      setFeeStroops(FALLBACK_FEE_STROOPS);
      setFeeUsd(null);
      setError(
        'Unable to fetch the current network fee. Showing the Stellar base fee (0.00001 XLM) as an estimate.',
      );
    } finally {
      setLoading(false);
    }
  }, [horizonUrl]);

  useEffect(() => {
    void fetchFee();
  }, [fetchFee]);

  const feeXlm = feeStroops / STROOPS_PER_XLM;
  const exceedsOnePercent =
    transactionAmountXlm > 0 && feeXlm > transactionAmountXlm * FEE_WARNING_THRESHOLD;

  return {
    feeStroops,
    feeXlm,
    feeUsd,
    exceedsOnePercent,
    loading,
    error,
  };
}

export default useStellarFeeEstimate;
