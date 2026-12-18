import type { Page, Route } from '@playwright/test';

/**
 * Deterministic fixtures for the Stellar wallet e2e journey. Never real pet,
 * medical, contact, wallet, or credential data.
 */
export const WALLET_USER = {
  id: 'user_wallet_e2e_1',
  email: 'wallet.pet.owner@example.test',
  firstName: 'Nia',
  lastName: 'Example',
  emailVerified: true,
  phoneVerified: false,
  isVerified: true,
  isActive: true,
  role: 'user',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export const WALLET_TOKENS = {
  accessToken: 'e2e-wallet-access-token',
  refreshToken: 'e2e-wallet-refresh-token',
};

export const VALID_FIXTURE_PIN = 'R1ght-Pass!';

/** Valid Stellar public key (Ed25519 strkey checksum-valid) used as a test destination. */
export const DESTINATION_PUBLIC_KEY =
  'GAIH3ULLFQ4DGSECF2AR555KZ4KNDGEKN4AFI4SU2M7B43NQNBOZVCCX';

/**
 * A structurally valid wallet record that passes the `isValidWalletRecords`
 * guard in `walletService`. The encrypted key/iv/salt are fixture values only —
 * the wallet page does not need them decrypted for rendering.
 */
export const SEEDED_WALLET = {
  id: 'wallet_e2e_1',
  publicKey: 'GAIH3ULLFQ4DGSECF2AR555KZ4KNDGEKN4AFI4SU2M7B43NQNBOZVCCX',
  encryptedSecretKey: 'fixture-encrypted-key',
  iv: 'fixture-iv',
  salt: 'fixture-salt',
  label: 'Nia Fixture Wallet',
  type: 'standard',
  network: 'TESTNET',
  createdAt: '2026-01-02T00:00:00.000Z',
  backupVerified: true,
};

/**
 * Horizon `/accounts/{publicKey}` payload used by `walletService.fetchAccountData`.
 * A native XLM balance of 125.5 lets the send form exercise balance-aware
 * validation (sufficient vs insufficient) without a live network.
 */
export const ACCOUNT_PAYLOAD = {
  id: SEEDED_WALLET.publicKey,
  account_id: SEEDED_WALLET.publicKey,
  sequence: '123456',
  balances: [
    { balance: '125.5000000', asset_type: 'native' },
  ],
  signers: [{ key: SEEDED_WALLET.publicKey, weight: 1 }],
  thresholds: { low_threshold: 1, med_threshold: 2, high_threshold: 2 },
  subentry_count: 0,
  last_modified_ledger: 1,
};

/** Horizon `/fee_stats` payload used by `walletService.estimateFee`. */
export const FEE_STATS_PAYLOAD = {
  last_ledger: '1',
  last_ledger_base_fee: '100',
  ledger_capacity_usage: 0.1,
  fee_charged: { min: '100', mode: '200', p90: '300' },
  max_fee: { min: '100', mode: '200', p90: '300' },
  fee_charged_min: '100',
  max_fee_min: '100',
};

/** Regex matching a Stellar Ed25519 secret seed (56-char base32 starting with S). */
export const STELLAR_SECRET_KEY_RE = /\bS[A-Z2-7]{55}\b/;

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });

const HORIZON_ACCOUNT_RE = /\/accounts\/([A-Z0-9]{56})/;

function buildHorizonAccountPayload(publicKey: string, balance: number, sequence: number) {
  return {
    id: publicKey,
    account_id: publicKey,
    sequence: String(sequence),
    balances: [{ balance: balance.toFixed(7), asset_type: 'native' }],
    signers: [{ key: publicKey, weight: 1 }],
    thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 },
    subentry_count: 0,
    last_modified_ledger: 1001,
  };
}

/**
 * Seeds only the auth localStorage keys (no pre-existing wallet) so E2E tests
 * can exercise creating a brand-new Stellar wallet from scratch.
 */
export async function installWalletAuthOnly(page: Page) {
  await page.addInitScript(() => {
    localStorage.removeItem('petchain_wallets');
  });
  await page.route('**/api/v1/auth/session', (route) =>
    json(route, 200, { user: WALLET_USER })
  );
  await page.route('**/api/v1/auth/refresh', (route) =>
    json(route, 200, { user: WALLET_USER })
  );
}

/**
 * Seeds the auth session mock + wallet localStorage keys the page reads on
 * mount, so the `useWallet` hook renders a pre-existing wallet and the
 * `useAuth` gate passes without any real authentication or network round-trip.
 */
export async function installWalletContext(page: Page, walletOverride?: Partial<typeof SEEDED_WALLET>) {
  const wallet = { ...SEEDED_WALLET, ...walletOverride };
  await page.addInitScript(
    ({ w }) => {
      localStorage.setItem('petchain_wallets', JSON.stringify([w]));
    },
    { w: wallet }
  );
  await page.route('**/api/v1/auth/session', (route) =>
    json(route, 200, { user: WALLET_USER })
  );
  await page.route('**/api/v1/auth/refresh', (route) =>
    json(route, 200, { user: WALLET_USER })
  );
}

/**
 * Intercepts the Stellar network boundary the wallet touches (Horizon account
 * lookups, fee stats, and the testnet friendbot) so tests are deterministic and
 * never hit a live network.
 */
export async function installWalletNetworkMock(page: Page) {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());

    if (HORIZON_ACCOUNT_RE.test(url.pathname)) {
      await json(route, 200, ACCOUNT_PAYLOAD);
      return;
    }

    if (url.pathname.endsWith('/fee_stats')) {
      await json(route, 200, FEE_STATS_PAYLOAD);
      return;
    }

    if (url.hostname === 'friendbot.stellar.org') {
      await json(route, 200, {
        hash: 'fixture-fund-hash',
        successful: true,
      });
      return;
    }

    if (url.pathname.startsWith('/api/v1/wallets')) {
      await json(route, 200, { ok: true });
      return;
    }

    await route.fallback();
  });
}

export interface StatefulTestnetTracker {
  friendbotRequests: string[];
  submittedTransactions: Array<{ body: string; hash: string }>;
  accountBalances: Map<string, number>;
}

/**
 * Installs a stateful Stellar Testnet + Friendbot harness for full lifecycle
 * E2E tests (create -> friendbot fund -> balance display -> sign & send).
 *
 * When `E2E_STELLAR_LIVE=1` is set in the environment, requests to
 * `friendbot.stellar.org` and `horizon-testnet.stellar.org` pass through to
 * the live Stellar Testnet; otherwise a deterministic in-memory Testnet mock
 * simulates Friendbot funding (10,000 XLM) and Horizon transaction submission
 * so CI runs reliably without external testnet outages or rate limits.
 */
export async function installStatefulStellarTestnet(
  page: Page,
  options: {
    initialFundedAccounts?: Record<string, number>;
    paymentDebitAmount?: number;
  } = {}
): Promise<StatefulTestnetTracker> {
  const isLive = process.env.E2E_STELLAR_LIVE === '1';
  const accountBalances = new Map<string, number>(
    Object.entries(options.initialFundedAccounts ?? {})
  );
  const accountSequences = new Map<string, number>();
  const friendbotRequests: string[] = [];
  const submittedTransactions: Array<{ body: string; hash: string }> = [];

  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());

    // Intercept backend wallet registration / auth profile probes cleanly
    if (url.pathname.startsWith('/api/v1/wallets')) {
      await json(route, 201, { id: 'server_wallet_e2e', ok: true });
      return;
    }

    if (url.hostname === 'friendbot.stellar.org') {
      const addr = url.searchParams.get('addr') ?? '';
      friendbotRequests.push(addr);

      if (isLive) {
        await route.continue();
        return;
      }

      if (!addr || !addr.startsWith('G')) {
        await json(route, 400, { detail: 'Invalid address' });
        return;
      }

      accountBalances.set(addr, 10000);
      accountSequences.set(addr, 1000001);
      await json(route, 200, {
        hash: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
        successful: true,
      });
      return;
    }

    if (url.hostname === 'horizon-testnet.stellar.org') {
      if (isLive) {
        await route.continue();
        return;
      }

      if (url.pathname.endsWith('/fee_stats')) {
        await json(route, 200, FEE_STATS_PAYLOAD);
        return;
      }

      const acctMatch = url.pathname.match(HORIZON_ACCOUNT_RE);
      if (acctMatch && req.method() === 'GET') {
        const pubKey = acctMatch[1];
        if (!accountBalances.has(pubKey)) {
          await json(route, 404, { title: 'Resource Missing', status: 404 });
          return;
        }
        const bal = accountBalances.get(pubKey) ?? 0;
        const seq = accountSequences.get(pubKey) ?? 1000001;
        await json(route, 200, buildHorizonAccountPayload(pubKey, bal, seq));
        return;
      }

      if (url.pathname.endsWith('/transactions') && req.method() === 'POST') {
        const postBody = req.postData() ?? '';
        const hash = `e2e${String(submittedTransactions.length + 1).padStart(2, '0')}abcdef0123456789abcdef0123456789abcdef0123456789abcdef01234`;
        submittedTransactions.push({ body: postBody, hash });

        // Decrement the first funded account balance so balance refresh shows updated state
        const debit = options.paymentDebitAmount ?? 25;
        for (const [pubKey, currentBal] of accountBalances.entries()) {
          accountBalances.set(pubKey, Math.max(0, currentBal - debit));
          accountSequences.set(pubKey, (accountSequences.get(pubKey) ?? 1000001) + 1);
          break;
        }

        await json(route, 200, {
          hash,
          ledger: 500001,
          successful: true,
          envelope_xdr: 'AAAAAg==',
          result_xdr: 'AAAAAAAAAGQ=',
        });
        return;
      }
    }

    await route.fallback();
  });

  return { friendbotRequests, submittedTransactions, accountBalances };
}

/**
 * Fail a Horizon account lookup with a 404 for the seeded public key, so a
 * specific test can assert the "Account not funded yet" recovery path.
 */
export function failAccountLookup(page: Page) {
  return page.route(HORIZON_ACCOUNT_RE, (route) =>
    json(route, 404, { title: 'Resource Missing', status: 404 })
  );
}

/**
 * Monitors browser console messages, uncaught errors, and outgoing network
 * payloads to guarantee sensitive key material (Stellar secret keys, raw PINs)
 * is NEVER logged or transmitted during E2E test execution.
 */
export function attachSensitiveMaterialGuard(page: Page, sensitiveStrings: string[] = []) {
  const consoleEntries: string[] = [];
  const pageErrors: string[] = [];
  const networkPayloads: string[] = [];

  page.on('console', (msg) => {
    consoleEntries.push(msg.text());
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  page.on('request', (req) => {
    networkPayloads.push(req.url());
    const data = req.postData();
    if (data) networkPayloads.push(data);
  });

  return {
    assertNoSensitiveMaterialLeaked(extraSecrets: string[] = []) {
      const secrets = [...sensitiveStrings, ...extraSecrets].filter(Boolean);
      const allSources = [
        ...consoleEntries.map((text) => ({ source: 'console', text })),
        ...pageErrors.map((text) => ({ source: 'pageerror', text })),
        ...networkPayloads.map((text) => ({ source: 'network', text })),
      ];

      for (const { source, text } of allSources) {
        if (STELLAR_SECRET_KEY_RE.test(text)) {
          throw new Error(
            `Sensitive Stellar secret key pattern detected in ${source} output (redacted).`
          );
        }
        for (const secret of secrets) {
          if (text.includes(secret)) {
            throw new Error(
              `Sensitive wallet credential detected in ${source} output (redacted).`
            );
          }
        }
      }
    },
  };
}
