import { Eye, EyeOff, Pin, RefreshCw } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';

import { useAssetPreferences } from '../../hooks/useAssetPreferences';
import { NATIVE_ASSET_KEY, organizeAssets } from '../../lib/wallet/assetPreferences';
import type { OrganizedAsset } from '../../lib/wallet/assetPreferences';
import type { WalletBalance, WalletNetwork } from '../../types/wallet';
import { formatBalance } from '../../utils/formatCurrency';

interface Props {
  balances: WalletBalance[];
  walletId: string;
  network: WalletNetwork;
  onRefresh?: () => void | Promise<void>;
  isRefreshing?: boolean;
}

type PendingFocus = { kind: 'pin'; key: string } | { kind: 'visibility' } | null;

function pluralAssets(count: number): string {
  return `${count} ${count === 1 ? 'asset' : 'assets'}`;
}

function formatFiat(value: number | undefined): string | null {
  if (value === undefined || value === null || Number.isNaN(value)) return null;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `$${value.toFixed(2)}`;
  }
}

export default function WalletAssetList({
  balances,
  walletId,
  network,
  onRefresh,
  isRefreshing = false,
}: Props) {
  const { preferences, canPersist, togglePin, toggleHidden } = useAssetPreferences(
    walletId,
    network,
  );
  // Hidden assets stay out of the DOM until the user asks to see them.
  const [showHidden, setShowHidden] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const disclosureRef = useRef<HTMLButtonElement>(null);
  const pinButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocusRef = useRef<PendingFocus>(null);

  useEffect(() => {
    setShowHidden(false);
    setStatusMessage('');
  }, [walletId]);

  const { visible, hidden, total } = useMemo(
    () => organizeAssets(balances, preferences),
    [balances, preferences],
  );

  // Cards move between groups when toggled, so restore focus after re-render.
  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    pendingFocusRef.current = null;
    if (pending.kind === 'pin') {
      pinButtonRefs.current.get(pending.key)?.focus();
    } else {
      (disclosureRef.current ?? headingRef.current)?.focus();
    }
  });

  useEffect(() => {
    if (hidden.length === 0) setShowHidden(false);
  }, [hidden.length]);

  function handleTogglePin(asset: OrganizedAsset) {
    togglePin(asset.key);
    pendingFocusRef.current = { kind: 'pin', key: asset.key };
    setStatusMessage(asset.pinned ? `${asset.label} unpinned.` : `${asset.label} pinned to top.`);
  }

  function handleToggleHidden(asset: OrganizedAsset) {
    toggleHidden(asset.key);
    pendingFocusRef.current = { kind: 'visibility' };
    const hiddenCount = asset.hidden ? hidden.length - 1 : hidden.length + 1;
    setStatusMessage(
      asset.hidden
        ? `${asset.label} shown. ${pluralAssets(hiddenCount)} hidden.`
        : `${asset.label} hidden. ${pluralAssets(hiddenCount)} hidden.`,
    );
  }

  async function handleRefresh() {
    if (!onRefresh || refreshing || isRefreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
      setStatusMessage('Balances refreshed.');
    } catch {
      setStatusMessage('Unable to refresh balances. Please try again.');
    } finally {
      setRefreshing(false);
    }
  }

  function renderCard(asset: OrganizedAsset) {
    const { balance, key, label } = asset;
    const isNative = key === NATIVE_ASSET_KEY;
    const fiat = formatFiat(balance.fiatValue);

    return (
      <li
        key={key}
        className={`bg-white rounded-xl shadow-sm border p-5 ${
          asset.pinned ? 'border-blue-300' : 'border-gray-200'
        } ${asset.hidden ? 'opacity-70' : ''}`}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs text-gray-500 font-medium uppercase tracking-wide mb-1">
            {isNative ? 'XLM Balance' : label}
          </p>
          {asset.supported && (
            <div className="flex items-center gap-1 -mt-1 -me-1">
              <button
                type="button"
                ref={(el) => {
                  if (el) pinButtonRefs.current.set(key, el);
                  else pinButtonRefs.current.delete(key);
                }}
                onClick={() => handleTogglePin(asset)}
                aria-pressed={asset.pinned}
                aria-label={`Pin ${label}`}
                title={asset.pinned ? 'Unpin' : 'Pin to top'}
                className={`p-1.5 rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  asset.pinned ? 'text-blue-600' : 'text-gray-400 hover:text-blue-600'
                }`}
              >
                <Pin size={14} aria-hidden="true" className={asset.pinned ? 'fill-current' : ''} />
              </button>
              {!isNative && (
                <button
                  type="button"
                  onClick={() => handleToggleHidden(asset)}
                  aria-pressed={asset.hidden}
                  aria-label={`Hide ${label}`}
                  title={asset.hidden ? 'Show in balances' : 'Hide from balances'}
                  className="p-1.5 rounded-md text-gray-400 hover:text-blue-600 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  {asset.hidden ? (
                    <Eye size={14} aria-hidden="true" />
                  ) : (
                    <EyeOff size={14} aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          )}
        </div>
        <div className="flex items-center gap-3">
          {balance.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={balance.logoUrl}
              alt={`${balance.asset_code ?? 'Asset'} logo`}
              width={32}
              height={32}
              className="h-8 w-8 rounded-full object-contain"
              loading="lazy"
            />
          )}
          <p className="text-3xl font-bold text-gray-900">{formatBalance(balance.balance)}</p>
        </div>
        {!isNative && balance.asset_issuer && (
          <p className="text-xs text-gray-500 mt-1" title={balance.asset_issuer}>
            {balance.asset_code} · Issuer {balance.asset_issuer.slice(0, 4)}…{balance.asset_issuer.slice(-4)}
          </p>
        )}
        {fiat && <p className="text-sm text-gray-500 mt-1">≈ {fiat}</p>}
        {isNative && <p className="text-sm text-gray-400 mt-1">Stellar Lumens</p>}
        {!isNative && balance.limit && (
          <p className="text-sm text-gray-400 mt-1">Limit: {balance.limit}</p>
        )}
        {asset.pinned && <p className="text-xs text-blue-600 mt-1">Pinned</p>}
      </li>
    );
  }

  const hiddenListId = `wallet-hidden-assets-${walletId}`;
  const busy = refreshing || isRefreshing;

  return (
    <section aria-labelledby="wallet-assets-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3
          id="wallet-assets-heading"
          ref={headingRef}
          tabIndex={-1}
          className="font-semibold text-gray-900 focus:outline-none"
        >
          Assets
        </h3>
        <div className="flex items-center gap-3">
          {total > 0 && (
            <p className="text-sm text-gray-500">
              Showing {visible.length} of {pluralAssets(total)}
            </p>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={handleRefresh}
              disabled={busy}
              aria-label="Refresh balances"
              title="Refresh balances"
              className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:underline disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
            >
              <RefreshCw
                size={14}
                aria-hidden="true"
                className={busy ? 'animate-spin' : ''}
              />
              {busy ? 'Refreshing…' : 'Refresh'}
            </button>
          )}
        </div>
      </div>

      {total === 0 ? (
        <p className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 text-sm text-gray-500">
          This account does not hold any assets yet.
        </p>
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visible.map(renderCard)}
        </ul>
      )}

      {hidden.length > 0 && (
        <div className="space-y-3">
          <button
            type="button"
            ref={disclosureRef}
            onClick={() => setShowHidden((s) => !s)}
            aria-expanded={showHidden}
            aria-controls={hiddenListId}
            className="text-sm text-blue-600 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
          >
            {pluralAssets(hidden.length)} hidden · {showHidden ? 'Collapse' : 'Show'}
          </button>
          {showHidden && (
            <ul
              id={hiddenListId}
              aria-label="Hidden assets"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
            >
              {hidden.map(renderCard)}
            </ul>
          )}
        </div>
      )}

      {!canPersist && (
        <p className="text-xs text-yellow-700">
          Asset preferences can&apos;t be saved on this device and will reset when you leave.
        </p>
      )}

      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {statusMessage}
      </p>
    </section>
  );
}
