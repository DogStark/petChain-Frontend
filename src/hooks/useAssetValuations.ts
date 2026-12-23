import { useEffect, useState } from 'react';

import { rateAPI } from '../lib/api/rateAPI';
import { getHorizonUrl } from '../lib/blockchain/network';
import { fetchAssetLogo } from '../lib/wallet/assetMetadata';
import { balanceKey, estimateUsdValues } from '../lib/wallet/assetValuation';
import type { WalletBalance, WalletNetwork } from '../types/wallet';

/**
 * Adds an approximate USD value and, where the issuer publishes one, a logo
 * to every balance (#1650). Balances are returned unchanged until data arrives.
 */
export function useAssetValuations(balances: WalletBalance[], network: WalletNetwork): WalletBalance[] {
  const [values, setValues] = useState<Map<string, number>>(new Map());
  const [logos, setLogos] = useState<Map<string, string>>(new Map());
  const signature = balances.map((b) => `${balanceKey(b)}=${b.balance}`).join('|');

  useEffect(() => {
    if (!balances.length) return;
    let active = true;
    const horizonUrl = getHorizonUrl(network);

    (async () => {
      let xlmUsd: number | null = null;
      try {
        xlmUsd = (await rateAPI.getXLMRate()).priceUSD ?? null;
      } catch {
        xlmUsd = null;
      }
      const estimated = await estimateUsdValues(balances, { horizonUrl, xlmUsd });
      if (active) setValues(estimated);
    })();

    (async () => {
      const found = new Map<string, string>();
      await Promise.all(
        balances
          .filter((b) => b.asset_code && b.asset_issuer)
          .map(async (b) => {
            const logo = await fetchAssetLogo(b.asset_code!, b.asset_issuer!, { horizonUrl });
            if (logo) found.set(balanceKey(b), logo);
          }),
      );
      if (active) setLogos(found);
    })();

    return () => {
      active = false;
    };
    // signature captures every balance change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, network]);

  return balances.map((b) => {
    const key = balanceKey(b);
    return {
      ...b,
      ...(values.has(key) ? { fiatValue: values.get(key) } : {}),
      ...(logos.has(key) ? { logoUrl: logos.get(key) } : {}),
    };
  });
}
