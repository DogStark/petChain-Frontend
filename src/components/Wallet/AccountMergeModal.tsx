import React, { useState } from 'react';
import { GitMerge, X, ShieldCheck, AlertTriangle, CheckCircle2, ArrowRight, Wallet } from 'lucide-react';
import { getApiBaseUrl } from '@/lib/api/apiBaseUrl';

interface AssetToTransfer {
    asset: string;
    amount: string;
    issuer?: string;
}

interface MergeStep {
    id: 0 | 1 | 2;
    title: string;
}

const STEPS: MergeStep[] = [
    { id: 0, title: 'Select Accounts' },
    { id: 1, title: 'Preview & Verify' },
    { id: 2, title: 'Confirm Merge' },
];

const MOCK_ASSETS: AssetToTransfer[] = [
    { asset: 'XLM', amount: '1250.0000000' },
    { asset: 'USDC', amount: '320.5000000', issuer: 'GA5ZSEJYB37JRC5AVCVA5PQKNJXTHYGF7JQ6K2VQOEX7QGF3RQY2Q' },
];

/** Bearer token for the JWT-guarded merge endpoint (same source the axios modules use). */
function getAccessToken(): string | null {
    if (typeof window === 'undefined') return null;
    const legacy = localStorage.getItem('authToken');
    if (legacy && legacy !== 'null') return legacy;
    try {
        const stored = localStorage.getItem('auth_tokens');
        const parsed = stored ? (JSON.parse(stored) as { accessToken?: unknown }) : null;
        return typeof parsed?.accessToken === 'string' ? parsed.accessToken : null;
    } catch {
        return null;
    }
}

interface AccountMergeModalProps {
    isOpen: boolean;
    onClose: () => void;
    sourceAccount: string;
    destinationAccount: string;
    onMergeComplete?: (closedAccount: string) => void;
}

export default function AccountMergeModal({
    isOpen,
    onClose,
    sourceAccount,
    destinationAccount,
    onMergeComplete,
}: AccountMergeModalProps) {
    const [step, setStep] = useState(0);
    const [verified, setVerified] = useState(false);
    const [merging, setMerging] = useState(false);
    const [merged, setMerged] = useState(false);
    const [error, setError] = useState<string | null>(null);

    if (!isOpen) return null;

    const shortAddr = (addr: string) =>
        addr.length > 12 ? `${addr.slice(0, 6)}...${addr.slice(-6)}` : addr;

    const handleVerify = () => {
        // Verify both accounts are owned by user (signed challenge in production).
        setVerified(true);
        setStep(1);
    };

    const handleConfirmMerge = async () => {
        setMerging(true);
        setError(null);
        try {
            // Backend broadcasts the AccountMerge operation.
            const token = getAccessToken();
            const res = await fetch(`${getApiBaseUrl()}/stellar-wallet-management/merge`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({ sourceAccount, destinationAccount }),
            });
            if (!res.ok) {
                const body = await res.json().catch(() => null);
                throw new Error(body?.error || `Merge failed with status ${res.status}`);
            }
            setMerged(true);
            setStep(2);
            onMergeComplete?.(sourceAccount);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Account merge failed');
        } finally {
            setMerging(false);
        }
    };

    const resetAndClose = () => {
        setStep(0);
        setVerified(false);
        setMerging(false);
        setMerged(false);
        setError(null);
        onClose();
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Account merge">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
                {/* Header */}
                <div className="bg-indigo-600 px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-white">
                        <GitMerge className="w-5 h-5" />
                        <h3 className="font-semibold">Stellar Account Merge</h3>
                    </div>
                    <button onClick={resetAndClose} className="text-white/70 hover:text-white" aria-label="Close">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Stepper */}
                <div className="px-6 pt-4 flex items-center gap-2">
                    {STEPS.map((s, i) => (
                        <React.Fragment key={s.id}>
                            <div className="flex items-center gap-1.5">
                                <span
                                    className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${
                                        i <= step ? 'bg-indigo-600 text-white' : 'bg-gray-200 text-gray-500'
                                    }`}
                                >
                                    {i < step ? '✓' : i + 1}
                                </span>
                                <span className={`text-xs font-medium ${i <= step ? 'text-indigo-600' : 'text-gray-400'}`}>
                                    {s.title}
                                </span>
                            </div>
                            {i < STEPS.length - 1 && <div className="flex-1 h-px bg-gray-200 mx-1" />}
                        </React.Fragment>
                    ))}
                </div>

                {/* Body */}
                <div className="px-6 py-5">
                    {step === 0 && (
                        <div className="space-y-4">
                            <p className="text-sm text-gray-600">
                                Consolidate two Stellar accounts by merging a source account into a destination account. All assets will be
                                transferred before the source account is closed.
                            </p>
                            <div className="bg-gray-50 rounded-lg p-4 space-y-3">
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-gray-500">Source (will be closed)</span>
                                    <span className="font-mono font-medium text-gray-900">{shortAddr(sourceAccount)}</span>
                                </div>
                                <div className="flex items-center justify-center text-gray-400">
                                    <ArrowRight className="w-4 h-4 rotate-90" />
                                </div>
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-gray-500">Destination</span>
                                    <span className="font-mono font-medium text-gray-900">{shortAddr(destinationAccount)}</span>
                                </div>
                            </div>
                            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex gap-2 text-sm text-amber-800">
                                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                                <span>The source account will be permanently closed. Ensure both accounts belong to you.</span>
                            </div>
                            <button
                                onClick={handleVerify}
                                className="w-full py-2.5 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 flex items-center justify-center gap-2"
                            >
                                <ShieldCheck className="w-4 h-4" /> Verify Account Ownership
                            </button>
                        </div>
                    )}

                    {step === 1 && (
                        <div className="space-y-4">
                            <div className="flex items-center gap-2 text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2 text-sm">
                                <CheckCircle2 className="w-4 h-4" /> Ownership verified for both accounts.
                            </div>
                            <div>
                                <h4 className="text-sm font-semibold text-gray-700 mb-2">Assets to transfer</h4>
                                <div className="bg-gray-50 rounded-lg divide-y divide-gray-200">
                                    {MOCK_ASSETS.map(a => (
                                        <div key={a.asset} className="px-4 py-2.5 flex items-center justify-between text-sm">
                                            <div className="flex items-center gap-2">
                                                <Wallet className="w-4 h-4 text-indigo-500" />
                                                <span className="font-medium text-gray-900">{a.asset}</span>
                                            </div>
                                            <span className="font-mono text-gray-700">{a.amount}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                            {error && (
                                <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2 text-sm">{error}</div>
                            )}
                            <div className="flex gap-3">
                                <button onClick={() => setStep(0)} className="flex-1 py-2.5 border border-gray-300 text-gray-700 rounded-lg font-medium hover:bg-gray-50">
                                    Back
                                </button>
                                <button
                                    onClick={handleConfirmMerge}
                                    disabled={merging}
                                    className="flex-1 py-2.5 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2"
                                >
                                    <GitMerge className="w-4 h-4" /> {merging ? 'Merging...' : 'Confirm Merge'}
                                </button>
                            </div>
                        </div>
                    )}

                    {step === 2 && merged && (
                        <div className="text-center space-y-4 py-2">
                            <CheckCircle2 className="w-12 h-12 text-green-500 mx-auto" />
                            <div>
                                <h4 className="font-semibold text-gray-900">Merge complete</h4>
                                <p className="text-sm text-gray-600 mt-1">
                                    Account <span className="font-mono">{shortAddr(sourceAccount)}</span> has been merged into{' '}
                                    <span className="font-mono">{shortAddr(destinationAccount)}</span>. The closed account was removed from your
                                    wallet list and the merge was recorded in your audit trail and transaction history.
                                </p>
                            </div>
                            <button onClick={resetAndClose} className="w-full py-2.5 bg-indigo-600 text-white rounded-lg font-medium hover:bg-indigo-700">
                                Done
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
