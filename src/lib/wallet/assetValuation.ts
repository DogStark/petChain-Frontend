import type { WalletBalance } from '../../types/wallet';

/** Assets treated as worth 1 USD each (stablecoins). */
const USD_STABLECOINS = new Set(['USDC', 'USDT', 'YUSDC', 'USDGLO', 'PYUSD']);

type FetchLike = (input: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export function balanceKey(balance: WalletBalance): string {
  return balance.asset_type === 'native' ? 'native' : `${balance.asset_code}:${balance.asset_issuer}`;
}

/**
 * Approximate USD value of every balance (#1650):
 * - XLM uses the XLM/USD rate;
 * - USD stablecoins count 1:1;
 * - other assets are priced through the Stellar DEX (Horizon strict-send path
 *   to XLM) and then converted with the XLM/USD rate.
 * Assets without a market are left out of the result.
 */
export async function estimateUsdValues(
  balances: WalletBalance[],
  opts: { horizonUrl: string; xlmUsd: number | null; fetchImpl?: FetchLike },
): Promise<Map<string, number>> {
  const fetchImpl: FetchLike = opts.fetchImpl ?? ((url) => fetch(url));
  const values = new Map<string, number>();

  await Promise.all(
    balances.map(async (balance) => {
      const amount = Number(balance.balance);
      if (!Number.isFinite(amount)) return;
      const key = balanceKey(balance);

      if (balance.asset_type === 'native') {
        if (opts.xlmUsd != null) values.set(key, amount * opts.xlmUsd);
        return;
      }
      if (balance.asset_type === 'liquidity_pool_shares' || !balance.asset_code || !balance.asset_issuer) return;
      if (USD_STABLECOINS.has(balance.asset_code.toUpperCase())) {
        values.set(key, amount);
        return;
      }
      if (amount === 0) {
        values.set(key, 0);
        return;
      }
      if (opts.xlmUsd == null) return;

      const params = new URLSearchParams({
        source_asset_type: balance.asset_type,
        source_asset_code: balance.asset_code,
        source_asset_issuer: balance.asset_issuer,
        source_amount: balance.balance,
        destination_assets: 'native',
      });
      try {
        const res = await fetchImpl(`${opts.horizonUrl.replace(/\/+$/, '')}/paths/strict-send?${params}`);
        if (!res.ok) return;
        const body = (await res.json()) as { _embedded?: { records?: Array<{ destination_amount: string }> } };
        const best = Math.max(0, ...(body._embedded?.records ?? []).map((r) => Number(r.destination_amount) || 0));
        if (best > 0) values.set(key, best * opts.xlmUsd);
      } catch {
        // No market data — the asset simply shows without a USD value.
      }
    }),
  );
  return values;
}
