import React, { useState, useEffect, useId } from 'react';
import { Eye, EyeOff, AlertTriangle, CheckCircle } from 'lucide-react';

interface Props {
  onCreateWallet: (label: string, pin: string) => Promise<void>;
  onImportWallet: (secretKey: string, label: string, pin: string) => Promise<void>;
  loading: boolean;
  error: string | null;
  onClearError: () => void;
}

type Tab = 'create' | 'import';

const PIN_MIN_LENGTH = 8;

function isNumericOnly(pin: string): boolean {
  return /^\d+$/.test(pin);
}

function PinInput({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  placeholder?: string;
}) {
  const [show, setShow] = useState(false);
  const inputId = useId();
  return (
    <div>
      <label htmlFor={inputId} className="block text-sm font-medium text-gray-700 mb-1">
        {label}
      </label>
      <div className="relative">
        <input
          id={inputId}
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onCopy={(e) => e.preventDefault()}
          onCut={(e) => e.preventDefault()}
          onPaste={(e) => e.preventDefault()}
          placeholder={placeholder ?? 'Enter PIN…'}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
        />
        <button
          type="button"
          aria-label={show ? `Hide ${label}` : `Show ${label}`}
          onClick={() => setShow((s) => !s)}
          className="absolute inset-y-0 right-0 px-3 text-gray-500 hover:text-gray-700"
        >
          {show ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

function SecretKeyInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [show, setShow] = useState(false);
  const inputId = useId();
  const isValid = value.startsWith('S') && value.length === 56;

  return (
    <div>
      <label htmlFor={inputId} className="block text-sm font-medium text-gray-700 mb-1">
        Secret Key
      </label>
      <div className="relative">
        <input
          id={inputId}
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value.trim())}
          onCopy={(e) => e.preventDefault()}
          onCut={(e) => e.preventDefault()}
          onPaste={(e) => e.preventDefault()}
          placeholder="SXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
          autoComplete="off"
          spellCheck={false}
          className={`w-full px-3 py-2 pr-16 border rounded-md text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500 ${
            value && !isValid ? 'border-red-400' : 'border-gray-300 focus:border-blue-500'
          }`}
        />
        <div className="absolute inset-y-0 right-0 flex items-center gap-1 pr-2">
          {value &&
            (isValid ? (
              <CheckCircle size={14} className="text-green-500" aria-hidden="true" />
            ) : (
              <AlertTriangle size={14} className="text-red-400" aria-hidden="true" />
            ))}
          <button
            type="button"
            aria-label={show ? 'Hide secret key' : 'Show secret key'}
            onClick={() => setShow((s) => !s)}
            className="p-1 text-gray-500 hover:text-gray-700"
          >
            {show ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
          </button>
        </div>
      </div>
      {value && !isValid && (
        <p className="text-xs text-red-500 mt-1">
          Must start with &quot;S&quot; and be 56 characters (Stellar secret key format).
        </p>
      )}
    </div>
  );
}

export default function WalletSetup({
  onCreateWallet,
  onImportWallet,
  loading,
  error,
  onClearError,
}: Props) {
  const [tab, setTab] = useState<Tab>('create');
  const [formError, setFormError] = useState<string | null>(null);

  // Create form
  const [createLabel, setCreateLabel] = useState('');
  const [createPin, setCreatePin] = useState('');
  const [createPinConfirm, setCreatePinConfirm] = useState('');
  const [createSuccess, setCreateSuccess] = useState(false);

  // Import form
  const [importLabel, setImportLabel] = useState('');
  const [importSecretKey, setImportSecretKey] = useState('');
  const [importPin, setImportPin] = useState('');
  const [importPinConfirm, setImportPinConfirm] = useState('');
  const [importSuccess, setImportSuccess] = useState(false);

  // Cleanup sensitive state on unmount
  useEffect(() => {
    return () => {
      setCreatePin('');
      setCreatePinConfirm('');
      setImportPin('');
      setImportPinConfirm('');
      setImportSecretKey('');
    };
  }, []);

  function validateCreate(): string | null {
    if (!createLabel.trim()) return 'Please enter a wallet name.';
    if (createPin.length < PIN_MIN_LENGTH)
      return `PIN must be at least ${PIN_MIN_LENGTH} characters.`;
    if (createPin !== createPinConfirm) return 'PINs do not match.';
    if (isNumericOnly(createPin)) return 'PIN cannot be numeric-only. Please include letters or special characters.';
    return null;
  }

  function validateImport(): string | null {
    if (!importLabel.trim()) return 'Please enter a wallet name.';
    if (!importSecretKey.startsWith('S') || importSecretKey.length !== 56)
      return 'Invalid Stellar secret key format.';
    if (importPin.length < PIN_MIN_LENGTH)
      return `PIN must be at least ${PIN_MIN_LENGTH} characters.`;
    if (importPin !== importPinConfirm) return 'PINs do not match.';
    if (isNumericOnly(importPin)) return 'PIN cannot be numeric-only. Please include letters or special characters.';
    return null;
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    onClearError();
    setFormError(null);
    const err = validateCreate();
    if (err) {
      setFormError(err);
      return;
    }
    try {
      await onCreateWallet(createLabel.trim(), createPin);
      setCreateSuccess(true);
      // Zero sensitive state immediately after success
      setCreateLabel('');
      setCreatePin('');
      setCreatePinConfirm('');
    } catch {
      // error is set by hook, also zero sensitive state on failure
      setCreatePin('');
      setCreatePinConfirm('');
    }
  }

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    onClearError();
    setFormError(null);
    const err = validateImport();
    if (err) {
      setFormError(err);
      return;
    }
    try {
      await onImportWallet(importSecretKey, importLabel.trim(), importPin);
      setImportSuccess(true);
      // Zero sensitive state immediately after success
      setImportLabel('');
      setImportSecretKey('');
      setImportPin('');
      setImportPinConfirm('');
    } catch {
      // error is set by hook, also zero sensitive state on failure
      setImportSecretKey('');
      setImportPin('');
      setImportPinConfirm('');
    }
  }

  return (
    <div className="max-w-lg">
      {/* Tab Switch */}
      <div className="flex bg-gray-100 rounded-lg p-1 mb-6 w-fit">
        {(['create', 'import'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => {
              setTab(t);
              onClearError();
            }}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
              tab === t ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {t === 'create' ? 'Create New' : 'Import Existing'}
          </button>
        ))}
      </div>

      {(error || formError) && (
        <div className="mb-4 flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
          <AlertTriangle size={16} className="flex-shrink-0" />
          {formError || error}
        </div>
      )}

      {/* Security Notice */}
      <div className="mb-5 bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 text-sm text-blue-800">
        <strong>Security:</strong> Your secret key is encrypted with AES-256-GCM using your PIN
        (600,000-round PBKDF2-SHA256) before being stored. Your PIN is never stored — if you forget it, your key cannot be
        recovered. Choose a strong PIN with at least 8 characters including letters, numbers, or symbols. The strength of your secret key depends entirely on PIN entropy.
      </div>

      {/* ── Create Form ─────────────────────────────────────── */}
      {tab === 'create' && (
        <form onSubmit={handleCreate} className="space-y-4">
          {createSuccess && (
            <div className="flex items-center gap-2 bg-green-50 border border-green-200 text-green-700 rounded-lg px-4 py-3 text-sm">
              <CheckCircle size={16} />
              Wallet created! Make sure to back it up in the Backup tab.
            </div>
          )}
          <div>
            <label htmlFor="create-wallet-name" className="block text-sm font-medium text-gray-700 mb-1">
              Wallet Name
            </label>
            <input
              id="create-wallet-name"
              type="text"
              value={createLabel}
              onChange={(e) => setCreateLabel(e.target.value)}
              placeholder="e.g. My Pet Wallet"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <PinInput
            value={createPin}
            onChange={setCreatePin}
            label={`PIN (min ${PIN_MIN_LENGTH} chars)`}
          />
          <PinInput
            value={createPinConfirm}
            onChange={setCreatePinConfirm}
            label="Confirm PIN"
            placeholder="Re-enter PIN…"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {loading ? 'Generating keypair…' : 'Create Wallet'}
          </button>
        </form>
      )}

      {/* ── Import Form ─────────────────────────────────────── */}
      {tab === 'import' && (
        <form onSubmit={handleImport} className="space-y-4">
          {importSuccess && (
            <div className="flex items-center gap-2 bg-green-50 border border-green-200 text-green-700 rounded-lg px-4 py-3 text-sm">
              <CheckCircle size={16} />
              Wallet imported successfully.
            </div>
          )}
          <div>
            <label htmlFor="import-wallet-name" className="block text-sm font-medium text-gray-700 mb-1">
              Wallet Name
            </label>
            <input
              id="import-wallet-name"
              type="text"
              value={importLabel}
              onChange={(e) => setImportLabel(e.target.value)}
              placeholder="e.g. Existing Wallet"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <SecretKeyInput value={importSecretKey} onChange={setImportSecretKey} />
          <PinInput
            value={importPin}
            onChange={setImportPin}
            label={`New PIN (min ${PIN_MIN_LENGTH} chars)`}
          />
          <PinInput
            value={importPinConfirm}
            onChange={setImportPinConfirm}
            label="Confirm PIN"
            placeholder="Re-enter PIN…"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {loading ? 'Importing…' : 'Import Wallet'}
          </button>
        </form>
      )}
    </div>
  );
}
