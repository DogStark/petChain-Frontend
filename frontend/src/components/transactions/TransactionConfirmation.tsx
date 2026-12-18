import React, { useEffect, useState } from 'react';

interface TransactionConfirmationProps {
  amount: string;
  asset?: string;
  destination: string;
  onConfirm: () => void;
  onCancel: () => void;
  fetchFeeEstimate?: () => Promise<{ feeXlm: number; xlmUsdRate?: number }>;
}

const FALLBACK_FEE_XLM = 0.00001;

const TransactionConfirmation: React.FC<TransactionConfirmationProps> = ({
  amount,
  asset = 'XLM',
  destination,
  onConfirm,
  onCancel,
  fetchFeeEstimate,
}) => {
  const [feeXlm, setFeeXlm] = useState<number | null>(null);
  const [xlmUsdRate, setXlmUsdRate] = useState<number | null>(null);
  const [feeError, setFeeError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;

    const loadFee = async () => {
      setLoading(true);
      setFeeError(null);
      try {
        const estimate = fetchFeeEstimate
          ? await fetchFeeEstimate()
          : await defaultFetchFeeEstimate();
        if (cancelled) return;
        setFeeXlm(estimate.feeXlm);
        setXlmUsdRate(estimate.xlmUsdRate ?? null);
      } catch (err) {
        if (cancelled) return;
        setFeeError(
          'Unable to fetch the current network fee. A fallback estimate is shown; please review before confirming.'
        );
        setFeeXlm(FALLBACK_FEE_XLM);
        setXlmUsdRate(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadFee();
    return () => {
      cancelled = true;
    };
  }, [fetchFeeEstimate]);

  const numericAmount = parseFloat(amount);
  const feeUsd =
    feeXlm !== null && xlmUsdRate !== null ? feeXlm * xlmUsdRate : null;
  const feeExceedsOnePercent =
    feeXlm !== null &&
    !Number.isNaN(numericAmount) &&
    numericAmount > 0 &&
    asset === 'XLM' &&
    feeXlm > numericAmount * 0.01;

  return (
    <div className="transaction-confirmation">
      <h2>Confirm Transaction</h2>
      <div className="transaction-details">
        <p>
          <strong>Amount:</strong> {amount} {asset}
        </p>
        <p>
          <strong>Destination:</strong> {destination}
        </p>
      </div>

      <div className="fee-estimate">
        <strong>Estimated Network Fee:</strong>{' '}
        {loading ? (
          <span>Calculating fee...</span>
        ) : feeXlm !== null ? (
          <span>
            {feeXlm} XLM
            {feeUsd !== null && (
              <span className="fee-usd"> (≈ ${feeUsd.toFixed(4)} USD)</span>
            )}
          </span>
        ) : (
          <span>Fee unavailable</span>
        )}
      </div>

      {feeError && (
        <div className="fee-error" role="alert">
          {feeError}
        </div>
      )}

      {feeExceedsOnePercent && (
        <div className="fee-warning" role="alert">
          Warning: The estimated fee exceeds 1% of the transaction amount.
        </div>
      )}

      <div className="confirmation-actions">
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" onClick={onConfirm} disabled={loading}>
          Confirm
        </button>
      </div>
    </div>
  );
};

async function defaultFetchFeeEstimate(): Promise<{
  feeXlm: number;
  xlmUsdRate?: number;
}> {
  const response = await fetch('https://horizon.stellar.org/fee_stats');
  if (!response.ok) {
    throw new Error('Failed to fetch fee stats');
  }
  const data = await response.json();
  const baseFee = parseFloat(data?.last_ledger_base_fee ?? data?.fee_charged?.mode ?? '100');
  const feeXlm = (Number.isFinite(baseFee) ? baseFee : 100) / 1e7;

  let xlmUsdRate: number | undefined;
  try {
    const priceResponse = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=stellar&vs_currencies=usd'
    );
    if (priceResponse.ok) {
      const priceData = await priceResponse.json();
      const rate = priceData?.stellar?.usd;
      if (typeof rate === 'number') xlmUsdRate = rate;
    }
  } catch {
    // USD rate is optional; ignore failures here.
  }

  return { feeXlm, xlmUsdRate };
}

export default TransactionConfirmation;
