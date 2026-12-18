import { Horizon, Networks, TransactionBuilder, BASE_FEE } from '@stellar/stellar-sdk';

export interface FeeEstimate {
  /** Estimated fee in stroops (1 XLM = 10,000,000 stroops). */
  feeStroops: number;
  /** Estimated fee in XLM. */
  feeXlm: number;
  /** Approximate USD equivalent, or null if a rate could not be fetched. */
  feeUsd: number | null;
  /** True when the fee exceeds 1% of the transaction amount. */
  exceedsOnePercent: boolean;
  /** True when the fee was derived from a fallback rather than live network data. */
  isFallback: boolean;
  /** Human-readable message when the fee could not be fetched from the network. */
  fallbackMessage?: string;
}

const STROOPS_PER_XLM = 10_000_000;
const ONE_PERCENT_THRESHOLD = 0.01;
const FALLBACK_FEE_STROOPS = BASE_FEE;

const HORIZON_URL =
  process.env.NEXT_PUBLIC_STELLAR_HORIZON_URL ?? 'https://horizon.stellar.org';
const NETWORK_PASSPHRASE =
  process.env.NEXT_PUBLIC_STELLAR_NETWORK === 'testnet'
    ? Networks.TESTNET
    : Networks.PUBLIC;

/**
 * Fetch the current base fee (in stroops) from Horizon.
 * Throws if the network request fails or returns an invalid value.
 */
async function fetchBaseFeeStroops(): Promise<number> {
  const server = new Horizon.Server(HORIZON_URL);
  const feeStats = await server.feeStats();
  const baseFee = Number(feeStats.last_ledger_base_fee);
  if (!Number.isFinite(baseFee) || baseFee <= 0) {
    throw new Error('Invalid base fee returned by Horizon');
  }
  return baseFee;
}

/**
 * Fetch an approximate XLM -> USD rate. Returns null on failure so the
 * caller can still display the fee in XLM.
 */
async function fetchXlmUsdRate(): Promise<number | null> {
  try {
    const res = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=stellar&vs_currencies=usd',
      { cache: 'no-store' }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { stellar?: { usd?: number } };
    const rate = data?.stellar?.usd;
    return typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? rate : null;
  } catch {
    return null;
  }
}

/**
 * Estimate the fee for a Stellar transaction before the user confirms it.
 *
 * @param transactionAmountXlm The amount being sent, in XLM. Used to warn when
 *   the fee exceeds 1% of the transaction amount.
 */
export async function estimateTransactionFee(
  transactionAmountXlm: number
): Promise<FeeEstimate> {
  let feeStroops: number;
  let isFallback = false;
  let fallbackMessage: string | undefined;

  try {
    feeStroops = await fetchBaseFeeStroops();
  } catch {
    feeStroops = FALLBACK_FEE_STROOPS;
    isFallback = true;
    fallbackMessage =
      'Unable to fetch the current network fee. Showing the default base fee estimate.';
  }

  const feeXlm = feeStroops / STROOPS_PER_XLM;
  const rate = await fetchXlmUsdRate();
  const feeUsd = rate !== null ? feeXlm * rate : null;

  const exceedsOnePercent =
    Number.isFinite(transactionAmountXlm) &&
    transactionAmountXlm > 0 &&
    feeXlm > transactionAmountXlm * ONE_PERCENT_THRESHOLD;

  return {
    feeStroops,
    feeXlm,
    feeUsd,
    exceedsOnePercent,
    isFallback,
    fallbackMessage,
  };
}

/**
 * Build a Stellar transaction with the estimated fee applied.
 * Kept here so callers can reuse the same fee logic before confirmation.
 */
export function applyEstimatedFee(
  builder: TransactionBuilder,
  feeStroops: number
): TransactionBuilder {
  return builder.setNetworkPassphrase(NETWORK_PASSPHRASE).setFee(String(feeStroops));
}
