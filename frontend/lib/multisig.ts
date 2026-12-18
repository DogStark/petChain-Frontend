import { Keypair, TransactionBuilder, Transaction, Networks, BASE_FEE, Operation, Asset, Horizon } from '@stellar/stellar-sdk';

export interface MultisigConfig {
  threshold: number;
  coSigners: string[];
}

export interface PendingMultisigTx {
  id: string;
  xdr: string;
  signatures: string[];
  requiredSignatures: number;
  status: 'pending' | 'executed' | 'rejected';
  createdAt: string;
  description?: string;
}

export interface SignatureEvent {
  txId: string;
  signer: string;
  action: 'sign' | 'reject' | 'execute';
  timestamp: string;
  txHash?: string;
}

export function validateMultisigConfig(config: MultisigConfig): { valid: boolean; error?: string } {
  if (config.threshold < 1) {
    return { valid: false, error: 'Threshold must be at least 1' };
  }
  if (config.threshold > config.coSigners.length) {
    return { valid: false, error: 'Threshold cannot exceed number of co-signers' };
  }
  if (config.coSigners.length < 2) {
    return { valid: false, error: 'At least 2 co-signers required for multisig' };
  }
  const unique = new Set(config.coSigners);
  if (unique.size !== config.coSigners.length) {
    return { valid: false, error: 'Duplicate co-signers are not allowed' };
  }
  for (const signer of config.coSigners) {
    if (!isValidStellarAddress(signer)) {
      return { valid: false, error: `Invalid Stellar address: ${signer}` };
    }
  }
  return { valid: true };
}

export function isValidStellarAddress(address: string): boolean {
  try {
    Keypair.fromPublicKey(address);
    return true;
  } catch {
    return false;
  }
}

export function buildMultisigSetupTransaction(
  sourceAccount: string,
  config: MultisigConfig,
  networkPassphrase: string = Networks.TESTNET
): Transaction {
  const account = new Horizon.AccountResponse(sourceAccount, '0');
  const builder = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase,
  });

  for (const signer of config.coSigners) {
    builder.addOperation(
      Operation.setOptions({
        signer: { ed25519PublicKey: signer, weight: 1 },
      })
    );
  }

  builder.addOperation(
    Operation.setOptions({
      masterWeight: 1,
      lowThreshold: config.threshold,
      medThreshold: config.threshold,
      highThreshold: config.threshold,
    })
  );

  return builder.setTimeout(300).build();
}

export function addSignatureToTransaction(
  txXdr: string,
  signerSecret: string,
  networkPassphrase: string = Networks.TESTNET
): string {
  const tx = TransactionBuilder.fromXDR(txXdr, networkPassphrase);
  const keypair = Keypair.fromSecret(signerSecret);
  tx.sign(keypair);
  return tx.toXDR();
}

export function countSignatures(txXdr: string, networkPassphrase: string = Networks.TESTNET): number {
  const tx = TransactionBuilder.fromXDR(txXdr, networkPassphrase);
  return tx.signatures.length;
}

export function isReadyToExecute(tx: PendingMultisigTx): boolean {
  return tx.signatures.length >= tx.requiredSignatures && tx.status === 'pending';
}

export function recordSignatureEvent(
  events: SignatureEvent[],
  event: SignatureEvent
): SignatureEvent[] {
  return [...events, event];
}

export function getPendingTransactions(
  transactions: PendingMultisigTx[],
  signerAddress: string
): PendingMultisigTx[] {
  return transactions.filter(
    (tx) =>
      tx.status === 'pending' &&
      !tx.signatures.includes(signerAddress)
  );
}

export function getSignatureProgress(tx: PendingMultisigTx): {
  current: number;
  required: number;
  percentage: number;
} {
  const current = tx.signatures.length;
  const required = tx.requiredSignatures;
  const percentage = required > 0 ? Math.min(100, Math.round((current / required) * 100)) : 0;
  return { current, required, percentage };
}
