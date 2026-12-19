import * as StellarSdk from '@stellar/stellar-sdk';
import { getNetworkPassphrase, getStellarNetwork } from '../blockchain/network';
import type { WalletAccount, WalletBalance } from '../../types/wallet';

export interface MergePreview {
  sourcePublicKey: string;
  destinationPublicKey: string;
  balances: WalletBalance[];
  warnings: string[];
  canMerge: boolean;
}

export interface MergeResult {
  hash: string;
  sourcePublicKey: string;
  destinationPublicKey: string;
  mergedAt: string;
}

const MERGE_AUDIT_KEY = 'petchain_wallet_merge_audit';

function loadAudit(): MergeResult[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(MERGE_AUDIT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveMergeAudit(entry: MergeResult) {
  if (typeof window === 'undefined') return;
  const items = loadAudit();
  items.unshift(entry);
  localStorage.setItem(MERGE_AUDIT_KEY, JSON.stringify(items.slice(0, 50)));
}

export function getMergeAudit(): MergeResult[] {
  return loadAudit();
}

export function previewMerge(source: WalletAccount, destination: WalletAccount, balances: WalletBalance[]): MergePreview {
  const warnings: string[] = [];
  if (source.publicKey === destination.publicKey) warnings.push('Source and destination must be different accounts.');
  if (source.network !== destination.network) warnings.push('Accounts must be on the same Stellar network.');
  const nonNative = balances.filter((b) => b.asset_type !== 'native');
  if (nonNative.length > 0) warnings.push('Non-XLM assets/trustlines detected. Transfer or remove them before merge.');
  const native = balances.find((b) => b.asset_type === 'native');
  if (native && Number(native.balance) <= 1) warnings.push('Source account may not have enough XLM to cover merge fees/reserve.');
  return {
    sourcePublicKey: source.publicKey,
    destinationPublicKey: destination.publicKey,
    balances,
    warnings,
    canMerge: warnings.length === 0,
  };
}

/**
 * Builds and submits an account merge transaction.
 * NOTE: Requires source account to have no trustlines/offers/data entries.
 * Backend broadcast is preferred in production; this uses Horizon directly when configured.
 */
export async function mergeAccount(opts: {
  server: StellarSdk.Horizon.Server;
  source: WalletAccount;
  destinationPublicKey: string;
  sign: (tx: StellarSdk.Transaction) => Promise<StellarSdk.Transaction> | StellarSdk.Transaction;
}): Promise<MergeResult> {
  const account = await opts.server.loadAccount(opts.source.publicKey);
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: getNetworkPassphrase(opts.source.network),
  })
    .addOperation(StellarSdk.Operation.accountMerge({ destination: opts.destinationPublicKey }))
    .setTimeout(30)
    .build();

  const signed = await opts.sign(tx);
  const res = await opts.server.submitTransaction(signed) as { hash: string };
  const result: MergeResult = {
    hash: res.hash,
    sourcePublicKey: opts.source.publicKey,
    destinationPublicKey: opts.destinationPublicKey,
    mergedAt: new Date().toISOString(),
  };
  saveMergeAudit(result);
  return result;
}
