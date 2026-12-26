/**
 * WalletService (walletService)
 *
 * Responsibility: local-first Stellar wallet lifecycle manager.
 *
 * Boundary contract:
 *   ✅ Key generation — produces Ed25519 Stellar keypairs via stellar-sdk.
 *   ✅ Local encryption — stores only AES-256-GCM ciphertext in localStorage
 *      under 'petchain_wallets'. The plaintext secret key is NEVER persisted.
 *   ✅ Wallet CRUD — create, read (from localStorage), update label, delete.
 *   ✅ PIN verification with exponential back-off against brute force.
 *   ✅ Horizon interactions — balance / account data, fee stats, transaction
 *      submission, multi-sig setup.
 *   ✅ Backup & recovery — local encrypted file export/import with SHA-256
 *      checksum tamper detection.
 *   ✅ Testnet funding via Friendbot.
 *
 *   ❌ NOT responsible for HTTP transport to the PetChain backend — that
 *      belongs to walletAPI (src/lib/api/walletAPI.ts). walletService calls
 *      walletAPI.registerWallet() as a fire-and-forget side-effect only.
 *   ❌ NOT responsible for balance polling with caching — that belongs to
 *      walletBalanceService (src/services/walletBalance.ts).
 *   ❌ NOT responsible for React state management — that belongs to the
 *      useWallet hook (src/hooks/useWallet.ts).
 */
import * as StellarSdk from '@stellar/stellar-sdk';

import { encryptSecretKey, decryptSecretKey, computeChecksum } from './walletCrypto';
import {
  getStellarNetwork,
  getHorizonUrl,
  getNetworkPassphrase,
  getNetworkConfigFor,
  isWalletNetworkActive,
} from '../blockchain/network';
import { walletAPI } from '../api/walletAPI';
import type {
  WalletAccount,
  WalletBalance,
  WalletMonitoringData,
  MultiSigConfig,
  WalletTransaction,
  BroadcastResult,
  BackupData,
  FeeEstimate,
  WalletNetwork,
} from '../../types/wallet';

function generateWalletUuid(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const STORAGE_KEY = 'petchain_wallets';

function isValidWalletRecords(data: unknown): data is WalletAccount[] {
  if (!Array.isArray(data)) return false;
  return data.every(
    (item) =>
      typeof item === 'object' &&
      item !== null &&
      typeof item.id === 'string' &&
      typeof item.publicKey === 'string' &&
      typeof item.encryptedSecretKey === 'string' &&
      typeof item.iv === 'string' &&
      typeof item.salt === 'string' &&
      typeof item.label === 'string' &&
      (item.type === 'standard' || item.type === 'multisig') &&
      (item.network === 'TESTNET' || item.network === 'PUBLIC') &&
      typeof item.createdAt === 'string' &&
      typeof item.backupVerified === 'boolean'
  );
}

function getNetwork(): WalletNetwork {
  return getStellarNetwork();
}

type StellarSubmitTransactionResponse = {
  hash: string;
  ledger?: number;
  successful?: boolean;
  envelope_xdr?: string;
  result_xdr?: string;
};

export class WalletService {
  private network: WalletNetwork;
  private server: StellarSdk.Horizon.Server;
  private pinAttempts: Map<string, { count: number; lastAttemptTime: number }> = new Map();
  private serverCache: Map<WalletNetwork, StellarSdk.Horizon.Server> = new Map();

  constructor() {
    this.network = getNetwork();
    this.server = new StellarSdk.Horizon.Server(getHorizonUrl(this.network));
    this.serverCache.set(this.network, this.server);
  }

  private getServerFor(network: WalletNetwork): StellarSdk.Horizon.Server {
    if (!this.serverCache.has(network)) {
      this.serverCache.set(network, new StellarSdk.Horizon.Server(getHorizonUrl(network)));
    }
    return this.serverCache.get(network)!;
  }

  // ─── Key Generation ──────────────────────────────────────────────────────────

  generateKeypair(): { publicKey: string; secretKey: string } {
    const keypair = StellarSdk.Keypair.random();
    return { publicKey: keypair.publicKey(), secretKey: keypair.secret() };
  }

  private normalizeBroadcastResult(result: StellarSubmitTransactionResponse): BroadcastResult {
    return {
      hash: result.hash,
      ledger: result.ledger ?? 0,
      successful: result.successful !== false,
      envelopeXdr: result.envelope_xdr ?? '',
      resultXdr: result.result_xdr ?? '',
    };
  }

  // ─── Wallet CRUD ─────────────────────────────────────────────────────────────

  async createWallet(label: string, pin: string): Promise<WalletAccount> {
    const { publicKey, secretKey } = this.generateKeypair();
    const { encryptedKey, iv, salt } = await encryptSecretKey(secretKey, pin);

    const wallet: WalletAccount = {
      id: `wallet_${generateWalletUuid()}`,
      publicKey,
      encryptedSecretKey: encryptedKey,
      iv,
      salt,
      label,
      type: 'standard',
      network: this.network,
      createdAt: new Date().toISOString(),
      backupVerified: false,
    };

    this.persistWallet(wallet);

    // Register the public key with the backend (fire-and-forget; never sends secret key)
    walletAPI.registerWallet(publicKey, label, this.network).catch((err) => {
      console.warn('Failed to register wallet with backend:', err);
    });

    return wallet;
  }

  getWallets(): WalletAccount[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!isValidWalletRecords(parsed)) {
        console.warn('Corrupted wallet data detected in localStorage. Clearing.');
        localStorage.removeItem(STORAGE_KEY);
        return [];
      }
      return parsed;
    } catch {
      return [];
    }
  }

  getWallet(id: string): WalletAccount | null {
    return this.getWallets().find((w) => w.id === id) ?? null;
  }

  persistWallet(wallet: WalletAccount): void {
    const wallets = this.getWallets();
    const idx = wallets.findIndex((w) => w.id === wallet.id);
    if (idx >= 0) {
      wallets[idx] = wallet;
    } else {
      wallets.push(wallet);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(wallets));
  }

  deleteWallet(id: string): void {
    const wallets = this.getWallets().filter((w) => w.id !== id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(wallets));
  }

  markBackupVerified(id: string): void {
    const wallet = this.getWallet(id);
    if (wallet) this.persistWallet({ ...wallet, backupVerified: true });
  }

  // ─── PIN / Key Helpers ────────────────────────────────────────────────────────

  async decryptKey(wallet: WalletAccount, pin: string): Promise<string> {
    return decryptSecretKey(wallet.encryptedSecretKey, wallet.iv, wallet.salt, pin);
  }

  async verifyPin(wallet: WalletAccount, pin: string): Promise<boolean> {
    const attempts = this.pinAttempts.get(wallet.id) || { count: 0, lastAttemptTime: 0 };
    const now = Date.now();
    const timeSinceLastAttempt = now - attempts.lastAttemptTime;

    if (attempts.count > 0) {
      const delayMs = Math.min(1000 * Math.pow(2, Math.min(attempts.count - 1, 5)), 30000);
      if (timeSinceLastAttempt < delayMs) {
        await new Promise(resolve => setTimeout(resolve, delayMs - timeSinceLastAttempt));
      }
    }

    try {
      await this.decryptKey(wallet, pin);
      this.pinAttempts.delete(wallet.id);
      return true;
    } catch {
      attempts.count++;
      attempts.lastAttemptTime = Date.now();
      this.pinAttempts.set(wallet.id, attempts);
      return false;
    }
  }

  // ─── Balance Monitoring ───────────────────────────────────────────────────────

  async fetchAccountData(publicKey: string, network?: WalletNetwork): Promise<WalletMonitoringData> {
    const targetNetwork = network || this.network;
    const server = this.getServerFor(targetNetwork);
    const account = await server.loadAccount(publicKey);
    return {
      publicKey,
      balances: account.balances as WalletBalance[],
      sequence: account.sequence,
      signers: account.signers.map((s) => ({ publicKey: s.key, weight: s.weight })),
      thresholds: {
        low_threshold: account.thresholds.low_threshold,
        med_threshold: account.thresholds.med_threshold,
        high_threshold: account.thresholds.high_threshold,
      },
      lastFetched: new Date().toISOString(),
    };
  }

  // ─── Fee Estimation ───────────────────────────────────────────────────────────

  async estimateFee(): Promise<FeeEstimate> {
    try {
      const stats = await this.server.feeStats();
      return {
        base: stats.fee_charged.min,
        recommended: stats.fee_charged.mode,
        high: stats.fee_charged.p90,
      };
    } catch {
      return {
        base: StellarSdk.BASE_FEE,
        recommended: StellarSdk.BASE_FEE,
        high: StellarSdk.BASE_FEE,
      };
    }
  }

  // ─── Transaction Signing & Broadcasting ──────────────────────────────────────

  async sendPayment(
    wallet: WalletAccount,
    pin: string,
    tx: WalletTransaction,
    /** Optional idempotency key generated by the hook layer.
     *  Stored for logging / future server-side header forwarding. */
    _idempotencyKey?: string
  ): Promise<BroadcastResult> {
    // Never mix testnet and mainnet assets: a wallet created on another network
    // must not be able to sign payments against the currently configured network.
    if (!isWalletNetworkActive(wallet.network)) {
      throw new Error(
        `Cannot send from a ${wallet.network} wallet while the app is configured for ${getStellarNetwork()}. ` +
          'Restore or create the wallet on the active network before sending.'
      );
    }

    const secretKey = await this.decryptKey(wallet, pin);
    const keypair = StellarSdk.Keypair.fromSecret(secretKey);
    const server = this.getServerFor(wallet.network);
    const account = await server.loadAccount(wallet.publicKey);

    const asset =
      tx.asset === 'XLM'
        ? StellarSdk.Asset.native()
        : (() => {
            const [code, issuer] = tx.asset.split(':');
            return new StellarSdk.Asset(code, issuer);
          })();

    const builder = new StellarSdk.TransactionBuilder(account, {
      fee: tx.fee ?? StellarSdk.BASE_FEE,
      networkPassphrase: getNetworkPassphrase(wallet.network),
    }).addOperation(
      StellarSdk.Operation.payment({
        destination: tx.destination,
        asset,
        amount: tx.amount,
      })
    );

    if (tx.memo) builder.addMemo(StellarSdk.Memo.text(tx.memo));

    const transaction = builder.setTimeout(30).build();
    transaction.sign(keypair);
    const result = await server.submitTransaction(transaction) as StellarSubmitTransactionResponse;

    return this.normalizeBroadcastResult(result);
  }

  // ─── Trustlines (#1650) ────────────────────────────────────────────────────────

  /**
   * Adds (or updates the limit of) a trustline so the wallet can hold an asset.
   * `limit` is optional; Stellar uses the maximum when omitted.
   */
  async addTrustline(
    wallet: WalletAccount,
    pin: string,
    assetCode: string,
    issuer: string,
    limit?: string
  ): Promise<BroadcastResult> {
    if (!isWalletNetworkActive(wallet.network)) {
      throw new Error(
        `Cannot change trustlines for a ${wallet.network} wallet while the app is configured for ${getStellarNetwork()}.`
      );
    }
    const code = assetCode.trim();
    if (!/^[a-zA-Z0-9]{1,12}$/.test(code)) {
      throw new Error('Asset code must be 1–12 letters or digits.');
    }
    if (!StellarSdk.StrKey.isValidEd25519PublicKey(issuer.trim())) {
      throw new Error('Issuer must be a valid Stellar public key (G...).');
    }

    const secretKey = await this.decryptKey(wallet, pin);
    const keypair = StellarSdk.Keypair.fromSecret(secretKey);
    const server = this.getServerFor(wallet.network);
    const account = await server.loadAccount(wallet.publicKey);

    const transaction = new StellarSdk.TransactionBuilder(account, {
      fee: StellarSdk.BASE_FEE,
      networkPassphrase: getNetworkPassphrase(wallet.network),
    })
      .addOperation(
        StellarSdk.Operation.changeTrust({
          asset: new StellarSdk.Asset(code, issuer.trim()),
          ...(limit ? { limit } : {}),
        })
      )
      .setTimeout(30)
      .build();
    transaction.sign(keypair);
    const result = (await server.submitTransaction(transaction)) as StellarSubmitTransactionResponse;
    return this.normalizeBroadcastResult(result);
  }

  // ─── Multi-Signature Setup ────────────────────────────────────────────────────

  async setupMultiSig(
    wallet: WalletAccount,
    pin: string,
    config: MultiSigConfig
  ): Promise<BroadcastResult> {
    const secretKey = await this.decryptKey(wallet, pin);
    const keypair = StellarSdk.Keypair.fromSecret(secretKey);
    const server = this.getServerFor(wallet.network);
    const account = await server.loadAccount(wallet.publicKey);

    const builder = new StellarSdk.TransactionBuilder(account, {
      fee: StellarSdk.BASE_FEE,
      networkPassphrase: getNetworkPassphrase(wallet.network),
    });

    // Set master weight and thresholds in one operation
    builder.addOperation(
      StellarSdk.Operation.setOptions({
        masterWeight: config.masterWeight,
        lowThreshold: config.lowThreshold,
        medThreshold: config.medThreshold,
        highThreshold: config.highThreshold,
      })
    );

    // Add each co-signer as its own operation
    for (const signer of config.signers) {
      builder.addOperation(
        StellarSdk.Operation.setOptions({
          signer: { ed25519PublicKey: signer.publicKey, weight: signer.weight },
        })
      );
    }

    const transaction = builder.setTimeout(30).build();
    transaction.sign(keypair);
    const result = await server.submitTransaction(transaction) as StellarSubmitTransactionResponse;

    // Persist updated wallet type
    this.persistWallet({ ...wallet, type: 'multisig' });

    return this.normalizeBroadcastResult(result);
  }

  async removeSigner(
    wallet: WalletAccount,
    pin: string,
    signerPublicKey: string
  ): Promise<BroadcastResult> {
    const secretKey = await this.decryptKey(wallet, pin);
    const keypair = StellarSdk.Keypair.fromSecret(secretKey);
    const server = this.getServerFor(wallet.network);
    const account = await server.loadAccount(wallet.publicKey);

    const transaction = new StellarSdk.TransactionBuilder(account, {
      fee: StellarSdk.BASE_FEE,
      networkPassphrase: getNetworkPassphrase(wallet.network),
    })
      .addOperation(
        StellarSdk.Operation.setOptions({
          signer: { ed25519PublicKey: signerPublicKey, weight: 0 }, // weight 0 = remove
        })
      )
      .setTimeout(30)
      .build();

    transaction.sign(keypair);
    const result = await server.submitTransaction(transaction) as StellarSubmitTransactionResponse;

    return this.normalizeBroadcastResult(result);
  }

  async importWallet(secretKey: string, label: string, pin: string): Promise<WalletAccount> {
    const keypair = StellarSdk.Keypair.fromSecret(secretKey);
    const publicKey = keypair.publicKey();

    const existing = this.getWallets().find((w) => w.publicKey === publicKey);
    if (existing) {
      throw new Error(`This wallet is already added as "${existing.label}".`);
    }

    const { encryptedKey, iv, salt } = await encryptSecretKey(secretKey, pin);

    const wallet: WalletAccount = {
      id: `wallet_${generateWalletUuid()}`,
      publicKey,
      encryptedSecretKey: encryptedKey,
      iv,
      salt,
      label,
      type: 'standard',
      network: this.network,
      createdAt: new Date().toISOString(),
      backupVerified: false,
    };

    this.persistWallet(wallet);
    return wallet;
  }

  // ─── Backup & Recovery ────────────────────────────────────────────────────────

  async exportBackup(wallet: WalletAccount, pin: string): Promise<BackupData> {
    // Verify PIN before exporting
    await this.decryptKey(wallet, pin);

    const payload = {
      version: 1,
      publicKey: wallet.publicKey,
      encryptedKey: wallet.encryptedSecretKey,
      iv: wallet.iv,
      salt: wallet.salt,
      network: wallet.network,
      label: wallet.label,
      createdAt: wallet.createdAt,
    };

    const checksum = await computeChecksum(JSON.stringify(payload));
    return { ...payload, checksum };
  }

  async importBackup(backup: BackupData, pin: string): Promise<WalletAccount> {
    // Verify integrity checksum
    const { checksum, ...payload } = backup;
    const expected = await computeChecksum(JSON.stringify(payload));
    if (checksum !== expected) {
      throw new Error('Backup file is corrupted or has been tampered with.');
    }

    // Verify PIN decrypts correctly
    await decryptSecretKey(backup.encryptedKey, backup.iv, backup.salt, pin);

    const existing = this.getWallets().find((w) => w.publicKey === backup.publicKey);
    if (existing) {
      throw new Error(`This wallet is already added as "${existing.label}".`);
    }
    const backupNetwork = backup.network as WalletNetwork;
    if (backupNetwork !== this.network) {
      console.warn(
        `Importing wallet from ${backupNetwork} network while app is configured for ${this.network}. ` +
        `Wallet will be routed to the correct Horizon server based on its network.`
      );
    }

    const wallet: WalletAccount = {
      id: `wallet_${generateWalletUuid()}`,
      publicKey: backup.publicKey,
      encryptedSecretKey: backup.encryptedKey,
      iv: backup.iv,
      salt: backup.salt,
      label: backup.label,
      type: 'standard',
      network: backupNetwork,
      createdAt: backup.createdAt,
      backupVerified: true,
    };

    this.persistWallet(wallet);

    // Register the restored public key with the backend (fire-and-forget; never sends secret key)
    walletAPI.registerWallet(backup.publicKey, backup.label, backupNetwork).catch((err) => {
      console.warn('Failed to register imported wallet with backend:', err);
    });

    return wallet;
  }

  // ─── Testnet Funding ──────────────────────────────────────────────────────────

  async fundTestnetAccount(publicKey: string, network?: WalletNetwork): Promise<void> {
    const targetNetwork = network || this.network;
    if (targetNetwork !== 'TESTNET') {
      throw new Error('Friendbot is only available on Testnet.');
    }
    const friendbotUrl = getNetworkConfigFor('TESTNET').friendbotUrl;
    let res: Response;
    try {
      res = await fetch(`${friendbotUrl}?addr=${encodeURIComponent(publicKey)}`);
    } catch {
      throw new Error('Friendbot is unavailable right now. Please try again later.');
    }
    if (res.status >= 500) {
      throw new Error('Friendbot is unavailable right now. Please try again later.');
    }
    if (!res.ok) {
      throw new Error('Friendbot funding failed. The account may already be funded.');
    }
  }
}

export const walletService = new WalletService();
export default walletService;
