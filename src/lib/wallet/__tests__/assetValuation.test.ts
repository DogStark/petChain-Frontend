import { estimateUsdValues } from '../assetValuation';
import { clearAssetLogoCache, fetchAssetLogo, parseTomlCurrencies } from '../assetMetadata';
import type { WalletBalance } from '../../../types/wallet';

const ISSUER = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
const PET_ISSUER = 'GBPETISSUERAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

const balances: WalletBalance[] = [
  { asset_type: 'native', balance: '100.0000000' },
  { asset_type: 'credit_alphanum4', asset_code: 'USDC', asset_issuer: ISSUER, balance: '25.5000000' },
  { asset_type: 'credit_alphanum12', asset_code: 'PETTOKEN', asset_issuer: PET_ISSUER, balance: '10.0000000' },
  { asset_type: 'credit_alphanum4', asset_code: 'NOMKT', asset_issuer: PET_ISSUER, balance: '3.0000000' },
];

describe('estimateUsdValues (#1650)', () => {
  it('values XLM by rate, stablecoins 1:1 and other assets via the DEX path to XLM', async () => {
    const fetchImpl = jest.fn(async (url: string) => {
      if (url.includes('source_asset_code=PETTOKEN')) {
        return { ok: true, json: async () => ({ _embedded: { records: [{ destination_amount: '40.0' }, { destination_amount: '42.0' }] } }) };
      }
      return { ok: true, json: async () => ({ _embedded: { records: [] } }) };
    });

    const values = await estimateUsdValues(balances, { horizonUrl: 'https://horizon.test/', xlmUsd: 0.1, fetchImpl });

    expect(values.get('native')).toBeCloseTo(10);
    expect(values.get(`USDC:${ISSUER}`)).toBeCloseTo(25.5);
    expect(values.get(`PETTOKEN:${PET_ISSUER}`)).toBeCloseTo(4.2);
    expect(values.has(`NOMKT:${PET_ISSUER}`)).toBe(false);
    const petCall = fetchImpl.mock.calls.find(([url]) => url.includes('PETTOKEN'))![0];
    expect(petCall).toMatch(/^https:\/\/horizon\.test\/paths\/strict-send\?/);
    expect(petCall).toContain('destination_assets=native');
  });

  it('still values stablecoins when the XLM rate is unavailable', async () => {
    const values = await estimateUsdValues(balances, { horizonUrl: 'https://h', xlmUsd: null, fetchImpl: jest.fn() });
    expect(values.has('native')).toBe(false);
    expect(values.get(`USDC:${ISSUER}`)).toBeCloseTo(25.5);
  });
});

describe('asset logos from stellar.toml (#1650)', () => {
  beforeEach(() => clearAssetLogoCache());

  const TOML = `
VERSION="2.0.0"
[DOCUMENTATION]
ORG_NAME="Pet Co"

[[CURRENCIES]]
code="OTHER"
issuer="${ISSUER}"
image="https://petco.example/other.png"

[[CURRENCIES]]
code = "PETTOKEN"
issuer = "${PET_ISSUER}"
name = "Pet Token"
image = "https://petco.example/pet.png"
`;

  it('parses CURRENCIES entries', () => {
    expect(parseTomlCurrencies(TOML)).toEqual([
      { code: 'OTHER', issuer: ISSUER, image: 'https://petco.example/other.png' },
      { code: 'PETTOKEN', issuer: PET_ISSUER, name: 'Pet Token', image: 'https://petco.example/pet.png' },
    ]);
  });

  it("follows the issuer's home_domain to its stellar.toml image", async () => {
    const fetchImpl = jest.fn(async (url: string) =>
      url.includes('/accounts/')
        ? { ok: true, json: async () => ({ home_domain: 'petco.example' }) }
        : { ok: true, text: async () => TOML },
    );

    await expect(fetchAssetLogo('PETTOKEN', PET_ISSUER, { horizonUrl: 'https://h', fetchImpl })).resolves.toBe(
      'https://petco.example/pet.png',
    );
    expect(fetchImpl).toHaveBeenCalledWith('https://petco.example/.well-known/stellar.toml');
  });

  it('returns null when the issuer has no home domain', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: true, json: async () => ({}) }));
    await expect(fetchAssetLogo('PETTOKEN', PET_ISSUER, { horizonUrl: 'https://h', fetchImpl })).resolves.toBeNull();
  });
});
