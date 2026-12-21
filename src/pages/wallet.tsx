import React, { useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import {
  LayoutDashboard,
  Plus,
  Send,
  Link2,
  Shield,
  Download,
  RotateCcw,
  ChevronRight,
  GitMerge,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWallet } from '../hooks/useWallet';
import { isTestnetNetwork } from '../lib/blockchain/network';
import WalletDashboard from '../components/Wallet/WalletDashboard';
import WalletSetup from '../components/Wallet/WalletSetup';
import WalletBackup from '../components/Wallet/WalletBackup';
import MultiSigSetup from '../components/Wallet/MultiSigSetup';
import TransactionSigning from '../components/Wallet/TransactionSigning';
import RecurringPaymentReview from '../components/Wallet/RecurringPaymentReview';
import WalletRecovery from '../components/Wallet/WalletRecovery';
import AccountMergeModal from '../components/Wallet/AccountMergeModal';
import PaymentRequestGenerator from '../components/Wallet/PaymentRequestGenerator';
import { GetServerSideProps } from 'next';

export const dynamic = 'force-dynamic';

type Tab = 'overview' | 'setup' | 'send' | 'request' | 'recurring' | 'multisig' | 'backup' | 'recovery' | 'merge';

interface NavItem {
  id: Tab;
  label: string;
  icon: React.ReactNode;
  description: string;
}

const NAV: NavItem[] = [
  {
    id: 'overview',
    label: 'Overview',
    icon: <LayoutDashboard size={18} />,
    description: 'Balances & address',
  },
  { id: 'setup', label: 'Add Wallet', icon: <Plus size={18} />, description: 'Create or import' },
  { id: 'send', label: 'Send', icon: <Send size={18} />, description: 'Sign & broadcast' },
  { id: 'request', label: 'Request', icon: <Link2 size={18} />, description: 'Payment request link' },
  {
    id: 'recurring',
    label: 'Recurring Review',
    icon: <RotateCcw size={18} />,
    description: 'Inspect & review intents',
  },
  {
    id: 'multisig',
    label: 'Multi-Sig',
    icon: <Shield size={18} />,
    description: 'Co-signer config',
  },
  {
    id: 'backup',
    label: 'Backup',
    icon: <Download size={18} />,
    description: 'Export encrypted backup',
  },
  {
    id: 'recovery',
    label: 'Recovery',
    icon: <RotateCcw size={18} />,
    description: 'Restore from backup',
  },
  {
    id: 'merge',
    label: 'Account Merge',
    icon: <GitMerge size={18} />,
    description: 'Consolidate wallets',
  },
];

const IS_TESTNET = isTestnetNetwork();

export default function WalletPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [destinationPublicKey, setDestinationPublicKey] = useState('');

  const {
    wallets,
    selectedWallet,
    selectedWalletId,
    accountData,
    feeEstimate,
    loading,
    balanceLoading,
    error,
    setSelectedWalletId,
    clearError,
    createWallet,
    importWallet,
    deleteWallet,
    refreshWallets,
    refreshBalance,
    sendPayment,
    setupMultiSig,
    removeSigner,
    exportBackup,
    importBackup,
    fundTestnet,
    addTrustline,
  } = useWallet();

  // Redirect to login if unauthenticated
  React.useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace('/login');
    }
  }, [authLoading, isAuthenticated, router]);

  if (authLoading || !isAuthenticated) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const balances = accountData?.balances ?? [];

  return (
    <>
      <Head>
        <title>Wallet — PetChain</title>
      </Head>

      <div className="min-h-screen bg-gray-50">
        {/* Page Header */}
        <div className="bg-white border-b border-gray-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5">
            <div className="flex items-center gap-2 text-sm text-gray-400 mb-1">
              <span>PetChain</span>
              <ChevronRight size={14} />
              <span className="text-gray-700 font-medium">Wallet</span>
            </div>
            <h1 className="text-2xl font-bold text-gray-900">Wallet Management</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Custodial Stellar wallets — your keys, encrypted on your device.
              {IS_TESTNET && (
                <span className="ml-2 text-xs bg-yellow-100 text-yellow-700 px-2 py-0.5 rounded-full font-medium">
                  Testnet
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-col lg:flex-row gap-6">
            {/* Sidebar Navigation */}
            <aside className="lg:w-56 flex-shrink-0">
              <nav className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                {NAV.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      clearError();
                    }}
                    className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors border-b border-gray-100 last:border-0 ${
                      activeTab === item.id
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <span className={activeTab === item.id ? 'text-blue-600' : 'text-gray-400'}>
                      {item.icon}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium leading-tight">{item.label}</p>
                      <p className="text-xs text-gray-400 truncate">{item.description}</p>
                    </div>
                  </button>
                ))}
              </nav>

              {/* Wallet count badge */}
              {wallets.length > 0 && (
                <div className="mt-3 bg-white rounded-xl border border-gray-200 px-4 py-3 text-xs text-gray-500">
                  <span className="font-semibold text-gray-800">{wallets.length}</span> wallet
                  {wallets.length !== 1 ? 's' : ''} on this device
                  {wallets.filter((w) => !w.backupVerified).length > 0 && (
                    <p className="text-yellow-600 mt-1">
                      ⚠ {wallets.filter((w) => !w.backupVerified).length} without backup
                    </p>
                  )}
                </div>
              )}
            </aside>

            {/* Main Content */}
            <main className="flex-1 min-w-0">
              {activeTab === 'overview' && (
                <WalletDashboard
                  wallets={wallets}
                  selectedWallet={selectedWallet}
                  accountData={accountData}
                  balanceLoading={balanceLoading}
                  selectedWalletId={selectedWalletId}
                  onSelectWallet={setSelectedWalletId}
                  onRefreshBalance={refreshBalance}
                  onFundTestnet={fundTestnet}
                  onAddWallet={() => setActiveTab('setup')}
                  onDeleteWallet={deleteWallet}
                  onAddTrustline={addTrustline}
                  isTestnet={IS_TESTNET}
                  loading={loading}
                />
              )}

              {activeTab === 'setup' && (
                <div>
                  <h2 className="text-lg font-semibold text-gray-900 mb-4">Add a Wallet</h2>
                  <WalletSetup
                    onCreateWallet={async (label, pin) => {
                      await createWallet(label, pin);
                      setActiveTab('overview');
                    }}
                    onImportWallet={async (secretKey, label, pin) => {
                      await importWallet(secretKey, label, pin);
                      setActiveTab('overview');
                    }}
                    loading={loading}
                    error={error}
                    onClearError={clearError}
                  />
                </div>
              )}

              {activeTab === 'send' && (
                <div>
                  <h2 className="text-lg font-semibold text-gray-900 mb-4">Send Payment</h2>
                  <TransactionSigning
                    wallet={selectedWallet}
                    balances={balances}
                    feeEstimate={feeEstimate}
                    onSendPayment={(pin, tx, idempotencyKey) =>
                      sendPayment(pin, tx, idempotencyKey)
                    }
                    onRefreshFee={async () => {
                      const { walletService } = await import('../lib/wallet/walletService');
                      return walletService.estimateFee();
                    }}
                    loading={loading}
                    error={error}
                    onClearError={clearError}
                    isTestnet={IS_TESTNET}
                  />
                </div>
              )}

              {activeTab === 'request' && (
                <div>
                  <PaymentRequestGenerator defaultDestination={selectedWallet?.publicKey || ''} />
                </div>
              )}

              {activeTab === 'recurring' && (
                <div>
                  <h2 className="text-lg font-semibold text-gray-900 mb-4">
                    Recurring Payment Review
                  </h2>
                  <RecurringPaymentReview
                    sourcePublicKey={selectedWallet?.publicKey || ''}
                    onProceedToSign={(intent) => {
                      setActiveTab('send');
                    }}
                    isTestnet={IS_TESTNET}
                  />
                </div>
              )}

              {activeTab === 'multisig' && (
                <div>
                  <h2 className="text-lg font-semibold text-gray-900 mb-4">
                    Multi-Signature Setup
                  </h2>
                  <MultiSigSetup
                    wallet={selectedWallet}
                    accountData={accountData}
                    onSetupMultiSig={setupMultiSig}
                    onRemoveSigner={removeSigner}
                    loading={loading}
                    error={error}
                    onClearError={clearError}
                  />
                </div>
              )}

              {activeTab === 'backup' && (
                <div>
                  <h2 className="text-lg font-semibold text-gray-900 mb-4">Wallet Backup</h2>
                  <WalletBackup wallet={selectedWallet} onExportBackup={exportBackup} />
                </div>
              )}

              {activeTab === 'recovery' && (
                <div>
                  <h2 className="text-lg font-semibold text-gray-900 mb-4">Restore from Backup</h2>
                  <WalletRecovery
                    onImportBackup={async (backup, pin) => {
                      const wallet = await importBackup(backup, pin);
                      setActiveTab('overview');
                      return wallet;
                    }}
                    loading={loading}
                    error={error}
                    onClearError={clearError}
                  />
                </div>
              )}

              {activeTab === 'merge' && (
                <div>
                  <h2 className="text-lg font-semibold text-gray-900 mb-4">Account Merge</h2>
                  <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4 max-w-xl">
                    <p className="text-sm text-gray-600">
                      Consolidate two Stellar accounts. All assets are transferred to the destination account before the
                      source account is closed. The merge is recorded in your audit trail and transaction history.
                    </p>
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between bg-gray-50 rounded-lg px-3 py-2">
                        <span className="text-gray-500">Source (will be closed)</span>
                        <span className="font-mono text-gray-900">{selectedWallet?.publicKey || '—'}</span>
                      </div>
                      <div className="flex justify-between bg-gray-50 rounded-lg px-3 py-2">
                        <span className="text-gray-500">Destination</span>
                        <select
                          className="font-mono text-gray-900 bg-transparent"
                          aria-label="Destination wallet"
                          value={destinationPublicKey}
                          onChange={(e) => setDestinationPublicKey(e.target.value)}
                        >
                          <option value="" disabled>
                            Select destination wallet
                          </option>
                          {wallets
                            .filter((w) => w.publicKey !== selectedWallet?.publicKey)
                            .map((w) => (
                              <option key={w.publicKey} value={w.publicKey}>
                                {w.label} ({w.publicKey.slice(0, 8)}…)
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>
                    <button
                      onClick={() => setShowMergeModal(true)}
                      disabled={!selectedWallet || !destinationPublicKey || destinationPublicKey === selectedWallet?.publicKey}
                      className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
                    >
                      <GitMerge size={16} /> Start Merge Flow
                    </button>
                  </div>
                </div>
              )}

              <AccountMergeModal
                isOpen={showMergeModal}
                onClose={() => setShowMergeModal(false)}
                sourceAccount={selectedWallet?.publicKey || ''}
                destinationAccount={destinationPublicKey}
                onMergeComplete={async (closedAccount) => {
                  // The source account was closed on-chain and removed
                  // server-side — drop it from the local list too, then reload.
                  const { walletService } = await import('../lib/wallet/walletService');
                  const closed = wallets.find(w => w.publicKey === closedAccount);
                  if (closed) walletService.deleteWallet(closed.id);
                  refreshWallets();
                  setActiveTab('overview');
                }}
              />
            </main>
          </div>
        </div>
      </div>
    </>
  );
}

export const getServerSideProps: GetServerSideProps = async () => {
  return {
    props: {},
  };
};
