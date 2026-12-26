import fs from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import {
  installWalletAuthOnly,
  installWalletContext,
  installWalletNetworkMock,
  installStatefulStellarTestnet,
  failAccountLookup,
  attachSensitiveMaterialGuard,
  VALID_FIXTURE_PIN,
  SEEDED_WALLET,
  DESTINATION_PUBLIC_KEY,
  STELLAR_SECRET_KEY_RE,
} from './support/mockWallet';

// Never use real pet, medical, contact, wallet, or credential data in fixtures.

/** Opens the wallet page with deterministic auth/wallet/network fixtures. */
async function openWallet(
  page: import('@playwright/test').Page,
  walletOverride?: Partial<typeof SEEDED_WALLET>
) {
  await installWalletContext(page, walletOverride);
  await installWalletNetworkMock(page);
  await page.goto('/wallet');
  await expect(page.getByRole('heading', { name: 'Wallet Management' })).toBeVisible();
}

/** Clicks one of the wallet sidebar tabs, scoped to the <aside> nav. */
async function openTab(page: import('@playwright/test').Page, label: string) {
  await page
    .locator('aside')
    .getByRole('button', { name: new RegExp(`^${label}\\b`) })
    .click();
}

test.describe('Stellar wallet journeys', () => {
  test.describe('Full lifecycle: create, Friendbot fund, backup confirm, balance, sign & send', () => {
    test('creates a wallet, funds via Stellar Testnet Friendbot, confirms backup, and signs a transaction without logging secrets', async ({
      page,
    }) => {
      const testPin = 'St3llar-E2E!Pin';
      const guard = attachSensitiveMaterialGuard(page, [testPin]);

      await installWalletAuthOnly(page);
      const testnet = await installStatefulStellarTestnet(page, {
        paymentDebitAmount: 25,
      });

      await page.goto('/wallet');
      await expect(page.getByRole('heading', { name: 'Wallet Management' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'No Wallets Yet' })).toBeVisible();

      // 1. Wallet creation
      await page.getByRole('button', { name: 'Create Wallet' }).click();
      await expect(page.getByRole('heading', { name: 'Add a Wallet' })).toBeVisible();

      await page.getByLabel('Wallet Name', { exact: true }).fill('E2E Testnet Wallet');
      await page.getByLabel('PIN (min 8 chars)', { exact: true }).fill(testPin);
      await page.getByLabel('Confirm PIN', { exact: true }).fill(testPin);
      await page.getByRole('button', { name: 'Create Wallet', exact: true }).click();

      // Returns to Overview with the newly created wallet selected
      await expect(page.getByRole('heading', { name: 'E2E Testnet Wallet' })).toBeVisible();
      await expect(page.getByText('1 without backup')).toBeVisible();

      // Verify localStorage stores encrypted ciphertext only — never plaintext secret key or PIN
      const rawStorage = await page.evaluate(() => localStorage.getItem('petchain_wallets') ?? '');
      expect(rawStorage).not.toMatch(STELLAR_SECRET_KEY_RE);
      expect(rawStorage).not.toContain(testPin);
      const parsedWallets = JSON.parse(rawStorage);
      expect(parsedWallets).toHaveLength(1);
      const createdPublicKey: string = parsedWallets[0].publicKey;
      expect(createdPublicKey).toMatch(/^G[A-Z2-7]{55}$/);
      expect(parsedWallets[0].backupVerified).toBe(false);

      // 2. Stellar Testnet Friendbot funding & balance display
      await expect(page.getByRole('button', { name: /Fund with Friendbot/i })).toBeVisible();
      await page.getByRole('button', { name: /Fund with Friendbot/i }).click();

      await expect.poll(() => testnet.friendbotRequests.length).toBeGreaterThanOrEqual(1);
      expect(testnet.friendbotRequests[0]).toBe(createdPublicKey);

      // Balance display updates after Friendbot funding (10,000 XLM)
      await expect(page.getByText(/10,000\.00|10000\.00/)).toBeVisible();
      await expect(page.getByText('Sequence')).toBeVisible();

      // 3. Backup export & backup verification confirmation
      await openTab(page, 'Backup');
      await expect(page.getByText('Backup not yet verified')).toBeVisible();

      await page.getByLabel('Enter your PIN to unlock backup', { exact: true }).fill(testPin);
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Export Encrypted Backup', exact: true }).click(),
      ]);

      const downloadPath = await download.path();
      expect(downloadPath).toBeTruthy();
      if (downloadPath) {
        const backupText = await fs.readFile(downloadPath, 'utf-8');
        expect(backupText).not.toMatch(STELLAR_SECRET_KEY_RE);
        expect(backupText).not.toContain(testPin);
        const backupJson = JSON.parse(backupText);
        expect(backupJson.version).toBe(1);
        expect(backupJson.publicKey).toBe(createdPublicKey);
        expect(backupJson.encryptedKey).toBeTruthy();
        expect(backupJson.checksum).toMatch(/^[a-f0-9]{64}$/i);
      }

      await expect(page.getByText(/Backup downloaded/i)).toBeVisible();

      // Confirm backup stored offline -> updates backupVerified to true
      await page
        .getByLabel(/I have securely stored my encrypted backup file and recovery PIN offline/i)
        .check();
      await expect(page.getByText('Backup verified')).toBeVisible();
      await expect(page.getByText('1 without backup')).toHaveCount(0);

      // 4. Transaction signing & broadcast
      await openTab(page, 'Send');
      await expect(page.getByRole('heading', { name: 'Send Payment', level: 2 })).toBeVisible();

      await page.getByLabel('Destination Address').fill(DESTINATION_PUBLIC_KEY);
      await page.getByLabel('Amount').fill('25');
      await page.locator('#tx-memo').fill('Vet clinic checkup');
      await page.getByLabel('Wallet PIN').fill(testPin);

      await page.getByRole('button', { name: 'Send Transaction' }).click();

      // Fee-breakdown confirmation screen
      await expect(page.getByRole('heading', { name: 'Confirm Transaction' })).toBeVisible();
      await expect(page.getByText('Fee Breakdown')).toBeVisible();
      await expect(page.getByText('25')).toBeVisible();
      await expect(page.getByText(DESTINATION_PUBLIC_KEY)).toBeVisible();

      await page.getByRole('button', { name: 'Confirm & Send' }).click();

      // Signed transaction submitted to Horizon
      await expect(page.getByText('Transaction submitted successfully')).toBeVisible();
      expect(testnet.submittedTransactions).toHaveLength(1);
      expect(testnet.submittedTransactions[0].body).toContain('tx=');
      await expect(page.getByText(testnet.submittedTransactions[0].hash)).toBeVisible();
      await expect(page.getByRole('link', { name: /View on Stellar Explorer/i })).toBeVisible();

      // Balance reflects updated post-send balance on Overview
      await openTab(page, 'Overview');
      await expect(page.getByText(/9,975\.00|9975\.00/)).toBeVisible();

      // 5. Sensitive material hygiene check across console, errors, and network
      guard.assertNoSensitiveMaterialLeaked();
    });
  });

  test.describe('Wallet setup', () => {
    test('a wallet without a backup warns the user', async ({ page }) => {
      await openWallet(page, {
        id: 'wallet_unbacked',
        label: 'Unbacked Fixture',
        backupVerified: false,
      });

      await expect(page.getByText('1 without backup')).toBeVisible();
      await expect(page.getByText(/Backup not verified/i)).toBeVisible();
    });

    test('rejects weak and mismatched PINs before creating a wallet', async ({ page }) => {
      await openWallet(page);
      await openTab(page, 'Add Wallet');

      await page.getByLabel('Wallet Name', { exact: true }).fill('Setup Fixture Wallet');
      await page.getByLabel('PIN (min 8 chars)', { exact: true }).fill('12345678');
      await page.getByLabel('Confirm PIN', { exact: true }).fill('12345678');
      await page.getByRole('button', { name: 'Create Wallet', exact: true }).click();

      await expect(
        page.getByText('PIN cannot be numeric-only. Please include letters or special characters.')
      ).toBeVisible();

      await page.getByLabel('PIN (min 8 chars)', { exact: true }).fill('Good-Pass!');
      await page.getByLabel('Confirm PIN', { exact: true }).fill('Different-Pass!');
      await page.getByRole('button', { name: 'Create Wallet', exact: true }).click();
      await expect(page.getByText('PINs do not match.')).toBeVisible();
    });

    test('rejects a malformed secret key during import without logging sensitive input', async ({
      page,
    }) => {
      const guard = attachSensitiveMaterialGuard(page, [VALID_FIXTURE_PIN]);
      await openWallet(page);
      await openTab(page, 'Add Wallet');
      await page.getByRole('button', { name: 'Import Existing' }).click();

      await page.getByLabel('Wallet Name', { exact: true }).fill('Imported Fixture Wallet');
      await page.getByLabel('Secret Key', { exact: true }).fill('not-a-key');
      await page.getByLabel('New PIN (min 8 chars)', { exact: true }).fill(VALID_FIXTURE_PIN);
      await page.getByLabel('Confirm PIN', { exact: true }).fill(VALID_FIXTURE_PIN);
      await page.getByRole('button', { name: 'Import Wallet', exact: true }).click();

      await expect(page.getByText('Invalid Stellar secret key format.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Import Wallet' })).toBeVisible();

      guard.assertNoSensitiveMaterialLeaked();
    });
  });

  test.describe('Wallet backup', () => {
    test('recovers from an incorrect backup PIN without losing state', async ({ page }) => {
      const wrongPin = 'Wrong-Pass!99';
      const guard = attachSensitiveMaterialGuard(page, [wrongPin]);
      await openWallet(page);
      await openTab(page, 'Backup');
      await expect(
        page.getByRole('button', { name: 'Export Encrypted Backup', exact: true })
      ).toBeVisible();

      await page.getByLabel('Enter your PIN to unlock backup', { exact: true }).fill(wrongPin);
      await page.getByRole('button', { name: 'Export Encrypted Backup', exact: true }).click();

      await expect(page.getByText('Incorrect PIN. Please try again.')).toBeVisible();
      await expect(
        page.getByRole('button', { name: 'Export Encrypted Backup', exact: true })
      ).toBeVisible();

      guard.assertNoSensitiveMaterialLeaked();
    });
  });

  test.describe('Wallet recovery', () => {
    test('surfaces a structured error for a malformed backup file', async ({ page }) => {
      await openWallet(page);
      await openTab(page, 'Recovery');
      await expect(page.getByRole('heading', { name: 'Restore from Backup' })).toBeVisible();

      await page.setInputFiles('input[type="file"]', {
        name: 'bad-backup.json',
        mimeType: 'application/json',
        buffer: Buffer.from('not valid json {', 'utf-8'),
      });

      await expect(page.getByText(/not valid json|could not parse json|unexpected token/i)).toBeVisible();
    });

    test('rejects a backup missing required fields', async ({ page }) => {
      await openWallet(page);
      await openTab(page, 'Recovery');

      await page.setInputFiles('input[type="file"]', {
        name: 'incomplete-backup.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ version: 1, label: 'incomplete' }), 'utf-8'),
      });

      await expect(page.getByText('Missing required backup fields.')).toBeVisible();
    });
  });

  test.describe('Transaction signing', () => {
    test('displays seeded balance and requires a PIN to sign a transaction', async ({ page }) => {
      await openWallet(page);
      await expect(page.getByText(/125\.50/)).toBeVisible();

      await openTab(page, 'Send');
      await expect(page.getByRole('heading', { name: 'Send Payment', level: 2 })).toBeVisible();

      await page.getByLabel('Destination Address').fill(DESTINATION_PUBLIC_KEY);
      await page.getByLabel('Amount').fill('10');
      await page.getByRole('button', { name: 'Send Transaction' }).click();

      await expect(page.getByText('PIN is required to sign the transaction.')).toBeVisible();
    });

    test('rejects an invalid destination and an insufficient balance', async ({ page }) => {
      const guard = attachSensitiveMaterialGuard(page, [VALID_FIXTURE_PIN]);
      await openWallet(page);
      await openTab(page, 'Send');

      await page.getByLabel('Destination Address').fill('not-an-address');
      await page.getByLabel('Amount').fill('1');
      await page.getByLabel('Wallet PIN').fill(VALID_FIXTURE_PIN);
      await page.getByRole('button', { name: 'Send Transaction' }).click();
      await expect(page.getByText(/Invalid destination/i)).toBeVisible();

      await page.getByLabel('Destination Address').fill(DESTINATION_PUBLIC_KEY);
      await page.getByLabel('Amount').fill('99999');
      await page.getByRole('button', { name: 'Send Transaction' }).click();
      await expect(page.getByText(/Insufficient balance/i)).toBeVisible();

      guard.assertNoSensitiveMaterialLeaked();
    });
  });

  test.describe('Failure recovery', () => {
    test('recovers cleanly when an account lookup fails (unfunded account)', async ({ page }) => {
      await installWalletContext(page);
      await installWalletNetworkMock(page);
      await failAccountLookup(page);

      await page.goto('/wallet');
      await expect(page.getByRole('heading', { name: 'Wallet Management' })).toBeVisible();

      // The failed lookup must not crash the page; the selected wallet and Friendbot CTA still render.
      await expect(page.getByRole('heading', { name: SEEDED_WALLET.label })).toBeVisible();
      await expect(page.getByRole('button', { name: /Fund with Friendbot/i })).toBeVisible();
    });
  });
});
