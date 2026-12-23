type FetchLike = (input: string) => Promise<{ ok: boolean; json?: () => Promise<unknown>; text?: () => Promise<string> }>;

export interface TomlCurrency {
  code?: string;
  issuer?: string;
  image?: string;
  name?: string;
}

/**
 * Reads the [[CURRENCIES]] tables of a stellar.toml (SEP-1). Only the simple
 * `key = "value"` pairs this feature needs are parsed.
 */
export function parseTomlCurrencies(toml: string): TomlCurrency[] {
  const currencies: TomlCurrency[] = [];
  let current: TomlCurrency | null = null;
  for (const rawLine of toml.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (/^\[\[\s*CURRENCIES\s*\]\]$/i.test(line)) {
      current = {};
      currencies.push(current);
      continue;
    }
    if (line.startsWith('[')) {
      current = null;
      continue;
    }
    if (!current) continue;
    const match = line.match(/^([A-Za-z_]+)\s*=\s*"([^"]*)"/);
    if (!match) continue;
    const key = match[1].toLowerCase();
    if (key === 'code' || key === 'issuer' || key === 'image' || key === 'name') current[key] = match[2];
  }
  return currencies;
}

const logoCache = new Map<string, Promise<string | null>>();

/**
 * Logo for an asset from its issuer's stellar.toml (#1650): issuer account →
 * home_domain → https://<home_domain>/.well-known/stellar.toml → matching
 * [[CURRENCIES]] image. Returns null when unavailable. Results are cached.
 */
export function fetchAssetLogo(
  code: string,
  issuer: string,
  opts: { horizonUrl: string; fetchImpl?: FetchLike },
): Promise<string | null> {
  const key = `${code}:${issuer}`;
  const cached = logoCache.get(key);
  if (cached) return cached;
  const fetchImpl: FetchLike = opts.fetchImpl ?? ((url) => fetch(url));

  const lookup = (async () => {
    try {
      const accountRes = await fetchImpl(`${opts.horizonUrl.replace(/\/+$/, '')}/accounts/${encodeURIComponent(issuer)}`);
      if (!accountRes.ok || !accountRes.json) return null;
      const account = (await accountRes.json()) as { home_domain?: string };
      const domain = account.home_domain?.trim();
      if (!domain || !/^[a-z0-9.-]+$/i.test(domain)) return null;

      const tomlRes = await fetchImpl(`https://${domain}/.well-known/stellar.toml`);
      if (!tomlRes.ok || !tomlRes.text) return null;
      const match = parseTomlCurrencies(await tomlRes.text()).find((c) => c.code === code && c.issuer === issuer);
      const image = match?.image;
      return image && /^https:\/\//i.test(image) ? image : null;
    } catch {
      return null;
    }
  })();
  logoCache.set(key, lookup);
  return lookup;
}

/** Test helper. */
export function clearAssetLogoCache(): void {
  logoCache.clear();
}
