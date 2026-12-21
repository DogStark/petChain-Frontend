import React, { useState, useMemo } from 'react';
import WalletAddressQR from './WalletAddressQR';
import {
  Copy,
  RefreshCw,
  ExternalLink,
  AlertTriangle,
  CheckCircle,
  Wallet,
  Plus,
  Eye,
  EyeOff,
} from 'lucide-react';
import type { WalletAccount, WalletMonitoringData } from '../../types/wallet';
import { formatBalance } from '../../utils/formatCurrency';
import ConfirmationDialog from './ConfirmationDialog';
import WalletAssetList from './WalletAssetList';
import AddTrustlineForm from './AddTrustlineForm';
import { useAssetValuations } from '@/hooks/useAssetValuations';
import SafeExternalLink from '@/components/SafeExternalLink';
import { useAnnouncement } from '@/hooks/useAnnouncement';

interface Props {
  wallets: WalletAccount[];
  selectedWallet: WalletAccount | null;
  accountData: WalletMonitoringData | null;
  balanceLoading: boolean;
  selectedWalletId: string | null;
  onSelectWallet: (id: string) => void;
  onRefreshBalance: () => void;
  onFundTestnet: () => void;
  onAddWallet: () => void;
  onDeleteWallet: (id: string, pin: string) => Promise<void>;
  isTestnet: boolean;
  loading: boolean;
  /** Adds a trustline for the selected wallet (#1650). */
  onAddTrustline?: (pin: string, assetCode: string, issuer: string) => Promise<unknown>;
}

interface FeeHistoryPoint {
  date: string;
  fee: number;
  transactionHash: string;
  type: string;
  amount: string;
  asset: string;
}

interface FeeFilterState {
  startDate: string;
  endDate: string;
}

function truncate(key: string): string {
  return `${key.slice(0, 8)}...${key.slice(-8)}`;
}

function getExplorerUrl(publicKey: string, isTestnet: boolean): string {
  const base = isTestnet
    ? 'https://stellar.expert/explorer/testnet/account'
    : 'https://stellar.expert/explorer/public/account';
  return `${base}/${publicKey}`;
}

function FeeHistoryChart({ points }: { points: FeeHistoryPoint[] }) {
  const [filter, setFilter] = useState<FeeFilterState>({ startDate: '', endDate: '' });
  const [hovered, setHovered] = useState<FeeHistoryPoint | null>(null);

  const filtered = useMemo(() => {
    return points.filter((p) => {
      const t = new Date(p.date).getTime();
      if (filter.startDate && t < new Date(filter.startDate).getTime()) return false;
      if (filter.endDate && t > new Date(filter.endDate).getTime() + 86400000) return false;
      return true;
    });
  }, [points, filter]);

  const maxFee = Math.max(1, ...filtered.map((p) => p.fee));

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h3 className="text-lg font-semibold text-gray-900">Transaction Fee History</h3>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="text-gray-500" htmlFor="fee-start-date">From</label>
          <input
            id="fee-start-date"
            type="date"
            value={filter.startDate}
            onChange={(e) => setFilter((f) => ({ ...f, startDate: e.target.value }))}
            className="border border-gray-300 rounded-lg px-2 py-1 text-gray-700"
          />
          <label className="text-gray-500" htmlFor="fee-end-date">To</label>
          <input
            id="fee-end-date"
            type="date"
            value={filter.endDate}
            onChange={(e) => setFilter((f) => ({ ...f, endDate: e.target.value }))}
            className="border border-gray-300 rounded-lg px-2 py-1 text-gray-700"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-gray-500 py-8 text-center">No fee history for the selected range.</p>
      ) : (
        <div className="relative">
          <div className="flex items-end gap-2 h-48 overflow-x-auto">
            {filtered.map((p) => (
              <div
                key={p.transactionHash}
                className="flex flex-col items-center justify-end flex-1 min-w-[24px]"
                onMouseEnter={() => setHovered(p)}
                onMouseLeave={() => setHovered(null)}
              >
                <div
                  className="w-full bg-blue-500 hover:bg-blue-600 rounded-t transition-colors"
                  style={{ height: `${Math.max(4, (p.fee / maxFee) * 100)}%` }}
                />
              </div>
            ))}
          </div>
          {hovered && (
            <div className="mt-3 text-xs bg-gray-50 border border-gray-200 rounded-lg p-3 text-gray-700">
              <div className="font-medium text-gray-900">{new Date(hovered.date).toLocaleString()}</div>
              <div>Fee: {hovered.fee} XLM</div>
              <div>Type: {hovered.type}</div>
              <div>Amount: {hovered.amount} {hovered.asset}</div>
              <div className="truncate">Tx: {truncate(hovered.transactionHash)}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function WalletDashboard({
  wallets,
  selectedWallet,
  accountData,
  balanceLoading,
  selectedWalletId,
  onSelectWallet,
  onRefreshBalance,
  onFundTestnet,
  onAddWallet,
  onDeleteWallet,
  isTestnet,
  loading,
  onAddTrustline,
}: Props) {
  const { announce } = useAnnouncement();
  const [copied, setCopied] = useState(false);
  const [deleteStep, setDeleteStep] = useState<'initial' | 'pin' | 'confirm'>('initial');
  const [deletePin, setDeletePin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [deleteAckUnverified, setDeleteAckUnverified] = useState(false);

  React.useEffect(() => {
    let timeoutId: NodeJS.Timeout;

    if (deletePin) {
      timeoutId = setTimeout(() => {
        setDeletePin('');
      }, 5 * 60 * 1000);
    }

    const handleVisibilityChange = () => {
      if (document.hidden && deletePin) {
        setDeletePin('');
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [deletePin]);

  function copyAddress() {
    if (!selectedWallet) return;
    navigator.clipboard.writeText(selectedWallet.publicKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const xlmBalance = accountData?.balances.find((b) => b.asset_type === 'native');
  // All trustlines with USD value and issuer logos (#1650).
  const valuedBalances = useAssetValuations(
    accountData?.balances ?? [],
    selectedWallet?.network ?? (isTestnet ? 'TESTNET' : 'PUBLIC'),
  );

  const feeHistory: FeeHistoryPoint[] = useMemo(() => {
    const txs = (accountData as unknown as { transactions?: Array<Record<string, unknown>> })?.transactions;
    if (!Array.isArray(txs)) return [];
    return txs
      .map((tx) => ({
        date: String(tx.created_at ?? tx.date ?? ''),
        fee: Number(tx.fee_charged ?? tx.fee ?? 0),
        transactionHash: String(tx.hash ?? tx.id ?? ''),
        type: String(tx.type ?? 'transaction'),
        amount: String(tx.amount ?? '0'),
        asset: String(tx.asset ?? 'XLM'),
      }))
      .filter((p) => p.date && p.transactionHash)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [accountData]);

  if (wallets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="bg-blue-50 rounded-full p-6 mb-4">
          <Wallet size={48} className="text-blue-600" />
        </div>
        <h2 className="text-2xl font-bold text-gray-900 mb-2">No Wallets Yet</h2>
        <p className="text-gray-500 mb-6 max-w-sm">
          Create a new Stellar wallet or import an existing one to manage your PetChain assets.
        </p>
        <button
          onClick={onAddWallet}
          className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors"
        >
          <Plus size={18} /> Create Wallet
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Wallet Selector */}
      <div className="flex flex-wrap gap-3 items-center">
        {wallets.map((w) => (
          <button
            key={w.id}
            onClick={() => onSelectWallet(w.id)}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
              w.id === selectedWalletId
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-gray-700 border-gray-300 hover:border-blue-400'
            }`}
          >
            {w.label}
            {w.type === 'multisig' && (
              <span className="ml-2 text-xs bg-purple-100 text-purple-700 rounded-full px-1.5 py-0.5">
                Multi-Sig
              </span>
            )}
            {!w.backupVerified && (
              <span className="ml-2 text-xs bg-yellow-100 text-yellow-700 rounded-full px-1.5 py-0.5">
                No Backup
              </span>
            )}
          </button>
        ))}
        <button
          onClick={onAddWallet}
          className="px-4 py-2 rounded-lg text-sm font-medium border border-dashed border-gray-300 text-gray-500 hover:border-blue-400 hover:text-blue-600 transition-colors flex items-center gap-1"
        >
          <Plus size={14} /> Add
        </button>
      </div>

      {selectedWallet && (
        <>
          {/* Address Card */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">{selectedWallet.label}</h2>
                <div className="flex items-center gap-2 mt-1">
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                      isTestnet ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700'
                    }`}
                  >
                    {isTestnet ? 'Testnet' : 'Mainnet'}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium">
                    {selectedWallet.type === 'multisig' ? 'Multi-Signature' : 'Standard'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={onRefreshBalance}
                  disabled={balanceLoading}
                  className="p-2 text-gray-400 hover:text-blue-600 transition-colors"
                  title="Refresh balance"
                >
                  <RefreshCw size={16} className={balanceLoading ? 'animate-spin' : ''} />
                </button>
                <SafeExternalLink
                  href={getExplorerUrl(selectedWallet.publicKey, isTestnet)}
                  className="p-2 text-gray-400 hover:text-blue-600 transition-colors"
                  title="View on Stellar Explorer"
                  aria-label="View wallet on Stellar Explorer"
                >
                  <ExternalLink size={16} />
                </SafeExternalLink>
              </div>
            </div>

            <div className="bg-gray-50 rounded-lg p-3 flex items-center justify-between">
              <code className="ltr-embed text-sm text-gray-700 break-all">
                <span className="hidden sm:inline">{selectedWallet.publicKey}</span>
                <span className="sm:hidden">{truncate(selectedWallet.publicKey)}</span>
              </code>
              <button
                onClick={copyAddress}
                className="ms-3 flex-shrink-0 p-1.5 text-gray-400 hover:text-blue-600 transition-colors"
                title="Copy address"
              >
                {copied ? <CheckCircle size={16} className="text-green-500" /> : <Copy size={16} />}
              </button>
            </div>

            {!selectedWallet.backupVerified && (
              <div className="mt-4 flex items-center gap-2 text-sm text-yellow-700 bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-2">
                <AlertTriangle size={16} className="flex-shrink-0" />
                Backup not verified. Export your backup before using this wallet with real funds.
              </div>
            )}

            <WalletAddressQR address={selectedWallet.publicKey} />
          </div>

          {accountData && (
            <WalletAssetList
              balances={valuedBalances}
              walletId={selectedWallet.id}
              network={selectedWallet.network}
              onRefresh={onRefreshBalance}
              isRefreshing={balanceLoading}
            />
          )}

          {onAddTrustline && <AddTrustlineForm onAddTrustline={onAddTrustline} disabled={loading} />}

          <FeeHistoryChart points={feeHistory} />

/* … truncated 11596 chars — edit only what you need near the top … */
